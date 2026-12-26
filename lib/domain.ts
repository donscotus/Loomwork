import { appUrl } from "./config";
import { ApiError } from "./auth";
import { q, type Q, type Row } from "./db";
import { postChat } from "./google";
import { sendMail } from "./mail";

/** Work that must wait for the commit: mail, chat alerts. */
export type Later = (() => Promise<unknown>)[];

export async function needProject(db: Q, user: string, project: string, lock = false): Promise<Row> {
  const [p] = await db(`select * from @projects where id=$1 and loom.can_see_project($2,id)${lock ? " for update" : ""}`, [project, user]);
  if (!p) throw new ApiError(404, "This project does not exist, or you do not have access.");
  return p;
}
export async function needTask(db: Q, user: string, task: string, lock = false): Promise<Row> {
  const [t] = await db(`select * from @tasks where id=$1 and loom.can_see_task($2,id)${lock ? " for update" : ""}`, [task, user]);
  if (!t) throw new ApiError(404, "This task does not exist, or you do not have access.");
  return t;
}

export const log = (db: Q, task: string, user: string | null, body: string, kind = "activity") =>
  db("insert into @events (task_id,user_id,kind,body) values ($1,$2,$3,$4)", [task, user, kind, body]);

export const follow = (db: Q, task: string, user: string) =>
  db("insert into @task_followers (task_id,user_id) values ($1,$2) on conflict do nothing", [task, user]);

export async function notify(db: Q, later: Later, task: Row, actor: string, users: string[], body: string) {
  const to = [...new Set(users)].filter((u) => u && u !== actor);
  if (!to.length) return;
  const people = await db(`insert into @notifications (user_id,workspace_id,task_id,actor_id,body)
    select u.id,$2,$3,$4,$5 from @users u where u.id = any($1::uuid[]) and loom.can_see_task(u.id,$3) returning user_id`,
    [to, task.workspace_id, task.id, actor, body]);
  const mail = await db("select u.email, a.name actor from @users u, @users a where u.id = any($1::uuid[]) and u.email_on and a.id=$2", [people.map((p) => p.user_id), actor]);
  for (const m of mail) later.push(() => sendMail(m.email, `${m.actor} ${body}: ${task.title}`, `${m.actor} ${body}.\n\n${task.title}\n${appUrl()}/tasks?task=${task.id}`));
}

export const followers = async (db: Q, task: string) =>
  (await db("select user_id from @task_followers where task_id=$1", [task])).map((r) => r.user_id as string);

/** Puts a task in the calendar queue for each listed person who has sync on. */
export const queueCalendar = (db: Q, task: string, users: (string | null)[]) =>
  db(`insert into @calendar_queue (user_id,task_id) select user_id,$1 from @google_accounts where calendar_on and user_id = any($2::uuid[])
    on conflict (user_id,task_id) do update set attempts=0, run_after=now()`, [task, users.filter(Boolean)]);

export async function checkAssignee(db: Q, workspace: string, project: string | null, user: string | null) {
  if (!user) return;
  const [m] = await db("select 1 from @workspace_members where workspace_id=$1 and user_id=$2", [workspace, user]);
  if (!m) throw new ApiError(400, "That person is not in this workspace.");
  if (project) {
    const [ok] = await db("select loom.can_see_project($1,$2) ok", [user, project]);
    if (!ok.ok) throw new ApiError(400, "This project is private. Add the person to the project first.");
  }
}

/** Position for a new spot in a section. Holds the section row, so two moves cannot collide. */
export async function slot(db: Q, section: string, before: string | null, moving: string | null) {
  await db("select 1 from @sections where id=$1 for update", [section]);
  const rows = await db("select id, position from @tasks where section_id=$1 and parent_id is null and id is distinct from $2 order by position, id", [section, moving]);
  let i = before ? rows.findIndex((r) => r.id === before) : rows.length;
  if (i < 0) i = rows.length;
  const lo = i > 0 ? rows[i - 1].position : null, hi = i < rows.length ? rows[i].position : null;
  if (lo !== null && hi !== null && hi - lo < 1e-6) {
    await db(`update @tasks t set position=x.n*1024 from (select id, row_number() over (order by position,id) n from @tasks where section_id=$1 and parent_id is null) x where x.id=t.id`, [section]);
    return slot(db, section, before, moving);
  }
  return lo === null ? (hi === null ? 1024 : hi - 1024) : hi === null ? lo + 1024 : (lo + hi) / 2;
}

