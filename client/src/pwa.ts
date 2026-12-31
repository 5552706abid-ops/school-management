/* PWA layer only: registers the service worker and offers a small
   "Install App" pill on the login screen. App.tsx/screens/data are
   untouched — the installed app is the same system on the same
   live server/database. */

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "school-install-dismissed";

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function isLoggedIn(): boolean {
  try {
    return Boolean(
      localStorage.getItem("school-role") || sessionStorage.getItem("school-role"),
    );
  } catch {
    return false;
  }
}

function showInstallPill(onInstall: () => void) {
  if (document.getElementById("school-install-app")) return;
  const wrap = document.createElement("div");
  wrap.id = "school-install-app";
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Install app");
  wrap.style.cssText =
    "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:9999;display:flex;align-items:center;gap:8px;background:#065f46;color:#fff;border-radius:999px;padding:8px 10px 8px 16px;box-shadow:0 10px 30px rgba(6,95,70,.35);font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:14px;font-weight:700;max-width:calc(100vw - 24px)";
  const label = document.createElement("span");
  label.textContent = "Install App";
  const install = document.createElement("button");
  install.type = "button";
  install.textContent = "Install";
  install.style.cssText =
    "background:#d97706;color:#fff;border:0;border-radius:999px;padding:8px 16px;font:inherit;font-weight:800;cursor:pointer;min-height:2.5rem";
  install.addEventListener("click", () => {
    wrap.remove();
    onInstall();
  });
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label", "Dismiss install");
  close.style.cssText =
    "background:transparent;color:#fff;border:0;font-size:20px;line-height:1;cursor:pointer;padding:6px;min-height:2.5rem";
  close.addEventListener("click", () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
    wrap.remove();
  });
  wrap.append(label, install, close);
  document.body.appendChild(wrap);
}

export function initPwa() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* app still works fully without the service worker */
      });
    });
  }
  if (isStandalone()) return;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    dismissed = false;
  }
  if (dismissed) return;

  let deferred: BeforeInstallPromptEvent | null = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    // Small install option on the login screen only; after login the
    // screens stay exactly as they are.
    if (!isLoggedIn()) {
      showInstallPill(() => {
        void deferred?.prompt();
        deferred = null;
      });
    }
  });
  window.addEventListener("appinstalled", () => {
    document.getElementById("school-install-app")?.remove();
    deferred = null;
  });
}
