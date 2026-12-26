import { expect, request, test } from "@playwright/test";
import { BASE, call, fake, google, join, person, unique } from "./helpers";

test("a stranger and a member outside a private project get nothing", async () => {
  const a = await person("Ama Owner", "Alpha"), b = await join(a.c, "Ben Member"), x = await person("Xena Other", "Other");
  const p = await call(a.c, "project.create", { name: "Secret", private: true });
  const t = await call(a.c, "task.create", { title: "Hidden thing", project: p.id }), sub = await call(a.c, "task.create", { title: "Hidden child", parent: t.id });
  const full = await call(a.c, "project.get", { id: p.id });
  for (const o of [b, x]) {
    for (const [act, body] of [["project.get", { id: p.id }], ["task.get", { id: t.id }], ["task.get", { id: sub.id }], ["task.update", { id: t.id, title: "x" }], ["task.comment", { id: t.id, body: "x" }], ["task.delete", { id: t.id }],
      ["task.move", { id: t.id, section: full.sections[1].id }], ["section.delete", { id: full.sections[0].id }], ["project.delete", { id: p.id }], ["project.create", { name: "copy", copy_from: p.id }], ["task.create", { title: "x", project: p.id }],
      ["status.create", { project: p.id, status: "done", body: "" }], ["goal.save", { name: "g", project: p.id }], ["task.attach", { id: t.id, name: "x", url: "https://x.test", source: "link" }]] as const)
      expect((await call(o.c, act, body, false)).status, `${o.name} ${act}`).toBe(404);
    expect((await call(o.c, "search", { text: "Hidden" })).tasks).toHaveLength(0);
    expect((await call(o.c, "project.list")).some((q: any) => q.id === p.id)).toBe(false);
    expect((await o.c.get(`${BASE}/api/export/${p.id}`)).status()).toBe(404);
  }
  expect((await call(a.c, "task.update", { id: t.id, assignee: b.id }, false)).error).toContain("private");
  await call(a.c, "project.member", { id: p.id, user: b.id, on: true });
  await call(a.c, "task.update", { id: t.id, assignee: b.id });
  expect((await call(b.c, "mytasks")).map((q: any) => q.id)).toContain(t.id);
  expect((await call(b.c, "inbox"))[0].body).toBe("assigned you a task");
  await call(a.c, "member.remove", { user: b.id });
  expect((await call(b.c, "task.get", { id: t.id }, false)).status).toBe(403);
  expect((await call(a.c, "task.get", { id: t.id })).assignee_id).toBeNull();
});

test("requests from other sites, bad input and guests are refused", async () => {
  const a = await person("Ama", "W"), g = await request.newContext();
  expect((await a.c.post(`${BASE}/api/rpc/me`, { data: {}, headers: { origin: "https://evil.test" } })).status()).toBe(403);
  expect((await a.c.post(`${BASE}/api/rpc/me`, { data: {} })).status()).toBe(403);
  expect((await call(g, "project.list", {}, false)).status).toBe(401);
  expect((await call(a.c, "constructor", {}, false)).status).toBe(404);
  expect((await call(a.c, "task.create", { title: "  " }, false)).status).toBe(400);
  expect((await call(a.c, "task.create", { title: "x", due_on: "2026-02-31" }, false)).status).toBe(400);
  expect((await call(a.c, "task.create", { title: "x", start_on: "2026-02-03", due_on: "2026-02-01" }, false)).status).toBe(400);
  const t = await call(a.c, "task.create", { title: "x" });
  expect((await call(a.c, "task.attach", { id: t.id, name: "x", url: "javascript:alert(1)", source: "link" }, false)).status).toBe(400);
  expect((await call(g, "auth.login", { email: a.email, password: "wrong" }, false)).status).toBe(401);
  for (let i = 0; i < 9; i++) await call(g, "auth.login", { email: a.email, password: "wrong" }, false);
  expect((await call(g, "auth.login", { email: a.email, password: "wrong" }, false)).status).toBe(429);
});