const pad = (n: number) => String(n).padStart(2, "0");
export function shiftDate(d: string, every: string) {
  const [y, m, day] = d.split("-").map(Number);
  if (every === "monthly") { // Jan 31 goes to the last day of February
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const t = new Date(Date.UTC(y, m, Math.min(day, last)));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
  }
  return new Date(Date.UTC(y, m - 1, day + (every === "weekly" ? 7 : 1))).toISOString().slice(0, 10);
}

export async function setDone(db: Q, later: Later, task: Row, actor: string, done: boolean, depth = 0): Promise<void> {
  if (!!task.completed_at === done) return;
  await db(`update @tasks set completed_at=${done ? "now()" : "null"}, updated_at=now()${done ? "" : ", approval=null"} where id=$1`, [task.id]);
  await log(db, task.id, actor, done ? "completed this task" : "reopened this task");
  await queueCalendar(db, task.id, [task.assignee_id]);
  if (!done) return;
  await notify(db, later, task, actor, await followers(db, task.id), "completed a task");
  const freed = await db(`select t.* from @task_dependencies d join @tasks t on t.id=d.task_id where d.blocked_by=$1 and t.completed_at is null
    and not exists (select 1 from @task_dependencies d2 join @tasks b on b.id=d2.blocked_by where d2.task_id=t.id and b.completed_at is null)`, [task.id]);
  for (const f of freed) await notify(db, later, f, actor, [f.assignee_id], "cleared the last blocker on a task");
  if (task.repeat !== "none" && (task.due_on || task.start_on)) {
    const next = (d: string | null) => (d ? shiftDate(d, task.repeat) : null);
    const [n] = await db(`insert into @tasks (workspace_id,project_id,section_id,parent_id,title,notes,kind,priority,assignee_id,start_on,due_on,repeat,position,created_by)
      select workspace_id,project_id,section_id,parent_id,title,notes,kind,priority,assignee_id,$2,$3,repeat,position+0.001,created_by from @tasks where id=$1 returning *`,
      [task.id, next(task.start_on), next(task.due_on)]);
    await db("update @tasks set repeat='none' where id=$1", [task.id]); // reopening and closing again must not add a second copy
    await db("insert into @task_followers select $1,user_id from @task_followers where task_id=$2", [n.id, task.id]);
    await db("insert into @field_values select $1,field_id,value from @field_values where task_id=$2", [n.id, task.id]);
    await log(db, n.id, actor, "created this from a repeating task");
    await queueCalendar(db, n.id, [n.assignee_id]);
  }
  await chat(db, later, task, actor, "completed");
  await runRules(db, later, task.id, actor, "completed", null, depth);
}

export async function chat(db: Q, later: Later, task: Row, actor: string, verb: string) {
  if (!task.project_id || task.parent_id) return;
  const [p] = await db("select p.name, p.chat_webhook, u.name actor from @projects p, @users u where p.id=$1 and u.id=$2", [task.project_id, actor]);
  if (p?.chat_webhook) later.push(() => postChat(p.chat_webhook, `${p.actor} ${verb} "${task.title}" in ${p.name}\n${appUrl()}/p/${task.project_id}?task=${task.id}`));
}

/** Rules can set off other rules. Depth stops a loop. */
export async function runRules(db: Q, later: Later, taskId: string, actor: string, trigger: string, section: string | null, depth = 0): Promise<void> {
  if (depth > 4) return;
  const [t0] = await db("select * from @tasks where id=$1", [taskId]);
  if (!t0?.project_id || t0.parent_id) return;
  const rules = await db("select * from @rules where project_id=$1 and trigger=$2 and (trigger_section is null or trigger_section=$3) order by created_at", [t0.project_id, trigger, section]);
  for (const r of rules) {
    const [t] = await db("select * from @tasks where id=$1", [taskId]);
    if (r.action === "complete") await setDone(db, later, t, actor, true, depth + 1);
    if (r.action === "set_priority" && t.priority !== r.action_value) {
      await db("update @tasks set priority=$2, updated_at=now() where id=$1", [taskId, r.action_value]);
      await log(db, taskId, null, `A rule set priority to ${r.action_value}`);
    }
    if (r.action === "assign" && t.assignee_id !== r.action_value) {
      const [ok] = await db("select name, loom.can_see_project(id,$2) ok from @users where id=$1", [r.action_value, t.project_id]);
      if (!ok?.ok) continue; // the person has left the project
      await db("update @tasks set assignee_id=$2, updated_at=now() where id=$1", [taskId, r.action_value]);
      await follow(db, taskId, r.action_value);
      await log(db, taskId, null, `A rule assigned this to ${ok.name}`);
      await notify(db, later, t, actor, [r.action_value], "assigned you a task");
      await queueCalendar(db, taskId, [t.assignee_id, r.action_value]);
    }
    if (r.action === "move_to" && t.section_id !== r.action_value) {
      const [s] = await db("select name from @sections where id=$1 and project_id=$2", [r.action_value, t.project_id]);
      if (!s) continue;
      await db("update @tasks set section_id=$2, position=$3, updated_at=now() where id=$1", [taskId, r.action_value, await slot(db, r.action_value, null, taskId)]);
      await log(db, taskId, null, `A rule moved this to ${s.name}`);
      await runRules(db, later, taskId, actor, "moved_to", r.action_value, depth + 1);
    }
  }
}

