"use client";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Lock, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { PROJECT_COLORS } from "@/lib/config";
import { PRIORITY, STATUS, act, addDays, api, cap, dayGap, niceDay, niceTime, parseDay, refresh, today, useApi, useMe, type Any } from "@/lib/client";
import { useTaskLink } from "./shell";
import { TaskRow } from "./task-list";
import { Avatar, Done, Due, Editable, Empty, Field, Form, PersonSelect, Priority, Problem, Skeleton, Swatch, useConfirm, useName } from "./ui";

const VIEWS = [["list", "List"], ["board", "Board"], ["timeline", "Timeline"], ["calendar", "Calendar"], ["dashboard", "Dashboard"], ["overview", "Overview"], ["setup", "Setup"]];
const RANK: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };

export function ProjectView({ id, view }: { id: string; view: string }) {
  const { data: p, error } = useApi("project.get", { id }), [who, setWho] = useState<string | null>(null), [show, setShow] = useState("open"), [sort, setSort] = useState("manual");
  const tasks = useMemo(() => {
    const l = (p?.tasks ?? []).filter((t: Any) => (!who || t.assignee_id === who) && (show === "all" || (show === "open") === !t.completed_at));
    if (sort === "due") l.sort((a: Any, b: Any) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
    if (sort === "priority") l.sort((a: Any, b: Any) => RANK[a.priority] - RANK[b.priority]);
    if (sort === "name") l.sort((a: Any, b: Any) => a.title.localeCompare(b.title));
    return l;
  }, [p, who, show, sort]);
  if (error && !p) return <div className="scroll"><Problem error={error} /></div>;
  if (!p) return <div className="scroll"><Skeleton /></div>;
  const V = ({ board: Board, timeline: Timeline, calendar: Calendar, dashboard: Dashboard, overview: Overview, setup: Setup } as Record<string, any>)[view] ?? List;
  const filters = ["list", "board", "timeline", "calendar"].includes(view) || V === List;
  return <>
    <div className="phead" style={{ "--pc": `var(--c-${p.color})` } as any}>
      <div className="row wrap"><Swatch color={p.color} /><h1>{p.name}</h1>{p.private && <span className="pill"><Lock size={11} /> Private</span>}{p.archived_at && <span className="pill warn">Archived</span>}{p.updates[0] && <Link href={`/p/${id}?view=overview`} className={`pill ${STATUS[p.updates[0].status][1]}`}>{STATUS[p.updates[0].status][0]}</Link>}</div>
      <nav className="tabs" aria-label="Project views">{VIEWS.map(([v, l]) => <Link key={v} href={`/p/${id}?view=${v}`} aria-current={view === v ? "page" : undefined}>{l}</Link>)}</nav>
    </div>
    {filters && <div className="row wrap" style={{ padding: "8px 24px", borderBottom: "1px solid var(--border)", flex: "none" }}>
      <PersonSelect className="input auto" label="Filter by assignee" empty="Everyone" value={who} onChange={setWho} />
      <select className="input auto" aria-label="Filter by status" value={show} onChange={(e) => setShow(e.target.value)}><option value="open">Open</option><option value="done">Finished</option><option value="all">All tasks</option></select>
      {V === List && <select className="input auto" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="manual">Manual order</option><option value="due">By due date</option><option value="priority">By priority</option><option value="name">By name</option></select>}
    </div>}
    <div className="scroll" style={{ "--pc": `var(--c-${p.color})` } as any}><V p={p} tasks={tasks} /></div>
  </>;
}
type P = { p: Any; tasks: Any[] };

function AddTask({ project, section }: { project: string; section: string }) {
  return <Form className="addrow" onSubmit={async (d, f) => { await api("task.create", { title: d.title, project, section }); f.reset(); await refresh(); setTimeout(() => f.querySelector("input")?.focus()); }}>
    <input className="input" name="title" aria-label="New task" placeholder="Add a task" required maxLength={300} /><button className="btn icon" aria-label="Add task"><Plus size={16} /></button></Form>;
}
function AddSection({ project }: { project: string }) {
  return <Form className="row" onSubmit={async (d, f) => { await api("section.create", { project, name: d.name }); f.reset(); await refresh(); }}><input className="input" name="name" aria-label="New section" placeholder="Add a section" required maxLength={80} style={{ maxWidth: 240 }} /><button className="btn">Add</button></Form>;
}

function List({ p, tasks }: P) {
  const [confirm, ask] = useConfirm();
  return <div>
    {p.fields.length > 0 && <div className="row small muted hide-s" style={{ justifyContent: "flex-end", padding: "0 8px" }}>{p.fields.map((f: Any) => <span key={f.id} className="cell s">{f.name}</span>)}<span className="cell s">Due</span><span style={{ width: 24 }} /></div>}
    {p.sections.map((s: Any, n: number) => { const rows = tasks.filter((t) => t.section_id === s.id); return <section key={s.id} aria-label={s.name}>
      <div className="shead"><Editable className="input plain" style={{ fontWeight: 650, width: "auto", maxWidth: 260, fieldSizing: "content" }} aria-label="Section name" maxLength={80} value={s.name} onSave={(name: string) => act("section.rename", { id: s.id, name })} /><span className="muted num grow">{rows.length}</span>
        <button className="btn ghost icon" disabled={n === 0} aria-label={`Move ${s.name} up`} onClick={() => act("section.move", { id: s.id, dir: "up" })}><ArrowUp size={15} /></button><button className="btn ghost icon" disabled={n === p.sections.length - 1} aria-label={`Move ${s.name} down`} onClick={() => act("section.move", { id: s.id, dir: "down" })}><ArrowDown size={15} /></button>
        <button className="btn ghost icon" aria-label={`Delete section ${s.name}`} onClick={() => ask({ title: `Delete ${s.name}?`, body: "Its tasks move to the first remaining section.", label: "Delete section", go: () => act("section.delete", { id: s.id }) })}><Trash2 size={15} /></button></div>
      <ul className="list">{rows.map((t) => <TaskRow key={t.id} t={t} fields={p.fields} />)}</ul><AddTask project={p.id} section={s.id} /></section>; })}
    <div style={{ paddingTop: 24 }}><AddSection project={p.id} /></div>{confirm}</div>;
}

function Board({ p, tasks }: P) {
  const { set } = useTaskLink(), name = useName(), drag = useRef<string | null>(null), [over, setOver] = useState("");
  const drop = (section: string, before: string | null) => { const id = drag.current; drag.current = null; setOver(""); if (id && id !== before) act("task.move", { id, section, before }); };
  return <div className="board">{p.sections.map((s: Any) => { const rows = tasks.filter((t) => t.section_id === s.id); return <section key={s.id} aria-label={s.name} className={`col ${over === s.id ? "over" : ""}`}
    onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver(s.id); } }} onDrop={(e) => { e.preventDefault(); drop(s.id, null); }}>
    <h2>{s.name} <span className="muted num">{rows.length}</span></h2>
    {rows.map((t) => <article key={t.id} className={`card ${over === t.id ? "over" : ""}`} draggable onDragStart={(e) => { drag.current = t.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", t.title); }} onDragEnd={() => { drag.current = null; setOver(""); }}
      onDragOver={(e) => { if (drag.current) { e.preventDefault(); e.stopPropagation(); setOver(t.id); } }} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(s.id, t.id); }}>
      <div className="row" style={{ alignItems: "flex-start" }}><Done t={t} /><button className={`tname ${t.completed_at ? "done" : ""}`} onClick={() => set(t.id)}>{t.title}</button></div>
      <div className="row small wrap"><Priority p={t.priority} />{t.blocked && !t.completed_at && <span className="pill bad">Waiting</span>}<Due t={t} /><span className="grow" />{t.assignee_id && <Avatar name={name(t.assignee_id)} />}</div>
      <select className="input small" aria-label={`Move ${t.title} to`} value={t.section_id} onChange={(e) => act("task.move", { id: t.id, section: e.target.value })}>{p.sections.map((x: Any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></article>)}
    <AddTask project={p.id} section={s.id} /></section>; })}<div style={{ width: 260, flex: "none" }}><AddSection project={p.id} /></div></div>;
}

function Calendar({ tasks }: P) {
  const { set } = useTaskLink(), [m, setM] = useState(() => today().slice(0, 7)), first = parseDay(m + "-01");
  const start = addDays(m + "-01", -((first.getDay() + 6) % 7)), last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), weeks = Math.ceil((dayGap(start, m + "-01") + last) / 7);
  const step = (n: number) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); setM(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };
  return <div className="stack"><div className="row"><button className="btn icon" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={16} /></button><button className="btn icon" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={16} /></button><button className="btn" onClick={() => setM(today().slice(0, 7))}>Today</button><h2 aria-live="polite">{first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2></div>
    <div style={{ overflowX: "auto" }}><div className="cal">{Array.from({ length: 7 }, (_, i) => <div key={i} className="dow">{parseDay(addDays(start, i)).toLocaleDateString(undefined, { weekday: "short" })}</div>)}
      {Array.from({ length: weeks * 7 }, (_, i) => { const d = addDays(start, i); return <div key={d} className={`${d.startsWith(m) ? "" : "out"} ${d === today() ? "today" : ""}`}><span className="dn small num">{+d.slice(8)}</span>{tasks.filter((t) => t.due_on === d).map((t) => <button key={t.id} className={`chip ${t.completed_at ? "done" : ""}`} onClick={() => set(t.id)}>{t.title}</button>)}</div>; })}</div></div>
    {tasks.some((t) => !t.due_on) && <p className="muted small">Tasks with no due date, not shown here: {tasks.filter((t) => !t.due_on).length}</p>}</div>;
}

