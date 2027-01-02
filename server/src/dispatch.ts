/* Shared action dispatcher: used by Vercel api/actions.ts and
   Cloudflare Pages functions/api/actions.ts. Same logic, same data. */
import { ZodError, type z } from "zod";
import { Actions, makeCtx, type ActionDef, type ServerEnv } from "./actions.js";
import { ensureTables } from "./db.js";
import { makeSessionCookie, readSession } from "./session.js";

const LOGIN_ACTIONS = new Set(["login", "teacherLogin", "unifiedLogin"]);

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extraHeaders },
  });
}

export async function handleActionsPost(req: Request, env: ServerEnv = {}): Promise<Response> {
  let action = "";
  let args: unknown = {};
  try {
    const body = (await req.json()) as { action?: string; args?: unknown };
    action = typeof body.action === "string" ? body.action : "";
    args = body.args ?? {};
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  const def = (Actions as unknown as Record<string, ActionDef<z.ZodTypeAny, z.ZodTypeAny>>)[action];
  if (!def) return json({ error: `Unknown action: ${action || "(none)"}` }, 404);
  try {
    await ensureTables(env.DATABASE_URL);
    const session = readSession(req.headers.get("cookie"), env);
    const uiLoggedOut = req.headers.get("x-school-logged-out") === "1";
    const authenticated = Boolean(session) && (LOGIN_ACTIONS.has(action) || !uiLoggedOut);
    const parsedArgs = def.request.parse(args);
    const result = await def.handler(makeCtx(authenticated, env), parsedArgs);
    const checked = def.response.parse(result);
    const headers: Record<string, string> = {};
    if (LOGIN_ACTIONS.has(action)) {
      const r = checked as { ok?: boolean; username?: string; role?: string; kind?: string };
      if (r.ok) {
        headers["Set-Cookie"] = makeSessionCookie({
          username: r.username ?? "",
          role: r.role ?? (action === "teacherLogin" ? "Teacher" : ""),
          kind: r.kind ?? (action === "teacherLogin" ? "teacher" : "office"),
        }, env);
      }
    }
    return json({ result: checked }, 200, headers);
  } catch (err) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return json({ error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input." }, 400);
    }
    const message = err instanceof Error ? err.message : "Server error. Please try again.";
    const status = message.includes("do not have permission") ? 403 : 500;
    return json({ error: message.slice(0, 500) }, status);
  }
}

export function handleActionsGet(): Response {
  return json({ ok: true, service: "School Management System actions API" });
}
