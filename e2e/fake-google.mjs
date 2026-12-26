// Stand-in for Google's token, Calendar, Drive and Chat endpoints. Tests only.
import { createServer } from "node:http";
const cals = new Map(), sheets = [], chats = []; let fail = 0;
const idToken = (c) => ["e30", Buffer.from(JSON.stringify({ aud: "test-client", iss: "https://accounts.google.com", exp: Date.now() / 1000 + 600, email_verified: true, ...c })).toString("base64url"), "x"].join(".");
createServer(async (req, res) => {
  let body = ""; for await (const b of req) body += b;
  const send = (s, j) => { res.writeHead(s, { "content-type": "application/json" }); res.end(j === undefined ? "" : JSON.stringify(j)); };
  const u = new URL(req.url, "http://x"), m = u.pathname.match(/^\/calendar\/v3\/calendars(?:\/([^/]+)(?:\/events(?:\/([^/]+))?)?)?$/);
  if (u.pathname === "/_state") return send(200, { cals: [...cals].map(([id, e]) => [id, [...e.values()]]), sheets, chats });
  if (u.pathname === "/_fail") { fail = +u.searchParams.get("n"); return send(200, {}); }
  if (u.pathname === "/_wipe") { cals.clear(); return send(200, {}); }
  if (u.pathname === "/token") {
    const p = new URLSearchParams(body);
    if (p.get("grant_type") === "refresh_token") return p.get("refresh_token") === "revoked" ? send(400, { error: "invalid_grant" }) : send(200, { access_token: "at", scope: p.get("scope") });
    if (!p.get("code_verifier")) return send(400, { error: "no pkce" });
    const c = JSON.parse(Buffer.from(p.get("code"), "base64url").toString());
    return send(200, { access_token: "at", refresh_token: c.refresh ?? "rt", scope: c.scope, id_token: idToken(c.who) });
  }
  if (u.pathname === "/chat") { chats.push(JSON.parse(body).text); return send(200, {}); }
  if (req.headers.authorization !== "Bearer at") return send(401, {});
  if (u.pathname.startsWith("/upload/drive")) { sheets.push(body); return send(200, { id: "s1", webViewLink: "https://docs.google.com/spreadsheets/d/s1" }); }
  if (fail > 0) { fail--; return send(503, {}); }
  if (m) {
    const [, cal, ev] = m;
    if (!cal) { const id = "cal" + (cals.size + 1) + Date.now(); cals.set(id, new Map()); return send(200, { id }); }
    const c = cals.get(decodeURIComponent(cal)); if (!c) return send(404, {});
    if (req.method === "POST") { const e = JSON.parse(body); if (c.has(e.id)) return send(409, {}); if (!/^[a-v0-9]{5,1024}$/.test(e.id)) return send(400, {}); c.set(e.id, e); return send(200, e); }
    if (!c.has(ev)) return send(404, {});
    if (req.method === "PUT") { c.set(ev, JSON.parse(body)); return send(200, {}); }
    if (req.method === "DELETE") { const e = c.get(ev); if (e.status === "cancelled") return send(410, {}); c.set(ev, { ...e, status: "cancelled" }); return send(204); }
  }
  send(404, {});
}).listen(4010, () => console.log("fake google on 4010"));
