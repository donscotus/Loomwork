import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { cookieOpts, getSession } from "@/lib/auth";
import { appUrl, googleOn } from "@/lib/config";
import { newToken } from "@/lib/crypto";
import { CONNECT_SCOPES, LOGIN_SCOPES, redirectUri } from "@/lib/google";

export async function GET(req: Request) {
  if (!googleOn()) return NextResponse.redirect(`${appUrl()}/login?error=google_off`);
  const url = new URL(req.url);
  const connect = url.searchParams.get("mode") === "connect";
  const s = await getSession();
  if (connect && !s) return NextResponse.redirect(`${appUrl()}/login`);
  const next = url.searchParams.get("next") || "";
  const state = newToken(), verifier = newToken();
  (await cookies()).set("loom_oauth", JSON.stringify({ state, verifier, user: connect ? s!.userId : null, next: /^\/invite\/[\w-]+$/.test(next) ? next : "" }), cookieOpts(600));
  const to = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  to.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", state,
    scope: (connect ? CONNECT_SCOPES : LOGIN_SCOPES).join(" "),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    ...(connect ? { access_type: "offline", prompt: "consent", include_granted_scopes: "true" } : { prompt: "select_account" }),
  }).toString();
  return NextResponse.redirect(to);
}
