import { NextResponse } from "next/server";
import { runAction } from "@/lib/actions";
import { tokenSession } from "@/lib/apikey";
import { ApiError } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { clientIp, fail, finish } from "@/lib/http";

// Body: { title, notes?, project?, section?, due_on?, start_on?, priority?, assign_me?, link?: { name, url } }
export async function POST(req: Request) {
  try {
    const s = await tokenSession(req);
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== "object") throw new ApiError(400, "Send a JSON object.");
    const { link, assign_me, ...task } = b;
    const { out, later } = await runAction("task.create", { ...task, ...(assign_me ? { assignee: s.userId } : {}) }, s, clientIp(req));
    const id = (out as { id: string }).id;
    if (link) await runAction("task.attach", { id, source: "link", name: link.name, url: link.url }, s, clientIp(req));
    finish(later);
    return NextResponse.json({ id, url: `${appUrl()}/tasks?task=${id}` }, { status: 201 });
  } catch (e) { return fail(e); }
}
export async function GET(req: Request) {
  try { const s = await tokenSession(req); return NextResponse.json({ tasks: (await runAction("mytasks", {}, s, clientIp(req))).out }); } catch (e) { return fail(e); }
}
