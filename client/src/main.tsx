/* STANDALONE ADAPTER: normal React root replacing the Muse Space
   SDK root (no Muse strip/chrome). App.tsx itself is unchanged. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { initPwa } from "./pwa";
import "./theme.css";

// Installable-app layer (service worker + Install App pill on login).
initPwa();

const queryClient = new QueryClient();

// After a successful login (api.ts dispatches this once App.tsx has
// stored the role), refetch so records/settings load with the new
// session cookie instead of the pre-login branding-only response.
window.addEventListener("school-login", () => {
  void queryClient.invalidateQueries();
});

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("missing root element");
}

createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
