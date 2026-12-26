import { z } from "zod";
import { ApiError, endSession, rateLimit, startSession, type Session } from "./auth";
import { PROJECT_COLORS, appUrl, googleOn } from "./config";
import { checkPassword, hashPassword, newToken, sha256 } from "./crypto";
import { q, tx, type Q, type Row } from "./db";
import { checkAssignee, createTask, follow, followers, log, needProject, needTask, notify, projectCsv, queueCalendar, runRules, setDone, slot, type Later } from "./domain";
import { CHAT_WEBHOOK, SCOPE_CALENDAR, SCOPE_DRIVE, accessToken, createSheet, postChat } from "./google";
import { mailOn, sendMail } from "./mail";

type Ctx = { db: Q; later: Later; ip: string; user: string; ws: string; role: string; s: Session };
type Action = { level: "public" | "user" | "member" | "admin"; schema: z.ZodType; run: (i: any, c: Ctx) => Promise<unknown>; tx: boolean };

function def<S extends z.ZodType>(level: Action["level"], schema: S, run: (i: z.infer<S>, c: Ctx) => Promise<unknown>, opts: { tx?: boolean } = {}): Action {
  return { level, schema, run, tx: opts.tx ?? true };
}

const id = z.uuid();
const day = z.iso.date();
const text = (max: number) => z.string().trim().min(1, "Fill in this field.").max(max);
const none = z.object({});
const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address."));
const password = z.string().min(10, "Use at least 10 characters.").max(200);
const priority = z.enum(["none", "low", "medium", "high"]);
const kind = z.enum(["task", "milestone", "approval"]);
const webUrl = z.url({ protocol: /^https?$/ }).max(2000);

const DEFAULT_SECTIONS = ["To do", "In progress", "Done"];
const TASK_COLS = `t.id,t.project_id,t.section_id,t.parent_id,t.title,t.kind,t.approval,t.priority,t.assignee_id,t.start_on,t.due_on,t.repeat,t.completed_at,t.position,t.created_at,
  (select count(*) from @tasks c where c.parent_id=t.id) subtasks, (select count(*) from @tasks c where c.parent_id=t.id and c.completed_at is not null) subtasks_done,
  (select count(*) from @events e where e.task_id=t.id and e.kind='comment') comments,
  coalesce((select array_agg(d.blocked_by) from @task_dependencies d where d.task_id=t.id),'{}') blocked_by,
  exists(select 1 from @task_dependencies d join @tasks b on b.id=d.blocked_by where d.task_id=t.id and b.completed_at is null) blocked`;

async function canManage(c: Ctx, p: Row) {
  if (p.owner_id !== c.user && c.role === "member") throw new ApiError(403, "Only the project owner or a workspace admin can do this.");
}
const inProject = async (c: Ctx, project: string, manage = false) => {
  const p = await needProject(c.db, c.user, project);
  if (p.workspace_id !== c.ws) throw new ApiError(404, "This project is in another workspace.");
  if (manage) await canManage(c, p);
  return p;
};
async function sectionOf(c: Ctx, section: string) {
  const [s] = await c.db("select * from @sections where id=$1", [section]);
  if (!s) throw new ApiError(404, "This section no longer exists.");
  await inProject(c, s.project_id);
  return s;
}
async function createWorkspace(db: Q, user: string, name: string, hash: string) {
  const [w] = await db("insert into @workspaces (name) values ($1) returning id", [name]);
  await db("insert into @workspace_members (workspace_id,user_id,role) values ($1,$2,'owner')", [w.id, user]);
  await db("update @sessions set workspace_id=$2 where token_hash=$1", [hash, w.id]);
  return w;
}
async function leaveWorkspace(db: Q, ws: string, user: string) {
  await db("delete from @project_members pm using @projects p where p.id=pm.project_id and p.workspace_id=$1 and pm.user_id=$2", [ws, user]);
  await db("delete from @task_followers f using @tasks t where t.id=f.task_id and t.workspace_id=$1 and f.user_id=$2", [ws, user]);
  await db("delete from @api_tokens where workspace_id=$1 and user_id=$2", [ws, user]);
  await db("delete from @notifications where workspace_id=$1 and user_id=$2", [ws, user]);
  const open = await db("update @tasks set assignee_id=null where workspace_id=$1 and assignee_id=$2 and completed_at is null returning id", [ws, user]);
  for (const t of open) await queueCalendar(db, t.id, [user]);
  await db("delete from @workspace_members where workspace_id=$1 and user_id=$2", [ws, user]);
}

