/* STANDALONE ADAPTER: login session cookie.
   In the Muse Space, only the verified owner could read/write school
   data (ctx.viewer.isOwner in actions.ts). On the public website that
   gate becomes: a valid session cookie issued by a successful
   unifiedLogin / teacherLogin / login. The cookie is HMAC-signed with
   SESSION_SECRET if set, otherwise with DATABASE_URL (server-only),
   so no extra env var is required to deploy. */
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "school_session";
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60; // matches "login never expires on this device"

export type Session = { username: string; role: string; kind: string };

export type SessionEnv = { SESSION_SECRET?: string; DATABASE_URL?: string; NODE_ENV?: string };

function secret(env?: SessionEnv): string {
  return env?.SESSION_SECRET || env?.DATABASE_URL ||
    (typeof process !== "undefined" ? process.env.SESSION_SECRET || process.env.DATABASE_URL : undefined) ||
    "school-dev-secret";
}

function sign(payload: string, env?: SessionEnv): string {
  return createHmac("sha256", secret(env)).update(payload).digest("base64url");
}

export function makeSessionCookie(session: Session, env?: SessionEnv): string {
  const payload = Buffer.from(
    JSON.stringify({ ...session, exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS }),
  ).toString("base64url");
  const value = `${payload}.${sign(payload, env)}`;
  const secure = (env?.NODE_ENV ?? (typeof process !== "undefined" ? process.env.NODE_ENV : undefined)) === "production" || env?.DATABASE_URL ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secure}`;
}

export function readSession(cookieHeader: string | null, env?: SessionEnv): Session | null {
  if (!cookieHeader) return null;
  const match = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!match) return null;
  const value = match.slice(SESSION_COOKIE.length + 1);
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  const expected = sign(payload, env);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as
      Session & { exp?: number };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { username: parsed.username ?? "", role: parsed.role ?? "", kind: parsed.kind ?? "" };
  } catch {
    return null;
  }
}
