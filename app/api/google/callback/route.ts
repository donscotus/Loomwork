import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession, startSession } from "@/lib/auth";
import { appUrl } from "@/lib/config";
import { encrypt } from "@/lib/crypto";
import { q, tx } from "@/lib/db";
import { redirectUri, tokenRequest } from "@/lib/google";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const jar = await cookies();
  const saved = JSON.parse(jar.get("loom_oauth")?.value || "null");
  jar.delete("loom_oauth");
  const back = (path: string) => NextResponse.redirect(appUrl() + path);
  const failTo = saved?.user ? "/settings?google=failed" : "/login?error=google_failed";
  if (!saved || !same(saved.state, p.get("state") || "") || !p.get("code")) return back(failTo);
  try {
    const t = await tokenRequest({ grant_type: "authorization_code", code: p.get("code")!, code_verifier: saved.verifier, redirect_uri: redirectUri() });
    // This token came straight from Google over TLS, so its signature needs no second check.
    const who = JSON.parse(Buffer.from(t.id_token.split(".")[1], "base64url").toString());
    if (who.aud !== process.env.GOOGLE_CLIENT_ID || !["https://accounts.google.com", "accounts.google.com"].includes(who.iss) || who.exp * 1000 < Date.now() || !who.email || !who.email_verified) throw new Error("bad id token");

    if (saved.user) {
      const s = await getSession();
      if (s?.userId !== saved.user) return back("/login");
      if (!t.refresh_token) throw new Error("no refresh token");
      // A calendar belongs to one Google account, so a different account starts fresh.
      await q(`insert into @google_accounts as g (user_id,email,refresh_token_enc,scopes) values ($1,$2,$3,$4) on conflict (user_id) do update set
        calendar_id=case when g.email=excluded.email then g.calendar_id end, email=excluded.email, refresh_token_enc=excluded.refresh_token_enc, scopes=excluded.scopes, last_error=null, updated_at=now()`,
        [saved.user, who.email, encrypt(t.refresh_token), t.scope]);
      return back("/settings?google=connected");
    }

    const user = await tx(async (db) => {
      const [known] = await db("select id from @users where google_sub=$1", [who.sub]);
      if (known) return known.id as string;
      const [same] = await db("select id,google_sub from @users where lower(email)=lower($1) for update", [who.email]);
      if (same?.google_sub) throw new Error("email belongs to another google account");
      if (same) {
        // Email sign-up does not prove ownership and Google does. Drop the old password and sessions so nobody who guessed this address keeps access.
        await db("update @users set google_sub=$2, password_hash=null where id=$1", [same.id, who.sub]);
        await db("delete from @sessions where user_id=$1", [same.id]);
        await db("delete from @api_tokens where user_id=$1", [same.id]);
        await db("delete from @google_accounts where user_id=$1", [same.id]);
        return same.id as string;
      }
      return (await db("insert into @users (email,name,google_sub) values ($1,$2,$3) returning id", [who.email.toLowerCase(), String(who.name || who.email).slice(0, 80), who.sub]))[0].id as string;
    });
    await startSession(user);
    return back(saved.next || "/home");
  } catch (e) {
    console.error("google callback", (e as Error).message);
    return back(failTo);
  }
}