export const actions: Record<string, Action> = {
  /* Accounts */
  "auth.signup": def("public", z.object({ name: text(80), email, password }), async (i, c) => {
    await rateLimit(`signup:${c.ip}`, 10, 3600);
    const [u] = await q("insert into @users (name,email,password_hash) values ($1,$2,$3) on conflict do nothing returning id", [i.name, i.email, await hashPassword(i.password)]);
    if (!u) throw new ApiError(409, "This email already has an account. Sign in instead.");
    await startSession(u.id);
  }, { tx: false }),
  "auth.login": def("public", z.object({ email, password: z.string().max(200) }), async (i, c) => {
    await rateLimit(`login:${c.ip}`, 50, 900);
    await rateLimit(`login:${i.email}`, 10, 900);
    const [u] = await q("select id,password_hash from @users where lower(email)=$1", [i.email]);
    if (!(await checkPassword(i.password, u?.password_hash ?? null))) throw new ApiError(401, "The email or password is wrong.");
    await startSession(u.id);
  }, { tx: false }),
  "auth.logout": def("public", none, async () => endSession(), { tx: false }),
  "auth.options": def("public", none, async () => ({ google: googleOn(), mail: mailOn() }), { tx: false }),
  "auth.forgot": def("public", z.object({ email }), async (i, c) => {
    await rateLimit(`forgot:${c.ip}`, 10, 3600);
    await rateLimit(`forgot:${i.email}`, 3, 3600);
    const [u] = await q("select id from @users where lower(email)=$1", [i.email]);
    if (!u) return; // same answer either way
    const token = newToken();
    await q("delete from @password_resets where user_id=$1 or expires_at<now()", [u.id]);
    await q("insert into @password_resets values ($1,$2,now()+interval '1 hour')", [sha256(token), u.id]);
    c.later.push(() => sendMail(i.email, "Reset your password", `Open this link within one hour to set a new password:\n${appUrl()}/reset/${token}\n\nIf you did not ask for this, ignore this email.`));
  }, { tx: false }),
  "auth.reset": def("public", z.object({ token: z.string().max(100), password }), async (i, c) => {
    await rateLimit(`reset:${c.ip}`, 10, 3600);
    const hash = await hashPassword(i.password);
    const [r] = await c.db("delete from @password_resets where token_hash=$1 and expires_at>now() returning user_id", [sha256(i.token)]);
    if (!r) throw new ApiError(400, "This link has expired. Ask for a new one.");
    await c.db("update @users set password_hash=$2 where id=$1", [r.user_id, hash]);
    await c.db("delete from @sessions where user_id=$1", [r.user_id]);
  }),
  "me": def("user", none, async (_i, c) => {
    const [user] = await q("select id,name,email,email_on,password_hash is not null has_password from @users where id=$1", [c.user]);
    const workspaces = await q("select w.id,w.name,m.role from @workspace_members m join @workspaces w on w.id=m.workspace_id where m.user_id=$1 order by w.name", [c.user]);
    const [g] = await q("select email,scopes,calendar_on,last_error from @google_accounts where user_id=$1", [c.user]);
    const [n] = await q("select count(*) n from @notifications where user_id=$1 and workspace_id=$2 and read_at is null", [c.user, c.ws]);
    const members = c.ws ? await q("select u.id,u.name,u.email,m.role from @workspace_members m join @users u on u.id=m.user_id where m.workspace_id=$1 order by u.name", [c.ws]) : [];
    return {
      user, workspaces, members, workspace: workspaces.find((w) => w.id === c.ws) ?? null, unread: n.n, mail: mailOn(),
      google: { available: googleOn(), picker: !!(process.env.GOOGLE_PICKER_API_KEY && process.env.GOOGLE_PROJECT_NUMBER), connected: !!g, email: g?.email, calendar_on: !!g?.calendar_on,
        calendar_ok: !!g?.scopes.split(" ").includes(SCOPE_CALENDAR), drive_ok: !!g?.scopes.split(" ").includes(SCOPE_DRIVE), error: g?.last_error },
    };
  }, { tx: false }),
  "me.update": def("user", z.object({ name: text(80).optional(), email_on: z.boolean().optional() }), async (i, c) =>
    c.db("update @users set name=coalesce($2,name), email_on=coalesce($3,email_on) where id=$1", [c.user, i.name ?? null, i.email_on ?? null])),
  "me.signOutOthers": def("user", none, async (_i, c) => c.db("delete from @sessions where user_id=$1 and token_hash<>$2", [c.user, c.s.hash])),
  "me.delete": def("user", z.object({ confirm: email }), async (i, c) => {
    const [u] = await c.db("select email from @users where id=$1", [c.user]);
    if (u.email.toLowerCase() !== i.confirm) throw new ApiError(400, "Type your own email address to confirm.");
    const owned = await c.db(`select w.id, w.name, (select count(*) from @workspace_members x where x.workspace_id=w.id) n,
      (select count(*) from @workspace_members x where x.workspace_id=w.id and x.role='owner') owners
      from @workspace_members m join @workspaces w on w.id=m.workspace_id where m.user_id=$1 and m.role='owner'`, [c.user]);
    const stuck = owned.find((w) => w.owners === 1 && w.n > 1);
    if (stuck) throw new ApiError(400, `Make someone else an owner of ${stuck.name} first.`);
    for (const w of owned.filter((w) => w.n === 1)) await c.db("delete from @workspaces where id=$1", [w.id]);
    await c.db("delete from @users where id=$1", [c.user]);
  }),

  /* Workspaces and people */
  "workspace.create": def("user", z.object({ name: text(80) }), async (i, c) => createWorkspace(c.db, c.user, i.name, c.s.hash)),
  "workspace.switch": def("user", z.object({ id }), async (i, c) => {
    const [m] = await c.db("select 1 from @workspace_members where user_id=$1 and workspace_id=$2", [c.user, i.id]);
    if (!m) throw new ApiError(404, "You are not in that workspace.");
    await c.db("update @sessions set workspace_id=$2 where token_hash=$1", [c.s.hash, i.id]);
  }),
  "workspace.rename": def("admin", z.object({ name: text(80) }), async (i, c) => c.db("update @workspaces set name=$2 where id=$1", [c.ws, i.name])),
  "member.role": def("admin", z.object({ user: id, role: z.enum(["owner", "admin", "member"]) }), async (i, c) => {
    await c.db("select 1 from @workspaces where id=$1 for update", [c.ws]);
    const all = await c.db("select user_id,role from @workspace_members where workspace_id=$1", [c.ws]);
    const m = all.find((x) => x.user_id === i.user);
    if (!m) throw new ApiError(404, "That person is not in this workspace.");
    if ((m.role === "owner" || i.role === "owner") && c.role !== "owner") throw new ApiError(403, "Only an owner can change owners.");
    if (m.role === "owner" && i.role !== "owner" && all.filter((x) => x.role === "owner").length === 1) throw new ApiError(400, "A workspace needs at least one owner.");
    await c.db("update @workspace_members set role=$3 where workspace_id=$1 and user_id=$2", [c.ws, i.user, i.role]);
  }),
  "member.remove": def("member", z.object({ user: id }), async (i, c) => {
    await c.db("select 1 from @workspaces where id=$1 for update", [c.ws]);
    const all = await c.db("select user_id,role from @workspace_members where workspace_id=$1", [c.ws]);
    const m = all.find((x) => x.user_id === i.user);
    if (!m) throw new ApiError(404, "That person is not in this workspace.");
    if (i.user !== c.user && (c.role === "member" || (m.role === "owner" && c.role !== "owner"))) throw new ApiError(403, "You do not have permission to remove this person.");
    if (m.role === "owner" && all.filter((x) => x.role === "owner").length === 1) throw new ApiError(400, "A workspace needs at least one owner.");
    await leaveWorkspace(c.db, c.ws, i.user);
  }),
  "invite.create": def("admin", z.object({ role: z.enum(["admin", "member"]) }), async (i, c) => {
    const token = newToken();
    await c.db("insert into @invites (token_hash,workspace_id,role,created_by) values ($1,$2,$3,$4)", [sha256(token), c.ws, i.role, c.user]);
    return { url: `${appUrl()}/invite/${token}` };
  }),
  "invite.list": def("admin", none, async (_i, c) => c.db("select i.id,i.role,i.expires_at,u.name by from @invites i left join @users u on u.id=i.created_by where i.workspace_id=$1 and i.expires_at>now() order by i.created_at desc", [c.ws])),
  "invite.revoke": def("admin", z.object({ id }), async (i, c) => c.db("delete from @invites where id=$1 and workspace_id=$2", [i.id, c.ws])),
  "invite.peek": def("public", z.object({ token: z.string().max(100) }), async (i, c) => {
    await rateLimit(`invite:${c.ip}`, 60, 900);
    const [r] = await q("select w.name,i.role from @invites i join @workspaces w on w.id=i.workspace_id where i.token_hash=$1 and i.expires_at>now()", [sha256(i.token)]);
    return r ?? null;
  }, { tx: false }),
  "invite.accept": def("user", z.object({ token: z.string().max(100) }), async (i, c) => {
    const [r] = await c.db("select workspace_id,role from @invites where token_hash=$1 and expires_at>now()", [sha256(i.token)]);
    if (!r) throw new ApiError(400, "This invite has expired. Ask for a new link.");
    await c.db("insert into @workspace_members (workspace_id,user_id,role) values ($1,$2,$3) on conflict do nothing", [r.workspace_id, c.user, r.role]);
    await c.db("update @sessions set workspace_id=$2 where token_hash=$1", [c.s.hash, r.workspace_id]);
  }),

  /* Projects */
  "project.list": def("member", none, async (_i, c) => q(`select p.id,p.name,p.color,p.private,p.owner_id,p.due_on,p.archived_at is not null archived,
      (select count(*) from @tasks t where t.project_id=p.id and t.parent_id is null) total,
      (select count(*) from @tasks t where t.project_id=p.id and t.parent_id is null and t.completed_at is not null) done,
      (select count(*) from @tasks t where t.project_id=p.id and t.completed_at is null and t.due_on < current_date) overdue,
      (select status from @status_updates s where s.project_id=p.id order by created_at desc limit 1) status
    from @projects p where p.workspace_id=$1 and loom.can_see_project($2,p.id) order by p.archived_at nulls first, lower(p.name)`, [c.ws, c.user]), { tx: false }),
  "project.get": def("member", z.object({ id }), async (i, c) => {
    const p = await inProject({ ...c, db: q }, i.id);
    const { chat_webhook, ...project } = p;
    const [sections, tasks, fields, values, rules, members, updates] = await Promise.all([
      q("select id,name,position from @sections where project_id=$1 order by position,id", [i.id]),
      q(`select ${TASK_COLS} from @tasks t where t.project_id=$1 and t.parent_id is null order by t.position,t.id`, [i.id]),
      q("select id,name,type,options from @fields where project_id=$1 order by position,id", [i.id]),
      q("select v.* from @field_values v join @fields f on f.id=v.field_id where f.project_id=$1", [i.id]),
      q("select * from @rules where project_id=$1 order by created_at", [i.id]),
      q("select user_id from @project_members where project_id=$1", [i.id]),
      q("select * from @status_updates where project_id=$1 order by created_at desc limit 20", [i.id]),
    ]);
    const vals: Record<string, Record<string, string>> = {};
    for (const v of values) (vals[v.task_id] ??= {})[v.field_id] = v.value;
    return { ...project, chat_on: !!chat_webhook, can_manage: p.owner_id === c.user || c.role !== "member", sections, fields, rules, updates, members: members.map((m) => m.user_id), tasks: tasks.map((t) => ({ ...t, values: vals[t.id] ?? {} })) };
  }, { tx: false }),
  "project.create": def("member", z.object({ name: text(120), color: z.enum(PROJECT_COLORS).default("teal"), private: z.boolean().default(false), copy_from: id.optional() }), async (i, c) => {
    const [p] = await c.db("insert into @projects (workspace_id,name,color,private,owner_id) values ($1,$2,$3,$4,$5) returning id", [c.ws, i.name, i.color, i.private, c.user]);
    await c.db("insert into @project_members values ($1,$2)", [p.id, c.user]);
    if (!i.copy_from) {
      for (const [n, s] of DEFAULT_SECTIONS.entries()) await c.db("insert into @sections (project_id,name,position) values ($1,$2,$3)", [p.id, s, (n + 1) * 1024]);
      return p;
    }
    // Copy the structure: sections, fields and open top-level tasks. People and dates stay behind.
    await inProject(c, i.copy_from);
    const map = new Map<string, string>();
    for (const s of await c.db("select * from @sections where project_id=$1", [i.copy_from]))
      map.set(s.id, (await c.db("insert into @sections (project_id,name,position) values ($1,$2,$3) returning id", [p.id, s.name, s.position]))[0].id);
    await c.db("insert into @fields (project_id,name,type,options,position) select $1,name,type,options,position from @fields where project_id=$2", [p.id, i.copy_from]);
    for (const t of await c.db("select * from @tasks where project_id=$1 and parent_id is null and completed_at is null", [i.copy_from]))
      await c.db("insert into @tasks (workspace_id,project_id,section_id,title,notes,kind,priority,position,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [c.ws, p.id, map.get(t.section_id) ?? null, t.title, t.notes, t.kind, t.priority, t.position, c.user]);
    return p;
  }),
  "project.update": def("member", z.object({ id, name: text(120).optional(), brief: z.string().max(20000).optional(), color: z.enum(PROJECT_COLORS).optional(), due_on: day.nullable().optional(),
    private: z.boolean().optional(), archived: z.boolean().optional(), chat_webhook: z.string().max(500).optional() }), async (i, c) => {
    await inProject(c, i.id, ["private", "archived", "chat_webhook"].some((k) => k in i));
    if (i.chat_webhook && !CHAT_WEBHOOK.test(i.chat_webhook)) throw new ApiError(400, "Paste a Google Chat webhook link. It starts with https://chat.googleapis.com/v1/spaces/");
    const { id: pid, archived, ...rest } = i;
    const set: Row = { ...rest };
    if (archived !== undefined) set.archived_at = archived ? new Date() : null;
    if (i.chat_webhook === "") set.chat_webhook = null;
    const keys = Object.keys(set);
    if (!keys.length) return;
    await c.db(`update @projects set ${keys.map((k, n) => `${k}=$${n + 2}`).join(",")} where id=$1`, [pid, ...keys.map((k) => set[k])]);
    if (archived !== undefined || i.private !== undefined || i.name)
      for (const t of await c.db("select id,assignee_id from @tasks where project_id=$1 and assignee_id is not null and due_on is not null", [pid])) await queueCalendar(c.db, t.id, [t.assignee_id]);
  }),
  "project.delete": def("member", z.object({ id }), async (i, c) => {
    await inProject(c, i.id, true);
    for (const t of await c.db("select id,assignee_id from @tasks where project_id=$1 and assignee_id is not null", [i.id])) await queueCalendar(c.db, t.id, [t.assignee_id]);
    await c.db("delete from @projects where id=$1", [i.id]);
  }),
  "project.member": def("member", z.object({ id, user: id, on: z.boolean() }), async (i, c) => {
    const p = await inProject(c, i.id, true);
    if (i.on) {
      await checkAssignee(c.db, c.ws, null, i.user);
      await c.db("insert into @project_members values ($1,$2) on conflict do nothing", [i.id, i.user]);
    } else {
      if (p.owner_id === i.user) throw new ApiError(400, "The project owner stays in the project.");
      await c.db("delete from @project_members where project_id=$1 and user_id=$2", [i.id, i.user]);
    }
    for (const t of await c.db("select id from @tasks where project_id=$1 and assignee_id=$2", [i.id, i.user])) await queueCalendar(c.db, t.id, [i.user]);
  }),
  "project.sheet": def("member", z.object({ id }), async (i, c) => {
    const { name, csv } = await projectCsv(c.user, i.id);
    const token = await accessToken(c.user, SCOPE_DRIVE);
    if (!token) throw new ApiError(400, "Connect Google Drive in Settings first.");
    return { url: (await createSheet(token, name, csv)).webViewLink };
  }, { tx: false }),
  "status.create": def("member", z.object({ project: id, status: z.enum(["on_track", "at_risk", "off_track", "done"]), body: z.string().trim().max(5000) }), async (i, c) => {
    const p = await inProject(c, i.project);
    await c.db("insert into @status_updates (project_id,user_id,status,body) values ($1,$2,$3,$4)", [i.project, c.user, i.status, i.body]);
    if (p.chat_webhook) c.later.push(() => postChat(p.chat_webhook, `${p.name} status: ${i.status.replace("_", " ")}\n${i.body}\n${appUrl()}/p/${p.id}?view=overview`));
  }),
  "section.create": def("member", z.object({ project: id, name: text(80) }), async (i, c) => {
    await inProject(c, i.project);
    return (await c.db("insert into @sections (project_id,name,position) select $1,$2,coalesce(max(position),0)+1024 from @sections where project_id=$1 returning id", [i.project, i.name]))[0];
  }),
  "section.rename": def("member", z.object({ id, name: text(80) }), async (i, c) => { await sectionOf(c, i.id); await c.db("update @sections set name=$2 where id=$1", [i.id, i.name]); }),
  "section.move": def("member", z.object({ id, dir: z.enum(["up", "down"]) }), async (i, c) => {
    const s = await sectionOf(c, i.id);
    const all = await c.db("select id,position from @sections where project_id=$1 order by position,id for update", [s.project_id]);
    const at = all.findIndex((x) => x.id === i.id), other = all[at + (i.dir === "up" ? -1 : 1)];
    if (!other) return;
    await c.db("update @sections set position=case when id=$1 then $3::float8 else $4::float8 end where id in ($1,$2)", [i.id, other.id, other.position, all[at].position]);
  }),
  "section.delete": def("member", z.object({ id }), async (i, c) => {
    const s = await sectionOf(c, i.id);
    await c.db("select 1 from @projects where id=$1 for update", [s.project_id]);
    const [other] = await c.db("select id from @sections where project_id=$1 and id<>$2 order by position limit 1", [s.project_id, i.id]);
    if (!other) throw new ApiError(400, "A project needs at least one section.");
    const from = await slot(c.db, other.id, null, null);
    await c.db("update @tasks set section_id=$2, position=position+$3 where section_id=$1", [i.id, other.id, from]);
    await c.db("delete from @rules where action='move_to' and action_value=$1", [i.id]);
    await c.db("delete from @sections where id=$1", [i.id]);
  }),
  "field.create": def("member", z.object({ project: id, name: text(60), type: z.enum(["text", "number", "select"]), options: z.array(text(60)).max(30).default([]) }), async (i, c) => {
    await inProject(c, i.project);
    if (i.type === "select" && !i.options.length) throw new ApiError(400, "Add at least one option.");
    await c.db("insert into @fields (project_id,name,type,options,position) select $1,$2,$3,$4,coalesce(max(position),0)+1 from @fields where project_id=$1", [i.project, i.name, i.type, JSON.stringify(i.type === "select" ? i.options : [])]);
  }),
  "field.delete": def("member", z.object({ id }), async (i, c) => {
    const [f] = await c.db("select project_id from @fields where id=$1", [i.id]);
    if (!f) return;
    await inProject(c, f.project_id);
    await c.db("delete from @fields where id=$1", [i.id]);
  }),
  "rule.create": def("member", z.object({ project: id, trigger: z.enum(["moved_to", "completed", "created"]), trigger_section: id.nullable().default(null),
    action: z.enum(["complete", "assign", "move_to", "set_priority"]), action_value: z.string().max(60).nullable().default(null) }), async (i, c) => {
    await inProject(c, i.project);
    const own = async (s: string | null) => id.safeParse(s).success && !!(await c.db("select 1 from @sections where id=$1 and project_id=$2", [s, i.project]))[0];
    if (i.trigger === "moved_to" ? !(await own(i.trigger_section)) : i.trigger_section) throw new ApiError(400, "Choose a section for the trigger.");
    if (i.action === "move_to" && !(await own(i.action_value))) throw new ApiError(400, "Choose a section to move to.");
    if (i.action === "assign") { if (!id.safeParse(i.action_value).success) throw new ApiError(400, "Choose a person."); await checkAssignee(c.db, c.ws, i.project, i.action_value); }
    if (i.action === "set_priority" && !priority.safeParse(i.action_value).success) throw new ApiError(400, "Choose a priority.");
    await c.db("insert into @rules (project_id,trigger,trigger_section,action,action_value) values ($1,$2,$3,$4,$5)", [i.project, i.trigger, i.trigger_section, i.action, i.action === "complete" ? null : i.action_value]);
  }),
  "rule.delete": def("member", z.object({ id }), async (i, c) => {
    const [r] = await c.db("select project_id from @rules where id=$1", [i.id]);
    if (!r) return;
    await inProject(c, r.project_id);
    await c.db("delete from @rules where id=$1", [i.id]);
  }),

  /* Tasks */
  "task.create": def("member", z.object({ title: text(300), notes: z.string().max(50000).optional(), project: id.nullable().optional(), section: id.optional(), parent: id.optional(),
    assignee: id.nullable().optional(), start_on: day.nullable().optional(), due_on: day.nullable().optional(), priority: priority.optional(), kind: kind.optional() }),
    async (i, c) => ({ id: (await createTask(c.db, c.later, c.user, c.ws, i)).id })),
  "task.get": def("member", z.object({ id }), async (i, c) => {
    const t = await needTask(q, c.user, i.id);
    if (t.workspace_id !== c.ws) throw new ApiError(404, "This task is in another workspace.");
    const [subtasks, evs, attachments, fol, blockers, blocking, fields, project, parent, siblings] = await Promise.all([
      q("select id,title,completed_at,assignee_id,due_on from @tasks where parent_id=$1 order by position,id", [i.id]),
      q("select e.id,e.kind,e.body,e.created_at,u.name \"user\" from @events e left join @users u on u.id=e.user_id where e.task_id=$1 order by e.id", [i.id]),
      q("select id,name,url,source from @attachments where task_id=$1 order by created_at", [i.id]),
      followers(q, i.id),
      q("select b.id,b.title,b.completed_at from @task_dependencies d join @tasks b on b.id=d.blocked_by where d.task_id=$1", [i.id]),
      q("select b.id,b.title,b.completed_at from @task_dependencies d join @tasks b on b.id=d.task_id where d.blocked_by=$1", [i.id]),
      q("select f.id,f.name,f.type,f.options,v.value from @fields f left join @field_values v on v.field_id=f.id and v.task_id=$2 where f.project_id=$1 order by f.position,f.id", [t.project_id, i.id]),
      q("select id,name,color from @projects where id=$1", [t.project_id]),
      q("select id,title from @tasks where id=$1", [t.parent_id]),
      q("select id,title from @tasks where project_id=$1 and parent_id is null and id<>$2 and completed_at is null order by title limit 500", [t.project_id, i.id]),
    ]);
    const sections = t.project_id && !t.parent_id ? await q("select id,name from @sections where project_id=$1 order by position,id", [t.project_id]) : [];
    return { ...t, subtasks, events: evs, attachments, followers: fol, blockers, blocking, fields: t.parent_id ? [] : fields, project: project[0] ?? null, parent: parent[0] ?? null, siblings, sections };
  }, { tx: false }),
  "task.update": def("member", z.object({ id, title: text(300).optional(), notes: z.string().max(50000).optional(), assignee: id.nullable().optional(), start_on: day.nullable().optional(), due_on: day.nullable().optional(),
    priority: priority.optional(), kind: kind.optional(), repeat: z.enum(["none", "daily", "weekly", "monthly"]).optional(), done: z.boolean().optional(), approval: z.enum(["approved", "changes", "rejected"]).nullable().optional() }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id, true);
    if (t.workspace_id !== c.ws) throw new ApiError(404, "This task is in another workspace.");
    const { id: tid, done, assignee, ...rest } = i;
    const set: Row = { ...rest };
    if (assignee !== undefined) { await checkAssignee(c.db, t.workspace_id, t.project_id, assignee); set.assignee_id = assignee; }
    const start = set.start_on !== undefined ? set.start_on : t.start_on, due = set.due_on !== undefined ? set.due_on : t.due_on;
    if (start && due && start > due) throw new ApiError(400, "The start date is after the due date.");
    const keys = Object.keys(set).filter((k) => set[k] !== t[k]);
    let now: Row = t;
    if (keys.length) {
      [now] = await c.db(`update @tasks set updated_at=now(), ${keys.map((k, n) => `${k}=$${n + 2}`).join(",")} where id=$1 returning *`, [tid, ...keys.map((k) => set[k])]);
      const names = await c.db("select name from @users where id=$1", [now.assignee_id]);
      const said: Record<string, string> = {
        title: `renamed this to "${now.title}"`, notes: "edited the description", assignee_id: now.assignee_id ? `assigned this to ${names[0].name}` : "removed the assignee",
        start_on: now.start_on ? `set the start date to ${now.start_on}` : "removed the start date", due_on: now.due_on ? `set the due date to ${now.due_on}` : "removed the due date",
        priority: `set priority to ${now.priority}`, kind: `changed the type to ${now.kind}`, repeat: now.repeat === "none" ? "stopped repeating this" : `set this to repeat ${now.repeat}`,
        approval: now.approval ? { approved: "approved this", changes: "asked for changes", rejected: "rejected this" }[now.approval as string]! : "cleared the decision",
      };
      for (const k of keys) await log(c.db, tid, c.user, said[k]);
      if (keys.includes("assignee_id") && now.assignee_id) { await follow(c.db, tid, now.assignee_id); await notify(c.db, c.later, now, c.user, [now.assignee_id], "assigned you a task"); }
      if (keys.includes("due_on")) await notify(c.db, c.later, now, c.user, [now.assignee_id], now.due_on ? `moved the due date to ${now.due_on} on a task` : "removed the due date on a task");
      if (keys.includes("approval") && now.approval) await notify(c.db, c.later, now, c.user, await followers(c.db, tid), said.approval.replace(" this", " a task").replace("changes", "changes on a task"));
      if (keys.some((k) => ["title", "due_on", "assignee_id"].includes(k))) await queueCalendar(c.db, tid, [t.assignee_id, now.assignee_id]);
    }
    const decided = i.approval === "approved" || i.approval === "rejected" ? true : done;
    if (decided !== undefined) await setDone(c.db, c.later, now, c.user, decided);
  }),
  "task.move": def("member", z.object({ id, section: id, before: id.nullable().default(null) }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id, true);
    const s = await sectionOf(c, i.section);
    if (t.parent_id || t.project_id !== s.project_id) throw new ApiError(400, "You can move a task only inside its own project.");
    await c.db("update @tasks set section_id=$2, position=$3, updated_at=now() where id=$1", [i.id, i.section, await slot(c.db, i.section, i.before, i.id)]);
    if (t.section_id !== i.section) { await log(c.db, i.id, c.user, `moved this to ${s.name}`); await runRules(c.db, c.later, i.id, c.user, "moved_to", i.section); }
  }),
  "task.setProject": def("member", z.object({ id, project: id.nullable() }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id, true);
    if (t.parent_id) throw new ApiError(400, "Move the parent task instead.");
    let section = null, pos = 0;
    if (i.project) {
      const p = await inProject(c, i.project);
      if (p.workspace_id !== t.workspace_id) throw new ApiError(400, "That project is in another workspace.");
      await checkAssignee(c.db, t.workspace_id, i.project, t.assignee_id);
      section = (await c.db("select id from @sections where project_id=$1 order by position limit 1", [i.project]))[0].id;
      pos = await slot(c.db, section, null, i.id);
    }
    await c.db("delete from @field_values where task_id=$1", [i.id]);
    await c.db("update @tasks set project_id=$2, section_id=$3, position=$4, updated_at=now() where id=$1", [i.id, i.project, section, pos]);
    await c.db("update @tasks set project_id=$2 where parent_id=$1", [i.id, i.project]);
    await log(c.db, i.id, c.user, i.project ? "moved this to another project" : "took this out of its project");
    await queueCalendar(c.db, i.id, [t.assignee_id]);
  }),
  "task.delete": def("member", z.object({ id }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id, true);
    for (const x of await c.db("select id,assignee_id from @tasks where id=$1 or parent_id=$1", [i.id])) await queueCalendar(c.db, x.id, [x.assignee_id]);
    await c.db("delete from @tasks where id=$1", [i.id]);
    return { project: t.project_id };
  }),
  "task.comment": def("member", z.object({ id, body: text(10000) }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id);
    await log(c.db, i.id, c.user, i.body, "comment");
    const before = await followers(c.db, i.id);
    const members = await c.db("select u.id,u.name from @workspace_members m join @users u on u.id=m.user_id where m.workspace_id=$1 and loom.can_see_task(u.id,$2)", [t.workspace_id, i.id]);
    const named = members.filter((m) => i.body.toLowerCase().includes("@" + m.name.toLowerCase())).map((m) => m.id as string);
    await notify(c.db, c.later, t, c.user, named, "mentioned you in a comment");
    await notify(c.db, c.later, t, c.user, before.filter((u) => !named.includes(u)), "commented on a task");
    for (const u of [c.user, ...named]) await follow(c.db, i.id, u);
  }),
  "task.follow": def("member", z.object({ id, user: id, on: z.boolean() }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id);
    if (!i.on) return void (await c.db("delete from @task_followers where task_id=$1 and user_id=$2", [i.id, i.user]));
    await checkAssignee(c.db, t.workspace_id, t.project_id, i.user);
    await follow(c.db, i.id, i.user);
  }),
  "task.block": def("member", z.object({ id, by: id, on: z.boolean() }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id, true), b = await needTask(c.db, c.user, i.by);
    if (!i.on) return void (await c.db("delete from @task_dependencies where task_id=$1 and blocked_by=$2", [i.id, i.by]));
    if (!t.project_id || t.project_id !== b.project_id) throw new ApiError(400, "Both tasks need to be in the same project.");
    await c.db("select 1 from @projects where id=$1 for update", [t.project_id]);
    const [loop] = await c.db(`with recursive up(id) as (select $2::uuid union select d.blocked_by from @task_dependencies d join up on d.task_id=up.id) select 1 from up where id=$1`, [i.id, i.by]);
    if (loop) throw new ApiError(400, "This would make the two tasks wait for each other.");
    await c.db("insert into @task_dependencies values ($1,$2) on conflict do nothing", [i.id, i.by]);
    await log(c.db, i.id, c.user, `marked this as blocked by "${b.title}"`);
  }),
  "task.attach": def("member", z.object({ id, name: text(300), url: webUrl, source: z.enum(["drive", "link"]) }), async (i, c) => {
    await needTask(c.db, c.user, i.id);
    await c.db("insert into @attachments (task_id,source,name,url,added_by) values ($1,$2,$3,$4,$5)", [i.id, i.source, i.name, i.url, c.user]);
    await log(c.db, i.id, c.user, `attached ${i.name}`);
  }),
  "task.detach": def("member", z.object({ id, attachment: id }), async (i, c) => { await needTask(c.db, c.user, i.id); await c.db("delete from @attachments where id=$1 and task_id=$2", [i.attachment, i.id]); }),
  "task.field": def("member", z.object({ id, field: id, value: z.string().trim().max(2000) }), async (i, c) => {
    const t = await needTask(c.db, c.user, i.id);
    const [f] = await c.db("select * from @fields where id=$1 and project_id=$2", [i.field, t.project_id]);
    if (!f) throw new ApiError(404, "This field no longer exists.");
    if (!i.value) return void (await c.db("delete from @field_values where task_id=$1 and field_id=$2", [i.id, i.field]));
    if (f.type === "number" && !Number.isFinite(Number(i.value))) throw new ApiError(400, `${f.name} needs a number.`);
    if (f.type === "select" && !f.options.includes(i.value)) throw new ApiError(400, `Choose one of the options for ${f.name}.`);
    await c.db("insert into @field_values values ($1,$2,$3) on conflict (task_id,field_id) do update set value=excluded.value", [i.id, i.field, i.value]);
  }),

  /* Personal */
  "mytasks": def("member", none, async (_i, c) => q(`select ${TASK_COLS}, p.name project, p.color from @tasks t left join @projects p on p.id=t.project_id
    where t.workspace_id=$1 and t.assignee_id=$2 and p.archived_at is null and (t.completed_at is null or t.completed_at > now()-interval '14 days') and loom.can_see_task($2,t.id)
    order by t.due_on nulls last, t.created_at limit 1000`, [c.ws, c.user]), { tx: false }),
  "inbox": def("member", none, async (_i, c) => q(`select n.id,n.body,n.read_at,n.created_at,n.task_id,t.title,a.name actor from @notifications n left join @tasks t on t.id=n.task_id left join @users a on a.id=n.actor_id
    where n.user_id=$1 and n.workspace_id=$2 and (n.task_id is null or loom.can_see_task($1,n.task_id)) order by n.id desc limit 100`, [c.user, c.ws]), { tx: false }),
  "inbox.read": def("member", z.object({ id: z.number().int().optional(), read: z.boolean().default(true) }), async (i, c) =>
    c.db(`update @notifications set read_at=${i.read ? "now()" : "null"} where user_id=$1 and workspace_id=$2 and ($3::bigint is null or id=$3)`, [c.user, c.ws, i.id ?? null])),
  "search": def("member", z.object({ text: z.string().trim().max(100) }), async (i, c) => {
    if (i.text.length < 2) return { tasks: [], projects: [] };
    const like = `%${i.text.replace(/[\\%_]/g, "\\$&")}%`;
    const [tasks, projects] = await Promise.all([
      q(`select t.id,t.title,t.completed_at,p.name project from @tasks t left join @projects p on p.id=t.project_id where t.workspace_id=$1 and (t.title ilike $3 or t.notes ilike $3) and loom.can_see_task($2,t.id)
        order by t.completed_at is not null, t.updated_at desc limit 20`, [c.ws, c.user, like]),
      q("select id,name,color from @projects where workspace_id=$1 and name ilike $3 and loom.can_see_project($2,id) order by name limit 8", [c.ws, c.user, like]),
    ]);
    return { tasks, projects };
  }, { tx: false }),

  /* Goals */
  "goal.list": def("member", none, async (_i, c) => q(`select g.id,g.name,g.owner_id,g.target,g.unit,g.due_on,p.id project_id,p.name project,
      case when p.id is null then g.current else coalesce((select 100.0*count(*) filter (where completed_at is not null)/nullif(count(*),0) from @tasks t where t.project_id=p.id and t.parent_id is null),0) end as current
    from @goals g left join @projects p on p.id=g.project_id and loom.can_see_project($2,p.id) where g.workspace_id=$1 order by g.due_on nulls last,g.created_at`, [c.ws, c.user]), { tx: false }),
  "goal.save": def("member", z.object({ id: id.optional(), name: text(200).optional(), project: id.nullable().optional(), target: z.number().positive().max(1e12).optional(), current: z.number().min(0).max(1e12).optional(), unit: z.string().trim().max(12).optional(), due_on: day.nullable().optional() }), async (i, c) => {
    if (i.project) await inProject(c, i.project);
    if (!i.id) {
      if (!i.name) throw new ApiError(400, "Give the goal a name.");
      const linked = !!i.project; // a linked goal follows the project's completion, in percent
      await c.db("insert into @goals (workspace_id,name,owner_id,project_id,target,unit,due_on) values ($1,$2,$3,$4,$5,$6,$7)", [c.ws, i.name, c.user, i.project ?? null, linked ? 100 : i.target ?? 100, linked ? "%" : i.unit ?? "%", i.due_on ?? null]);
      return;
    }
    await c.db("update @goals set name=coalesce($3,name), current=coalesce($4,current), target=coalesce($5,target) where id=$1 and workspace_id=$2", [i.id, c.ws, i.name ?? null, i.current ?? null, i.target ?? null]);
  }),
  "goal.delete": def("member", z.object({ id }), async (i, c) => {
    const [g] = await c.db("select owner_id from @goals where id=$1 and workspace_id=$2", [i.id, c.ws]);
    if (g && g.owner_id !== c.user && c.role === "member") throw new ApiError(403, "Only the goal owner or an admin can delete this goal.");
    await c.db("delete from @goals where id=$1 and workspace_id=$2", [i.id, c.ws]);
  }),

  /* Integrations */
  "token.list": def("member", none, async (_i, c) => c.db("select id,name,created_at,last_used_at from @api_tokens where user_id=$1 and workspace_id=$2 order by created_at desc", [c.user, c.ws])),
  "token.create": def("member", z.object({ name: text(60) }), async (i, c) => {
    const token = "loom_" + newToken();
    await c.db("insert into @api_tokens (user_id,workspace_id,name,token_hash) values ($1,$2,$3,$4)", [c.user, c.ws, i.name, sha256(token)]);
    return { token };
  }),
  "token.delete": def("member", z.object({ id }), async (i, c) => c.db("delete from @api_tokens where id=$1 and user_id=$2", [i.id, c.user])),
  "google.calendar": def("user", z.object({ on: z.boolean() }), async (i, c) => {
    const [g] = await c.db("update @google_accounts set calendar_on=$2, last_error=null where user_id=$1 and (not $2 or $3 = any(string_to_array(scopes,' '))) returning user_id", [c.user, i.on, SCOPE_CALENDAR]);
    if (!g) throw new ApiError(400, "Connect Google and allow calendar access first.");
    if (i.on) await c.db("insert into @calendar_queue (user_id,task_id) select $1,id from @tasks where assignee_id=$1 and due_on is not null and completed_at is null on conflict (user_id,task_id) do update set attempts=0,run_after=now()", [c.user]);
    else await c.db("delete from @calendar_queue where user_id=$1", [c.user]);
  }),
  "google.picker": def("user", none, async (_i, c) => {
    const token = await accessToken(c.user, SCOPE_DRIVE);
    if (!token) throw new ApiError(400, "Connect Google Drive in Settings first.");
    return { token, key: process.env.GOOGLE_PICKER_API_KEY, app: process.env.GOOGLE_PROJECT_NUMBER };
  }, { tx: false }),
  "google.disconnect": def("user", none, async (_i, c) => c.db("delete from @google_accounts where user_id=$1", [c.user])),
};

export async function runAction(name: string, input: unknown, s: Session | null, ip: string): Promise<{ out: unknown; later: Later }> {
  const a = Object.hasOwn(actions, name) ? actions[name] : null;
  if (!a) throw new ApiError(404, "Unknown action.");
  if (a.level !== "public" && !s) throw new ApiError(401, "Sign in to continue.");
  if ((a.level === "member" || a.level === "admin") && !s!.workspaceId) throw new ApiError(403, "Choose a workspace first.");
  if (a.level === "admin" && s!.role === "member") throw new ApiError(403, "Only an admin can do this.");
  const parsed = a.schema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, parsed.error.issues[0].message);
  const later: Later = [];
  const ctx = (db: Q): Ctx => ({ db, later, ip, user: s?.userId ?? "", ws: s?.workspaceId ?? (null as any), role: s?.role ?? "", s: s! });
  const out = a.tx ? await tx((db) => a.run(parsed.data, ctx(db))) : await a.run(parsed.data, ctx(q));
  return { out: out ?? null, later };
}
