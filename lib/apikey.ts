import { ApiError, rateLimit, type Session } from "./auth";
import { sha256 } from "./crypto";
import { q } from "./db";
import { clientIp } from "./http";

export async function tokenSession(req: Request): Promise<Session> {
  const t = req.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  await rateLimit(`api:${t ? sha256(t) : clientIp(req)}`, 120, 60);
  const [r] = await q(`update @api_tokens a set last_used_at=now() from @workspace_members m where a.token_hash=$1 and m.user_id=a.user_id and m.workspace_id=a.workspace_id
    returning a.user_id, a.workspace_id, m.role`, [sha256(t)]);
  if (!r) throw new ApiError(401, "This API token is not valid.");
  return { hash: "", userId: r.user_id, workspaceId: r.workspace_id, role: r.role };
}