test("roles hold", async () => {
  const a = await person("Ama", "W"), b = await join(a.c, "Ben"), d = await join(a.c, "Dela", "admin");
  expect((await call(b.c, "invite.create", { role: "admin" }, false)).status).toBe(403);
  expect((await call(b.c, "member.role", { user: b.id, role: "owner" }, false)).status).toBe(403);
  expect((await call(d.c, "member.role", { user: d.id, role: "owner" }, false)).status).toBe(403);
  expect((await call(d.c, "member.remove", { user: a.id }, false)).status).toBe(403);
  expect((await call(b.c, "member.remove", { user: d.id }, false)).status).toBe(403);
  expect((await call(a.c, "member.role", { user: a.id, role: "member" }, false)).status).toBe(400);
  expect((await call(a.c, "me.delete", { confirm: a.email }, false)).status).toBe(400);
  await call(a.c, "member.role", { user: b.id, role: "owner" });
  await call(a.c, "me.delete", { confirm: a.email });
  expect((await call(a.c, "me", {}, false)).status).toBe(401);
  expect((await call(b.c, "me")).members).toHaveLength(2);
});

test("order survives many moves at once, and dependencies cannot loop", async () => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "P" }), s = (await call(a.c, "project.get", { id: p.id })).sections, ids: string[] = [];
  for (let i = 0; i < 6; i++) ids.push((await call(a.c, "task.create", { title: `T${i}`, project: p.id })).id);
  for (let i = 0; i < 70; i++) await call(a.c, "task.move", { id: ids[i % 2 ? 5 : 4], section: s[0].id, before: ids[i % 2 ? 4 : 5] });
  await call(a.c, "task.move", { id: ids[3], section: s[0].id, before: ids[0] });
  let got = (await call(a.c, "project.get", { id: p.id })).tasks;
  expect(got.map((t: any) => t.title)).toEqual(["T3", "T0", "T1", "T2", "T5", "T4"]);
  await Promise.all(ids.map((id) => call(a.c, "task.move", { id, section: s[1].id })));
  got = (await call(a.c, "project.get", { id: p.id })).tasks;
  expect(new Set(got.map((t: any) => t.position)).size).toBe(6);
  await call(a.c, "task.block", { id: ids[1], by: ids[0], on: true });
  await call(a.c, "task.block", { id: ids[2], by: ids[1], on: true });
  expect((await call(a.c, "task.block", { id: ids[0], by: ids[2], on: true }, false)).status).toBe(400);
  await call(a.c, "section.delete", { id: s[1].id });
  expect((await call(a.c, "project.get", { id: p.id })).tasks.every((t: any) => t.section_id === s[0].id)).toBe(true);
});

test("rules run, chain, and stop when they loop", async () => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "P" }), [todo, doing, done] = (await call(a.c, "project.get", { id: p.id })).sections;
  await call(a.c, "rule.create", { project: p.id, trigger: "moved_to", trigger_section: done.id, action: "complete" });
  await call(a.c, "rule.create", { project: p.id, trigger: "completed", action: "set_priority", action_value: "low" });
  await call(a.c, "rule.create", { project: p.id, trigger: "moved_to", trigger_section: todo.id, action: "move_to", action_value: doing.id });
  await call(a.c, "rule.create", { project: p.id, trigger: "moved_to", trigger_section: doing.id, action: "move_to", action_value: todo.id });
  const t = await call(a.c, "task.create", { title: "T", project: p.id });
  await call(a.c, "task.move", { id: t.id, section: done.id });
  const now = await call(a.c, "task.get", { id: t.id });
  expect(now.completed_at).not.toBeNull(); expect(now.priority).toBe("low");
  await call(a.c, "task.move", { id: t.id, section: doing.id });
  expect((await call(a.c, "rule.create", { project: p.id, trigger: "completed", action: "move_to", action_value: "nope" }, false)).status).toBe(400);
});

