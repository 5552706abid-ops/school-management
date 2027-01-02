/* Vercel serverless function: POST /api/actions (env from process.env). */
import { handleActionsGet, handleActionsPost } from "../server/src/dispatch.js";

export async function POST(req: Request): Promise<Response> {
  return handleActionsPost(req, process.env as Record<string, string | undefined>);
}
export async function GET(): Promise<Response> {
  return handleActionsGet();
}
