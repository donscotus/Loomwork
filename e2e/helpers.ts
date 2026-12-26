import { expect, request, type APIRequestContext, type Page } from "@playwright/test";
export const BASE = "http://localhost:3100";
let n = 0;
export const unique = (s: string) => `${s}-${Date.now().toString(36)}${n++}`;
export async function call(c: APIRequestContext, action: string, data: unknown = {}, ok = true) {
  const r = await c.post(`${BASE}/api/rpc/${action}`, { data, headers: { origin: BASE } });
  const j = await r.json();
  if (ok) expect(r.status(), `${action}: ${JSON.stringify(j)}`).toBe(200);
  return ok ? j.data : { status: r.status(), error: j.error };
}
export async function person(name: string, workspace?: string) {
  const c = await request.newContext({ extraHTTPHeaders: { "x-forwarded-for": unique("ip") } }), email = `${unique("u")}@example.test`;
  await call(c, "auth.signup", { name, email, password: "correct horse battery" });
  if (workspace) await call(c, "workspace.create", { name: workspace });
  return { c, email, name, id: (await call(c, "me")).user.id as string };
}
export async function join(host: APIRequestContext, name: string, role = "member") {
  const { url } = await call(host, "invite.create", { role }), p = await person(name);
  await call(p.c, "invite.accept", { token: url.split("/").pop() });
  return p;
}
export async function enter(page: Page, c: APIRequestContext) { await page.context().addCookies((await c.storageState()).cookies); }
export async function google(c: APIRequestContext, mode: "login" | "connect", who: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const r = await c.get(`${BASE}/api/google/start?mode=${mode}`, { maxRedirects: 0 }), to = new URL(r.headers().location);
  const code = Buffer.from(JSON.stringify({ who, scope: to.searchParams.get("scope"), ...extra })).toString("base64url");
  return (await c.get(`${BASE}/api/google/callback?state=${to.searchParams.get("state")}&code=${code}`, { maxRedirects: 0 })).headers().location;
}
export const fake = async (path: string) => (await fetch(`http://localhost:4010${path}`)).json();