test("repeating tasks make one next copy, with month ends handled", async () => {
  const a = await person("Ama", "W"), t = await call(a.c, "task.create", { title: "Rent", due_on: "2027-01-31", assignee: a.id });
  await call(a.c, "task.update", { id: t.id, repeat: "monthly" });
  await call(a.c, "task.update", { id: t.id, done: true }); await call(a.c, "task.update", { id: t.id, done: false }); await call(a.c, "task.update", { id: t.id, done: true });
  const mine = await call(a.c, "mytasks");
  expect(mine.filter((x: any) => !x.completed_at).map((x: any) => x.due_on)).toEqual(["2027-02-28"]);
});

test("mentions, comments and approvals reach the right people once", async () => {
  const a = await person("Ama Boat", "W"), b = await join(a.c, "Ben Tree"), c = await join(a.c, "Cy Hill"), p = await call(a.c, "project.create", { name: "P" });
  const t = await call(a.c, "task.create", { title: "Sign-off", project: p.id, kind: "approval", assignee: b.id });
  await call(a.c, "task.comment", { id: t.id, body: "Please look @cy hill" });
  expect((await call(c.c, "inbox")).map((n: any) => n.body)).toEqual(["mentioned you in a comment"]);
  await call(b.c, "task.update", { id: t.id, approval: "approved" });
  expect((await call(a.c, "task.get", { id: t.id })).completed_at).not.toBeNull();
  expect((await call(a.c, "inbox")).map((n: any) => n.body)).toEqual(["completed a task", "approved a task"]);
  await call(a.c, "inbox.read"); expect((await call(a.c, "me")).unread).toBe(0);
});

test("CSV is safe to open and fields are checked", async () => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "Budget, 2027" });
  await call(a.c, "field.create", { project: p.id, name: "Cost", type: "number" });
  const f = (await call(a.c, "project.get", { id: p.id })).fields[0], t = await call(a.c, "task.create", { title: '=HYPERLINK("x")', project: p.id });
  expect((await call(a.c, "task.field", { id: t.id, field: f.id, value: "abc" }, false)).status).toBe(400);
  await call(a.c, "task.field", { id: t.id, field: f.id, value: "12.5" });
  const csv = await (await a.c.get(`${BASE}/api/export/${p.id}`)).text();
  expect(csv).toContain(`"'=HYPERLINK(""x"")"`); expect(csv).toContain("12.5");
});

test("API tokens create tasks and stop when deleted", async () => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "P" }), { token } = await call(a.c, "token.create", { name: "Gmail" }), g = await request.newContext({ extraHTTPHeaders: { authorization: `Bearer ${token}` } });
  expect((await (await g.get(`${BASE}/api/v1/projects`)).json()).projects).toEqual([{ id: p.id, name: "P" }]);
  const r = await g.post(`${BASE}/api/v1/tasks`, { data: { title: "From mail", project: p.id, assign_me: true, link: { name: "Email", url: "https://mail.google.com/mail/#all/1" } } });
  expect(r.status()).toBe(201);
  expect((await call(a.c, "task.get", { id: (await r.json()).id })).attachments).toHaveLength(1);
  await call(a.c, "token.delete", { id: (await call(a.c, "token.list"))[0].id });
  expect((await g.get(`${BASE}/api/v1/projects`)).status()).toBe(401);
});

test("Google sign-in creates one account and takes over a guessed one safely", async () => {
  const email = `${unique("g")}@example.test`, thief = await request.newContext({ extraHTTPHeaders: { "x-forwarded-for": unique("ip") } });
  await call(thief, "auth.signup", { name: "Thief", email, password: "correct horse battery" });
  const real = await request.newContext();
  expect(await google(real, "login", { sub: email, email, name: "Real" })).toBe(`${BASE}/home`);
  expect((await call(thief, "me", {}, false)).status).toBe(401);
  expect((await call(thief, "auth.login", { email, password: "correct horse battery" }, false)).status).toBe(401);
  const again = await request.newContext(); await google(again, "login", { sub: email, email });
  expect((await call(again, "me")).user.id).toBe((await call(real, "me")).user.id);
  const bad = await request.newContext();
  expect(await google(bad, "login", { sub: "z", email: "z@example.test", email_verified: false })).toContain("google_failed");
  expect(await google(bad, "login", { sub: "z", email: "z@example.test", aud: "someone-else" })).toContain("google_failed");
  expect((await bad.get(`${BASE}/api/google/callback?state=x&code=y`, { maxRedirects: 0 })).headers().location).toContain("google_failed");
});

