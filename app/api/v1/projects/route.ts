import { NextResponse } from "next/server";
import { runAction } from "@/lib/actions";
import { tokenSession } from "@/lib/apikey";
import { clientIp, fail } from "@/lib/http";

export async function GET(req: Request) {
  try {
    const list = (await runAction("project.list", {}, await tokenSession(req), clientIp(req))).out as { id: string; name: string; archived: boolean }[];
    return NextResponse.json({ projects: list.filter((p) => !p.archived).map(({ id, name }) => ({ id, name })) });
  } catch (e) { return fail(e); }
}
