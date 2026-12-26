import { cookies } from "next/headers";
import { appUrl } from "./config";
import { newToken, sha256 } from "./crypto";
import { q } from "./db";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export type Session = { hash: string; userId: string; workspaceId: string | null; role: string | null };

const COOKIE = "loom_session";
const DAYS = 30;
export const cookieOpts = (maxAge: number) => ({
  httpOnly: true, sameSite: "lax" as const, secure: appUrl().startsWith("https"), path: "/", maxAge,
});

export async function startSession(userId: string) {
  const token = newToken();
  const [w] = await q("select workspace_id from @workspace_members where user_id=$1 order by joined_at limit 1", [userId]);
  await q("delete from @sessions where expires_at < now()");
  await q("insert into @sessions (token_hash,user_id,workspace_id,expires_at) values ($1,$2,$3, now() + make_interval(days => $4))",
    [sha256(token), userId, w?.workspace_id ?? null, DAYS]);
  (await cookies()).set(COOKIE, token, cookieOpts(DAYS * 86400));
}

export async function endSession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await q("delete from @sessions where token_hash=$1", [sha256(t)]);
  jar.delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  // The join drops the workspace the moment a person is removed from it.
  const [s] = await q(`select s.token_hash, s.user_id, m.workspace_id, m.role from @sessions s
    left join @workspace_members m on m.user_id=s.user_id and m.workspace_id=s.workspace_id
    where s.token_hash=$1 and s.expires_at > now()`, [sha256(t)]);
  return s ? { hash: s.token_hash, userId: s.user_id, workspaceId: s.workspace_id, role: s.role } : null;
}

export async function rateLimit(key: string, max: number, seconds: number) {
  const [r] = await q(`insert into @rate_limits as r (key,hits,resets_at) values ($1,1,now()+make_interval(secs => $2))
    on conflict (key) do update set
      hits = case when r.resets_at < now() then 1 else r.hits+1 end,
      resets_at = case when r.resets_at < now() then excluded.resets_at else r.resets_at end
    returning hits`, [key, seconds]);
  if (r.hits > max) throw new ApiError(429, "Too many attempts. Wait a few minutes and try again.");
}