test("calendar sync follows the task, retries, and recovers a deleted calendar", async () => {
  const a = await person("Ama", "W"), event = async (id: string) => (await fake("/_state")).cals.flatMap(([, e]: any) => e).find((e: any) => e.id === id.replaceAll("-", ""));
  expect(await google(a.c, "connect", { sub: a.id, email: a.email })).toContain("google=connected");
  await call(a.c, "google.calendar", { on: true });
  const p = await call(a.c, "project.create", { name: "P" }), t = await call(a.c, "task.create", { title: "Report", project: p.id, assignee: a.id, due_on: "2027-03-31" });
  await expect.poll(async () => (await event(t.id))?.end.date).toBe("2027-04-01");
  await call(a.c, "task.update", { id: t.id, due_on: "2027-04-02", done: true });
  await expect.poll(async () => (await event(t.id))?.summary).toBe("Done: Report");
  await call(a.c, "task.update", { id: t.id, assignee: null });
  await expect.poll(async () => (await event(t.id))?.status).toBe("cancelled");
  await call(a.c, "task.update", { id: t.id, assignee: a.id });
  await expect.poll(async () => (await event(t.id))?.status).toBe("confirmed");
  await fake("/_fail?n=1"); await call(a.c, "task.update", { id: t.id, title: "Report 2" });
  await expect.poll(async () => (await call(a.c, "me")).google.error).toContain("retry");
  await fake("/_wipe"); await call(a.c, "task.update", { id: t.id, title: "Report 3", done: false });
  await expect.poll(async () => (await event(t.id))?.summary).toBe("Report 3");
  await call(a.c, "project.delete", { id: p.id });
  await expect.poll(async () => (await event(t.id))?.status).toBe("cancelled");
  expect((await a.c.get(`${BASE}/api/cron`)).status()).toBe(401);
  expect((await a.c.get(`${BASE}/api/cron`, { headers: { authorization: "Bearer cron-test" } })).status()).toBe(200);
});

test("Sheets export, Chat alerts and a revoked grant", async () => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "Launch" });
  expect((await call(a.c, "project.sheet", { id: p.id }, false)).error).toContain("Connect Google");
  await google(a.c, "connect", { sub: a.id, email: a.email });
  await call(a.c, "task.create", { title: "Row one", project: p.id });
  expect((await call(a.c, "project.sheet", { id: p.id })).url).toContain("spreadsheets");
  expect((await fake("/_state")).sheets.at(-1)).toContain("Row one");
  expect((await call(a.c, "project.update", { id: p.id, chat_webhook: "https://evil.test/v1/spaces/a/messages?key=1" }, false)).status).toBe(400);
  await call(a.c, "project.update", { id: p.id, chat_webhook: "https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t" });
  expect(JSON.stringify(await call(a.c, "project.get", { id: p.id }))).not.toContain("googleapis");
  const name = unique("Alert"); await call(a.c, "task.create", { title: name, project: p.id });
  await expect.poll(async () => (await fake("/_state")).chats.some((c: string) => c.includes(name))).toBe(true);
  await google(a.c, "connect", { sub: a.id, email: a.email }, { refresh: "revoked" });
  expect((await call(a.c, "project.sheet", { id: p.id }, false)).status).toBe(400);
  expect((await call(a.c, "me")).google.error).toContain("Connect again");
});
