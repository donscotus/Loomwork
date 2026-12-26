import { NextResponse } from "next/server";
import { runAction } from "@/lib/actions";
import { ApiError, getSession } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { clientIp, fail, finish } from "@/lib/http";

const READS = new Set(["me", "mytasks", "inbox", "search", "project.list", "project.get", "task.get", "goal.list", "token.list", "invite.list", "invite.peek", "auth.options"]);

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  try {
    // Stops other sites from posting with a visitor's cookie.
    if (req.headers.get("origin") !== new URL(appUrl()).origin) throw new ApiError(403, "Wrong origin. Check APP_URL.");
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ApiError(415, "Send JSON.");
    const { action } = await params;
    const input = await req.json().catch(() => { throw new ApiError(400, "Send valid JSON."); });
    const { out, later } = await runAction(action, input, await getSession(), clientIp(req));
    if (!READS.has(action)) finish(later);
    return NextResponse.json({ data: out });
  } catch (e) { return fail(e); }
}
