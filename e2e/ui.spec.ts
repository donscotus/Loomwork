import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { BASE, call, enter, join, person, unique } from "./helpers";

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("console", (m) => m.type() === "error" && problems.push(m.text())); page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 500 && problems.push(`${r.status()} ${r.url()}`));
});
test.afterEach(() => expect(problems).toEqual([]));
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test("F01 to F03: sign up, make a project, add a task, finish it", async ({ page }) => {
  await page.goto(BASE); await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Full name").fill("Efua Mensah"); await page.getByLabel("Email").fill(`${unique("ui")}@example.test`); await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Workspace name").fill("Field Team"); await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page.getByRole("heading", { name: "Hello, Efua" })).toBeVisible();
  await page.getByRole("button", { name: "Create a project" }).click(); await page.getByRole("textbox", { name: "Name" }).fill("Water survey 💧"); await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Water survey" })).toBeVisible();
  const todo = page.getByRole("region", { name: "To do" }); await todo.getByLabel("New task").fill("Train the team"); await todo.getByLabel("New task").press("Enter");
  await page.getByRole("button", { name: "Train the team", exact: true }).click();
  const pane = page.getByRole("region", { name: "Task detail" });
  await pane.getByLabel("Assignee").selectOption({ label: "Efua Mensah" }); await pane.getByLabel("Due date").fill(day(0));
  await pane.getByLabel("Description").fill("Two days on site"); await pane.getByLabel("New subtask").fill("Book the hall"); await pane.getByRole("button", { name: "Add", exact: true }).click();
  await expect(pane.getByRole("button", { name: "Book the hall", exact: true })).toBeVisible();
  await pane.getByLabel("Comment").fill("Hall is free on Friday"); await pane.getByRole("button", { name: "Comment", exact: true }).click(); await expect(pane.getByText("Hall is free on Friday")).toBeVisible();
  await pane.getByRole("button", { name: "Close task" }).click(); await page.getByRole("link", { name: "My tasks" }).click();
  await page.getByRole("button", { name: "Complete Train the team" }).click(); await expect(page.getByText("No open tasks")).toBeVisible();
});

test("F02: drag a card to another column and it stays", async ({ page }) => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "P" }); await call(a.c, "task.create", { title: "Drag me", project: p.id }); await enter(page, a.c);
  await page.goto(`${BASE}/p/${p.id}?view=board`);
  await page.getByRole("article").getByRole("button", { name: "Drag me", exact: true }).dragTo(page.getByRole("region", { name: "In progress" }));
  await expect(page.getByRole("region", { name: "In progress" }).getByRole("button", { name: "Drag me", exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole("region", { name: "In progress" }).getByRole("button", { name: "Drag me", exact: true })).toBeVisible();
});

test("F04: the inbox opens the task and marks it read", async ({ page }) => {
  const a = await person("Ama", "W"), b = await join(a.c, "Ben"); const p = await call(a.c, "project.create", { name: "P" }); await call(a.c, "task.create", { title: "Check the pump", project: p.id, assignee: b.id });
  await enter(page, b.c); await page.goto(`${BASE}/inbox`); await page.getByRole("button", { name: /assigned you a task: Check the pump/ }).click();
  await expect(page.getByRole("region", { name: "Task detail" }).getByLabel("Task name")).toHaveValue("Check the pump"); await expect.poll(async () => (await call(b.c, "me")).unread).toBe(0);
  await page.keyboard.press("Escape"); await expect(page.getByRole("region", { name: "Task detail" })).toHaveCount(0);
  await page.keyboard.press("Control+k"); await page.getByLabel("Search tasks and projects").fill("pump"); await expect(page.getByRole("link", { name: /Check the pump/ })).toBeVisible();
});

