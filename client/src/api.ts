/* STANDALONE ADAPTER: HTTP RPC shim replacing the Muse Space SDK
   action client. Same call shape the original App.tsx uses —
   api.<action>(args) -> Promise<response> — POSTed to the Vercel
   serverless function in api/actions.ts, which dispatches to the
   same 14 actions in server/src/actions.ts. The login session is an
   HttpOnly cookie set by that function on a successful login. */

export type RecordOut = { id: number; module: string; data: string };
export type OfficeUserOut = {
  id: string; name: string; username: string; role: string;
  portion: string; active: boolean; isDefault: boolean;
};

const LOGIN_ACTIONS = new Set(["login", "teacherLogin", "unifiedLogin"]);

function uiLoggedOut(): boolean {
  try {
    return !(localStorage.getItem("school-role") || sessionStorage.getItem("school-role"));
  } catch {
    return false;
  }
}

async function call<T>(action: string, args: unknown): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  // The original UI logout only clears local storage (App.tsx is
  // unchanged). Tell the server the UI is logged out so it stops
  // returning school records to this browser until the next login,
  // even though the session cookie itself is still present.
  if (!LOGIN_ACTIONS.has(action) && uiLoggedOut()) headers["x-school-logged-out"] = "1";
  const res = await fetch("/api/actions", {
    method: "POST",
    headers,
    credentials: "same-origin",
    body: JSON.stringify({ action, args }),
  });
  const body = (await res.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status}). Please try again.`);
  const result = body.result as T;
  if (LOGIN_ACTIONS.has(action) && (result as { ok?: boolean } | null)?.ok) {
    // App.tsx stores the role right after this resolves; main.tsx
    // listens for this event and refetches records/settings with the
    // new session cookie so the dashboard fills immediately.
    window.setTimeout(() => window.dispatchEvent(new Event("school-login")), 50);
  }
  return result;
}

export const api = {
  load: (args: Record<string, never>) => call<{
    records: RecordOut[];
    settings: { key: string; value: string }[];
    nextEmployeeId: string;
  }>("load", args),
  login: (args: { role: string; password: string }) =>
    call<{ ok: boolean }>("login", args),
  teacherLogin: (args: { username: string; password: string }) => call<{
    ok: boolean; error: string; teacherId: number; name: string;
    employeeId: string; username: string; portion: string;
    inChargeClasses: string; teachingAssignments: string;
  }>("teacherLogin", args),
  unifiedLogin: (args: { username: string; password: string }) => call<{
    ok: boolean; error: string; kind: string; role: string;
    teacherId: number; name: string; employeeId: string;
    username: string; portion: string; inChargeClasses: string;
    teachingAssignments: string;
  }>("unifiedLogin", args),
  loginDirectory: (args: Record<string, never>) => call<{
    office: OfficeUserOut[];
    teachers: {
      id: number; name: string; username: string; portion: string;
      employeeId: string; subject: string; inChargeClasses: string;
      teachingAssignments: string;
    }[];
  }>("loginDirectory", args),
  listOfficeUsers: (args: Record<string, never>) =>
    call<{ users: OfficeUserOut[] }>("listOfficeUsers", args),
  saveOfficeUser: (args: {
    id: string | null; name: string; username: string; role: string;
    portion: string; active: boolean; password: string;
  }) => call<{ id: string }>("saveOfficeUser", args),
  deleteOfficeUser: (args: { id: string }) =>
    call<{ ok: boolean }>("deleteOfficeUser", args),
  saveRecord: (args: { id: number | null; module: string; data: string }) =>
    call<{ id: number }>("saveRecord", args),
  deleteRecord: (args: { id: number }) => call<{ ok: boolean }>("deleteRecord", args),
  restoreRecord: (args: { id: number }) =>
    call<{ ok: boolean; module: string }>("restoreRecord", args),
  bulkInsert: (args: { items: { module: string; data: string }[] }) =>
    call<{ inserted: number }>("bulkInsert", args),
  saveSettings: (args: { entries: { key: string; value: string }[] }) =>
    call<{ ok: boolean }>("saveSettings", args),
  wipeModule: (args: { module: string }) => call<{ ok: boolean }>("wipeModule", args),
};