export async function createTask(db: Q, later: Later, user: string, workspace: string, i: Row): Promise<Row> {
  if (i.start_on && i.due_on && i.start_on > i.due_on) throw new ApiError(400, "The start date is after the due date.");
  let project: string | null = i.project ?? null, section: string | null = null, pos = 0;
  if (i.parent) {
    const p = await needTask(db, user, i.parent);
    if (p.workspace_id !== workspace) throw new ApiError(404, "This task is in another workspace.");
    if (p.parent_id) throw new ApiError(400, "Subtasks go one level deep.");
    project = p.project_id;
    pos = (await db("select coalesce(max(position),0)+1024 n from @tasks where parent_id=$1", [i.parent]))[0].n;
  } else if (project) {
    const p = await needProject(db, user, project);
    if (p.workspace_id !== workspace) throw new ApiError(404, "This project is in another workspace.");
    const [s] = await db("select id from @sections where project_id=$1 and ($2::uuid is null or id=$2) order by position limit 1", [project, i.section ?? null]);
    if (!s) throw new ApiError(400, "Add a section to this project first.");
    section = s.id;
    pos = await slot(db, s.id, null, null);
  }
  await checkAssignee(db, workspace, project, i.assignee ?? null);
  const [t] = await db(`insert into @tasks (workspace_id,project_id,section_id,parent_id,title,notes,assignee_id,start_on,due_on,priority,kind,position,created_by)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning *`,
    [workspace, project, section, i.parent ?? null, i.title, i.notes ?? "", i.assignee ?? null, i.start_on ?? null, i.due_on ?? null, i.priority ?? "none", i.kind ?? "task", pos, user]);
  await follow(db, t.id, user);
  if (t.assignee_id) await follow(db, t.id, t.assignee_id);
  await log(db, t.id, user, "created this task");
  await notify(db, later, t, user, [t.assignee_id], "assigned you a task");
  await queueCalendar(db, t.id, [t.assignee_id]);
  await chat(db, later, t, user, "added");
  await runRules(db, later, t.id, user, "created", section);
  return t;
}

export async function projectCsv(user: string, project: string) {
  const p = await needProject(q, user, project);
  const fields = await q("select id,name from @fields where project_id=$1 order by position,id", [project]);
  const rows = await q(`select t.*, s.name section, u.name assignee, pt.title parent,
      (select jsonb_object_agg(field_id,value) from @field_values v where v.task_id=t.id) vals
    from @tasks t left join @tasks pt on pt.id=t.parent_id left join @sections s on s.id=coalesce(t.section_id,pt.section_id) left join @users u on u.id=t.assignee_id
    where t.project_id=$1 order by s.position, coalesce(pt.position,t.position), t.parent_id nulls first, t.position`, [project]);
  const cell = (v: unknown) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheets run cells that start like a formula
    return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const head = ["Task", "Parent task", "Section", "Assignee", "Start", "Due", "Priority", "Type", "Completed", "Notes", ...fields.map((f) => f.name)];
  const lines = rows.map((r) => [r.title, r.parent, r.section, r.assignee, r.start_on, r.due_on, r.priority === "none" ? "" : r.priority, r.kind,
    r.completed_at?.toISOString().slice(0, 10), r.notes, ...fields.map((f) => r.vals?.[f.id])]);
  return { name: p.name as string, csv: [head, ...lines].map((l) => l.map(cell).join(",")).join("\r\n") };
}