function Timeline({ tasks }: P) {
  const { set } = useTaskLink(), dated: Any[] = tasks.filter((t) => t.due_on || t.start_on).map((t) => ({ ...t, a: t.start_on ?? t.due_on, b: t.due_on ?? t.start_on }));
  if (!dated.length) return <Empty>Give tasks a start or due date to see them here.</Empty>;
  const W = 26, all = [...dated.flatMap((t) => [t.a, t.b]), today()].sort(), from = addDays(all[0], -3), span = Math.min(730, dayGap(from, all[all.length - 1]) + 10);
  const at = new Map(dated.map((t, i) => [t.id, i])), days = Array.from({ length: span }, (_, i) => addDays(from, i)), x = (d: string) => dayGap(from, d) * W;
  return <div style={{ overflowX: "auto", border: "1px solid var(--border)" }}><div className="tl">
    <div className="tlrow small muted"><div className="tlname">Task</div><div className="tltrack" style={{ width: span * W }}>{days.map((d, i) => (i === 0 || d.endsWith("-01") || parseDay(d).getDay() === 1) && <span key={d} style={{ position: "absolute", left: i * W, top: 9, whiteSpace: "nowrap" }}>{d.endsWith("-01") || i === 0 ? "" : +d.slice(8)}{d.endsWith("-01") && <b>{parseDay(d).toLocaleDateString(undefined, { month: "short" })}</b>}</span>)}</div></div>
    <div style={{ position: "relative" }}>{dated.map((t) => <div key={t.id} className="tlrow"><div className="tlname"><span className="trunc">{t.title}</span></div><div className="tltrack" style={{ width: span * W }}><button className={`tlbar ${t.completed_at ? "done" : ""} ${t.blocked && !t.completed_at ? "blocked" : ""}`} style={{ left: x(t.a), width: (dayGap(t.a, t.b) + 1) * W - 2 }} title={`${t.title}, ${niceDay(t.a)} to ${niceDay(t.b)}`} aria-label={`${t.title}, ${niceDay(t.a)} to ${niceDay(t.b)}`} onClick={() => set(t.id)}>{dayGap(t.a, t.b) > 2 && t.title}</button></div></div>)}
      <div style={{ position: "absolute", left: "var(--tn)", top: 0, pointerEvents: "none", ["--tn" as any]: "220px" }} className="tllines"><svg width={span * W} height={dated.length * 36} aria-hidden><line x1={x(today()) + W / 2} x2={x(today()) + W / 2} y1={0} y2={dated.length * 36} stroke="var(--danger)" />
        {dated.flatMap((t) => t.blocked_by.filter((b: string) => at.has(b)).map((b: string) => { const f = dated[at.get(b)!], x1 = x(f.b) + W, y1 = at.get(b)! * 36 + 18, x2 = x(t.a), y2 = at.get(t.id)! * 36 + 18; return <path key={b + t.id} d={`M${x1} ${y1} h6 V${(y1 + y2) / 2} H${x2 - 8} V${y2} h6`} fill="none" stroke="var(--text-muted)" strokeWidth="1.5" />; }))}</svg></div></div></div></div>;
}

