/* STANDALONE ADAPTER: Vercel serverless function.
   POST /api/actions  { action: "load", args: {} }  ->  { result: ... }
   Dispatches to the original 14 actions in server/src/actions.ts.
   A successful login action sets the HttpOnly session cookie that
   unlocks record reads/writes (see server/src/session.ts). */
import { ZodError } from "zod";
import { Actions, makeCtx, type ActionDef } from "../server/src/actions.js";
import type { z } from "zod";
import { ensureTables } from "../server/src/db.js";
import { makeSessionCookie, readSession } from "../server/src/session.js";

const LOGIN_ACTIONS = new Set(["login", "teacherLogin", "unifiedLogin"]);

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function POST(req: Request): Promise<Response> {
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
    await ensureTables();
    const session = readSession(req.headers.get("cookie"));
    // UI logged out on this browser (api.ts shim): treat as logged out
    // for data actions even if the cookie is still present.
    const uiLoggedOut = req.headers.get("x-school-logged-out") === "1";
    const authenticated = Boolean(session) && (LOGIN_ACTIONS.has(action) || !uiLoggedOut);
    const parsedArgs = def.request.parse(args);
    const result = await def.handler(makeCtx(authenticated), parsedArgs);
    const checked = def.response.parse(result);

    const headers: Record<string, string> = {};
    if (LOGIN_ACTIONS.has(action)) {
      const r = checked as {
        ok?: boolean; username?: string; role?: string; kind?: string;
      };
      if (r.ok) {
        headers["Set-Cookie"] = makeSessionCookie({
          username: r.username ?? "",
          role: r.role ?? (action === "teacherLogin" ? "Teacher" : ""),
          kind: r.kind ?? (action === "teacherLogin" ? "teacher" : "office"),
        });
      }
    }
    return json({ result: checked }, 200, headers);
  } catch (err) {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return json(
        { error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input." },
        400,
      );
    }
    const message = err instanceof Error ? err.message : "Server error. Please try again.";
    const status = message.includes("do not have permission") ? 403 : 500;
    return json({ error: message.slice(0, 500) }, status);
  }
}

export async function GET(): Promise<Response> {
  return json({ ok: true, service: "School Management System actions API" });
}