test("F07: a rule made on screen completes a moved task", async ({ page }) => {
  const a = await person("Ama", "W"), p = await call(a.c, "project.create", { name: "P" }), t = await call(a.c, "task.create", { title: "T", project: p.id }); await enter(page, a.c);
  await page.goto(`${BASE}/p/${p.id}?view=setup`); await page.getByLabel("Trigger section").selectOption({ label: "Done" }); await page.getByRole("button", { name: "Add rule" }).click(); await expect(page.getByText("When a task is moved to Done, complete it")).toBeVisible();
  await page.goto(`${BASE}/p/${p.id}?view=board`); await page.getByLabel("Move T to").selectOption({ label: "Done" }); await expect.poll(async () => !!(await call(a.c, "task.get", { id: t.id })).completed_at).toBe(true);
});

test("F05: a new person joins from an invite link", async ({ page }) => {
  const a = await person("Ama", "River Trust"), { url } = await call(a.c, "invite.create", { role: "member" });
  await page.goto(url); await page.getByRole("link", { name: "Create account" }).click(); await page.getByLabel("Full name").fill("New Person"); await page.getByLabel("Email").fill(`${unique("inv")}@example.test`); await page.getByLabel("Password").fill("correct horse battery"); await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Join workspace" }).click(); await expect(page.getByText("River Trust")).toBeVisible();
  // The 401 before sign-in is expected: the page asks who is signed in.
  problems.splice(0, problems.length, ...problems.filter((x) => !x.includes("401")));
});

test("every screen: accessible, and no sideways scroll on a phone", async ({ page }) => {
  test.setTimeout(180000);
  const a = await person("Akosua Darko", "Field Team"), b = await join(a.c, "Kwame Asante"), p = await call(a.c, "project.create", { name: "Clean water survey", color: "blue" });
  const s = (await call(a.c, "project.get", { id: p.id })).sections, make = (title: string, n: number, x: object = {}) => call(a.c, "task.create", { title, project: p.id, section: s[n].id, ...x });
  await call(a.c, "field.create", { project: p.id, name: "Region", type: "select", options: ["North", "South"] });
  const t1 = await make("Agree the sample size", 2, { assignee: a.id, start_on: day(-9), due_on: day(-5), priority: "high" }), t2 = await make("Write the household questions", 1, { assignee: b.id, start_on: day(-4), due_on: day(2), priority: "medium" });
  const t3 = await make("Train field staff", 0, { assignee: b.id, start_on: day(3), due_on: day(5) }), t4 = await make("Collect data in the first three districts and check every form the same day", 0, { assignee: a.id, start_on: day(6), due_on: day(14), priority: "high" });
  await make("Baseline report ready", 0, { due_on: day(20), kind: "milestone" }); await make("Late travel claim", 1, { assignee: a.id, due_on: day(-1), priority: "low" });
  await call(a.c, "task.update", { id: t1.id, done: true }); await call(a.c, "task.block", { id: t3.id, by: t2.id, on: true }); await call(a.c, "task.block", { id: t4.id, by: t3.id, on: true });
  await call(b.c, "task.comment", { id: t4.id, body: "Two tablets need new batteries." }); await call(a.c, "status.create", { project: p.id, status: "at_risk", body: "Questions are two days late." });
  await call(a.c, "goal.save", { name: "Survey 1,200 homes", target: 1200, unit: "homes" }); await call(a.c, "goal.save", { name: "Finish the survey project", project: p.id }); await call(a.c, "rule.create", { project: p.id, trigger: "moved_to", trigger_section: s[2].id, action: "complete" });
  await enter(page, a.c);
  const views = ["list", "board", "timeline", "calendar", "dashboard", "overview", "setup"].map((v) => [v, `/p/${p.id}?view=${v}`]), all = [...["home", "tasks", "inbox", "projects", "goals", "team", "settings"].map((x) => [x, `/${x}`]), ...views, ["task", `/p/${p.id}?view=list&task=${t4.id}`]];
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const [name, url] of all) {
      await page.goto(BASE + url); await expect(page.locator("[aria-busy=true]")).toHaveCount(0); await page.waitForTimeout(150);
      await page.screenshot({ path: `replica/clone-screens/${name}-${w}.png` });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} ${w}`).toBeLessThanOrEqual(0);
      const bad = (await new AxeBuilder({ page }).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact!)).map((v) => `${name} ${w}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 120)).join(" | ")}`);
      expect.soft(bad).toEqual([]);
    }
  }
});
