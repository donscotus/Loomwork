import { ApiError, getSession } from "@/lib/auth";
import { projectCsv } from "@/lib/domain";
import { fail } from "@/lib/http";
import { z } from "zod";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const s = await getSession(), { id } = await params;
    if (!s) throw new ApiError(401, "Sign in to continue.");
    if (!z.uuid().safeParse(id).success) throw new ApiError(404, "Not found.");
    const { name, csv } = await projectCsv(s.userId, id);
    return new Response("\ufeff" + csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}.csv` } });
  } catch (e) { return fail(e); }
}
