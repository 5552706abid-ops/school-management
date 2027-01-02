/* Cloudflare Pages Function: POST /api/actions.
   DATABASE_URL (and optional SESSION_SECRET / INITIAL_*_PASSWORD)
   come from Pages project Environment Variables via context.env. */
import { handleActionsGet, handleActionsPost } from "../../server/src/dispatch.js";

type Env = Record<string, string | undefined>;
type Ctx = { request: Request; env: Env };

export async function onRequestPost(context: Ctx): Promise<Response> {
  return handleActionsPost(context.request, context.env);
}
export async function onRequestGet(): Promise<Response> {
  return handleActionsGet();
}