const Bars = ({ title, rows }: { title: string; rows: [string, number][] }) => { const max = Math.max(1, ...rows.map((r) => r[1])); return <section className="stack"><h2>{title}</h2>{rows.length ? <div className="bars">{rows.map(([l, n]) => [<span key={l} className="trunc" style={{ maxWidth: 160 }} title={l}>{l}</span>, <div key={l + "b"}><div className="bar" hidden={!n} style={{ width: `${(100 * n) / max}%` }} aria-hidden /></div>, <span key={l + "n"} className="num">{n}</span>])}</div> : <p className="muted">No open tasks.</p>}</section>; };
function Dashboard({ p }: P) {
  const name = useName(), open = p.tasks.filter((t: Any) => !t.completed_at), count = (f: (t: Any) => string) => { const m = new Map<string, number>(); for (const t of open) m.set(f(t), (m.get(f(t)) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
  if (!p.tasks.length) return <Empty>Add tasks and this page counts them.</Empty>;
  return <div className="page"><div className="stats">{[["Open", open.length], ["Finished", p.tasks.length - open.length], ["Overdue", open.filter((t: Any) => t.due_on && t.due_on < today()).length], ["Waiting", open.filter((t: Any) => t.blocked).length]].map(([l, n]) => <div key={l}><b className="num">{n}</b><span className="muted">{l}</span></div>)}</div>
    <Bars title="Open tasks by person" rows={count((t) => name(t.assignee_id) || "No one")} /><Bars title="Open tasks by section" rows={p.sections.map((s: Any) => [s.name, open.filter((t: Any) => t.section_id === s.id).length])} /><Bars title="Open tasks by priority" rows={["high", "medium", "low", "none"].map((x) => [x === "none" ? "Not set" : cap(x), open.filter((t: Any) => t.priority === x).length])} /></div>;
}

function Overview({ p }: P) {
  const name = useName(), [confirm, ask] = useConfirm(), router = useRouter(), save = (x: Any) => act("project.update", { id: p.id, ...x });
  return <div className="page"><section className="stack"><h2>About this project</h2><Editable multiline className="input" rows={5} maxLength={20000} aria-label="Project brief" placeholder="Why this project exists, and what finished means" value={p.brief} onSave={(brief: string) => save({ brief })} /></section>
    <section className="block"><h2>Status updates</h2><Form onSubmit={async (d, f) => { await api("status.create", { project: p.id, status: d.status, body: d.body }); f.reset(); await refresh(); }}><select className="input auto" name="status" aria-label="Status" style={{ justifySelf: "start" }}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select><textarea className="input" name="body" aria-label="What changed" placeholder="What changed, and what happens next" maxLength={5000} /><button className="btn primary" style={{ justifySelf: "start" }}>Post update</button></Form>
      {p.updates.map((u: Any) => <div key={u.id} className="event"><Avatar name={name(u.user_id) || "Former member"} /><div><span className={`pill ${STATUS[u.status][1]}`}>{STATUS[u.status][0]}</span> <span className="small muted">{name(u.user_id) || "Former member"}, {niceTime(u.created_at)}</span><p>{u.body}</p></div></div>)}</section>
    <section className="block"><h2>Details</h2><Field label="Name"><Editable className="input" maxLength={120} value={p.name} onSave={(n: string) => save({ name: n })} /></Field><div className="row wrap"><Field label="Colour"><select className="input" value={p.color} onChange={(e) => save({ color: e.target.value })}>{PROJECT_COLORS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select></Field><Field label="Due date"><input type="date" className="input" value={p.due_on ?? ""} onChange={(e) => save({ due_on: e.target.value || null })} /></Field></div><p className="muted">Owner: {name(p.owner_id) || "no one"}</p></section>
    {p.can_manage && <section className="block"><h2>Access</h2><label className="row"><input type="checkbox" checked={p.private} onChange={(e) => save({ private: e.target.checked })} /> Private. Only the people below see this project.</label>
      {p.private && <ul className="list">{p.members.map((u: string) => <li key={u} className="trow"><Avatar name={name(u)} /><span className="grow">{name(u)}</span>{u !== p.owner_id && <button className="btn ghost" onClick={() => act("project.member", { id: p.id, user: u, on: false })}>Remove</button>}</li>)}</ul>}
      {p.private && <AddPerson p={p} />}
      <div className="row wrap"><button className="btn" onClick={() => save({ archived: !p.archived_at })}>{p.archived_at ? "Restore project" : "Archive project"}</button><button className="btn danger" onClick={() => ask({ title: `Delete ${p.name}?`, body: "Every task and comment in it goes too. You cannot undo this.", label: "Delete project", go: async () => { router.push("/projects"); await act("project.delete", { id: p.id }); } })}>Delete project</button></div></section>}{confirm}</div>;
}
function AddPerson({ p }: { p: Any }) {
  const { data: me } = useMe(), rest = (me?.members ?? []).filter((m: Any) => !p.members.includes(m.id)).map((m: Any) => m.id);
  return rest.length ? <PersonSelect label="Add a person" empty="Add a person" only={rest} value={null} onChange={(u) => u && act("project.member", { id: p.id, user: u, on: true })} /> : null;
}

function Setup({ p }: P) {
  const { data: me } = useMe(), name = useName(), sec = (id: string) => p.sections.find((s: Any) => s.id === id)?.name ?? "a removed section", [trig, setTrig] = useState("moved_to"), [action, setAction] = useState("complete"), [type, setType] = useState("text"), [sheet, setSheet] = useState("");
  const say = (r: Any) => `When a task is ${r.trigger === "moved_to" ? `moved to ${sec(r.trigger_section)}` : r.trigger}, ${{ complete: "complete it", assign: `assign it to ${name(r.action_value)}`, move_to: `move it to ${sec(r.action_value)}`, set_priority: `set priority to ${r.action_value}` }[r.action as string]}`;
  const sections = p.sections.map((s: Any) => <option key={s.id} value={s.id}>{s.name}</option>);
  return <div className="page"><section className="stack"><h2>Rules</h2>{!p.rules.length && <p className="muted">No rules yet. A rule makes a change for you when something happens.</p>}<ul className="list" hidden={!p.rules.length}>{p.rules.map((r: Any) => <li key={r.id} className="trow"><span className="grow">{say(r)}</span><button className="btn ghost icon" aria-label={`Delete rule: ${say(r)}`} onClick={() => act("rule.delete", { id: r.id })}><Trash2 size={15} /></button></li>)}</ul>
    <Form className="row wrap" onSubmit={async (d) => { await api("rule.create", { project: p.id, trigger: trig, trigger_section: trig === "moved_to" ? d.from : null, action, action_value: d.value || null }); await refresh(); }}>
      <select className="input auto" aria-label="When a task is" value={trig} onChange={(e) => setTrig(e.target.value)}><option value="moved_to">When moved to</option><option value="created">When created</option><option value="completed">When completed</option></select>{trig === "moved_to" && <select className="input auto" name="from" aria-label="Trigger section">{sections}</select>}
      <select className="input auto" aria-label="Then" value={action} onChange={(e) => setAction(e.target.value)}><option value="complete">Complete it</option><option value="assign">Assign it to</option><option value="move_to">Move it to</option><option value="set_priority">Set priority to</option></select>
      {action === "assign" && <select className="input auto" name="value" aria-label="Person" key="a">{me?.members.map((m: Any) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}{action === "move_to" && <select className="input auto" name="value" aria-label="Target section" key="m">{sections}</select>}{action === "set_priority" && <select className="input auto" name="value" aria-label="Priority value" key="p">{Object.keys(PRIORITY).map((x) => <option key={x} value={x}>{cap(x)}</option>)}</select>}
      <button className="btn">Add rule</button></Form></section>
    <section className="block"><h2>Custom fields</h2><ul className="list" hidden={!p.fields.length}>{p.fields.map((f: Any) => <li key={f.id} className="trow"><b className="trunc">{f.name}</b><span className="grow muted trunc">{f.type === "select" ? f.options.join(", ") : cap(f.type)}</span><button className="btn ghost icon" aria-label={`Delete field ${f.name}`} onClick={() => act("field.delete", { id: f.id })}><Trash2 size={15} /></button></li>)}</ul>
      <Form className="row wrap" onSubmit={async (d, f) => { await api("field.create", { project: p.id, name: d.name, type, options: (d.options ?? "").split(",").map((x) => x.trim()).filter(Boolean) }); f.reset(); await refresh(); }}><input className="input auto" name="name" required maxLength={60} aria-label="Field name" placeholder="Field name" /><select className="input auto" aria-label="Field type" value={type} onChange={(e) => setType(e.target.value)}><option value="text">Text</option><option value="number">Number</option><option value="select">Choices</option></select>{type === "select" && <input className="input auto" name="options" required aria-label="Choices" placeholder="Red, Amber, Green" />}<button className="btn">Add field</button></Form></section>
    <section className="block"><h2>Export</h2><div className="row wrap"><a className="btn" href={`/api/export/${p.id}`} download>Download CSV</a>{me?.google.available && <button className="btn" onClick={async () => { const r = await act("project.sheet", { id: p.id }); if (r) setSheet(r.url); }}>Export to Google Sheets</button>}</div>{sheet && <p className="ok" role="status">Your sheet is ready. <a href={sheet} target="_blank" rel="noopener noreferrer">Open it</a></p>}</section>
    {p.can_manage && <section className="block"><h2>Google Chat alerts</h2><p className="muted">Posts to a Chat space when someone adds or finishes a task, or posts a status update. {p.chat_on && <b>Alerts are on.</b>}</p><Form className="row wrap" onSubmit={async (d, f) => { await api("project.update", { id: p.id, chat_webhook: d.url }); f.reset(); await refresh(); }}><input className="input grow" name="url" type="url" required aria-label="Google Chat webhook link" placeholder="Paste the webhook link from the space" style={{ minWidth: 200 }} /><button className="btn">Save</button></Form>{p.chat_on && <button className="btn" style={{ justifySelf: "start" }} onClick={() => act("project.update", { id: p.id, chat_webhook: "" })}>Turn alerts off</button>}</section>}</div>;
}
