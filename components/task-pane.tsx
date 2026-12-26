"use client";
import { Link2, Paperclip, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { act, api, cap, niceTime, toast, useApi, useMe, type Any } from "@/lib/client";
import { pickDriveFiles } from "@/lib/picker";
import { Avatar, Done, Due, Editable, Form, PersonSelect, Problem, Skeleton, useConfirm, useName } from "./ui";

export function TaskPane({ id, onClose, onOpen }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const { data: t, error } = useApi("task.get", { id }), { data: me } = useMe(), { data: projects } = useApi<Any[]>("project.list");
  const name = useName(), [confirm, ask] = useConfirm(), [link, setLink] = useState(false), [picking, setPicking] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]") && !(e.target as HTMLElement).closest("input,textarea,select")) onClose(); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [onClose]);
  const save = (x: Any) => act("task.update", { id, ...x });
  const following = t?.followers.includes(me?.user.id);
  async function drive() {
    setPicking(true);
    try { for (const f of await pickDriveFiles(await api("google.picker"))) await act("task.attach", { id, source: "drive", ...f }); }
    catch (e) { toast((e as Error).message); }
    setPicking(false);
  }
  return (
    <section className="pane" aria-label="Task detail">
      <header>
        {t && <button className="btn" onClick={() => save({ done: !t.completed_at })}>{t.completed_at ? "Reopen" : "Mark complete"}</button>}
        <span className="grow" />
        <button className="btn ghost icon" aria-label="Copy link" onClick={() => navigator.clipboard.writeText(`${location.origin}/tasks?task=${id}`).then(() => toast("Link copied"), () => toast("Your browser blocked copying."))}><Link2 size={17} /></button>
        {t && <button className="btn ghost icon" aria-label="Delete task" onClick={() => ask({ title: "Delete this task?", body: "Its subtasks and comments go too. You cannot undo this.", label: "Delete task", go: async () => { if (await act("task.delete", { id })) onClose(); } })}><Trash2 size={17} /></button>}
        <button className="btn ghost icon" aria-label="Close task" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="scroll">
        {error && !t ? <Problem error={error} /> : !t ? <Skeleton /> : <>
          <div className="stack">
            {t.parent && <button className="btn ghost" style={{ justifySelf: "start" }} onClick={() => onOpen(t.parent.id)}>Part of: <span className="trunc">{t.parent.title}</span></button>}
            <Editable wrap="soft" rows={1} className="title-in" aria-label="Task name" maxLength={300} value={t.title} onSave={(title: string) => save({ title })} />
            {t.blockers.some((b: Any) => !b.completed_at) && <p className="pill bad" style={{ justifySelf: "start" }}>Waiting on another task</p>}
            {t.kind === "approval" && <div className="row wrap" role="group" aria-label="Decision">
              {[["approved", "Approve"], ["changes", "Ask for changes"], ["rejected", "Reject"]].map(([v, l]) => <button key={v} className={`btn ${t.approval === v ? "primary" : ""}`} aria-pressed={t.approval === v} onClick={() => save({ approval: v })}>{l}</button>)}
            </div>}
          </div>
          <div className="props">
            <label htmlFor="tp-who">Assignee</label><PersonSelect id="tp-who" className="input plain" label="Assignee" value={t.assignee_id} onChange={(assignee) => save({ assignee })} />
            <label htmlFor="tp-start">Start date</label><input id="tp-start" type="date" className="input plain" value={t.start_on ?? ""} max={t.due_on ?? undefined} onChange={(e) => save({ start_on: e.target.value || null })} />
            <label htmlFor="tp-due">Due date</label><input id="tp-due" type="date" className="input plain" value={t.due_on ?? ""} min={t.start_on ?? undefined} onChange={(e) => save({ due_on: e.target.value || null })} />
            <label htmlFor="tp-pri">Priority</label><select id="tp-pri" className="input plain" value={t.priority} onChange={(e) => save({ priority: e.target.value })}>{["none", "low", "medium", "high"].map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select>
            {!t.parent && <><label htmlFor="tp-proj">Project</label>
              <select id="tp-proj" className="input plain" value={t.project_id ?? ""} onChange={(e) => act("task.setProject", { id, project: e.target.value || null })}><option value="">No project</option>{projects?.filter((p) => !p.archived || p.id === t.project_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></>}
            {t.sections.length > 0 && <><label htmlFor="tp-sec">Section</label><select id="tp-sec" className="input plain" value={t.section_id ?? ""} onChange={(e) => act("task.move", { id, section: e.target.value })}>{t.sections.map((s: Any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></>}
            <label htmlFor="tp-kind">Type</label><select id="tp-kind" className="input plain" value={t.kind} onChange={(e) => save({ kind: e.target.value })}>{["task", "milestone", "approval"].map((k) => <option key={k} value={k}>{cap(k)}</option>)}</select>
            <label htmlFor="tp-rep">Repeats</label><select id="tp-rep" className="input plain" value={t.repeat} onChange={(e) => save({ repeat: e.target.value })}>{[["none", "Never"], ["daily", "Every day"], ["weekly", "Every week"], ["monthly", "Every month"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {t.fields.map((f: Any) => <FieldRow key={f.id} f={f} task={id} />)}
          </div>
          <div className="stack"><h2>Description</h2><Editable multiline className="input" aria-label="Description" rows={4} maxLength={50000} placeholder="What does done look like?" value={t.notes} onSave={(notes: string) => save({ notes })} /></div>
          {!t.parent && <div className="stack"><h2>Subtasks</h2>
            <ul className="list" hidden={!t.subtasks.length}>{t.subtasks.map((s: Any) => <li key={s.id} className="trow"><Done t={s} /><button className={`tname ${s.completed_at ? "done" : ""}`} onClick={() => onOpen(s.id)}>{s.title}</button><Due t={s} />{s.assignee_id && <Avatar name={name(s.assignee_id)} />}</li>)}</ul>
            <Form className="row" onSubmit={async (d, f) => { await api("task.create", { title: d.title, parent: id }); f.reset(); await act("me"); }}><input className="input" name="title" aria-label="New subtask" placeholder="Add a subtask" required maxLength={300} /><button className="btn">Add</button></Form>
          </div>}
          {t.project && !t.parent && <div className="stack"><h2>Blocked by</h2>
            {t.blockers.map((b: Any) => <div key={b.id} className="row"><button className={`tname ${b.completed_at ? "done" : ""}`} onClick={() => onOpen(b.id)}>{b.title}</button><button className="btn ghost icon" aria-label={`Remove blocker ${b.title}`} onClick={() => act("task.block", { id, by: b.id, on: false })}><X size={15} /></button></div>)}
            <select className="input" aria-label="Add a blocker" value="" onChange={(e) => act("task.block", { id, by: e.target.value, on: true })}><option value="">Add a task this waits for</option>{t.siblings.filter((s: Any) => !t.blockers.some((b: Any) => b.id === s.id)).map((s: Any) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
            {t.blocking.length > 0 && <p className="small muted">Holding up: {t.blocking.map((b: Any) => b.title).join(", ")}</p>}
          </div>}
          <div className="stack"><h2>Files</h2>
            {t.attachments.map((a: Any) => <div key={a.id} className="row"><Paperclip size={15} aria-hidden /><a className="grow trunc" href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a><button className="btn ghost icon" aria-label={`Remove ${a.name}`} onClick={() => act("task.detach", { id, attachment: a.id })}><X size={15} /></button></div>)}
            <div className="row wrap">
              {me?.google.drive_ok && me.google.picker ? <button className="btn" onClick={drive} disabled={picking}>Add from Google Drive</button> : me?.google.available && !me.google.drive_ok && <Link className="btn" href="/settings">Connect Google Drive</Link>}
              <button className="btn" onClick={() => setLink(!link)} aria-expanded={link}>Add a link</button>
            </div>
            {link && <Form onSubmit={async (d) => { await api("task.attach", { id, source: "link", name: d.name, url: d.url }); setLink(false); await act("me"); }}><input className="input" name="url" type="url" required aria-label="Link address" placeholder="https://" /><input className="input" name="name" required maxLength={300} aria-label="Link name" placeholder="Name" /><button className="btn">Save link</button></Form>}
          </div>
          <div className="stack"><h2>Activity</h2>
            {t.events.map((e: Any) => e.kind === "comment"
              ? <div key={e.id} className="event"><Avatar name={e.user ?? "Former member"} /><div className="grow"><b>{e.user ?? "Former member"}</b> <span className="small muted">{niceTime(e.created_at)}</span><p>{e.body}</p></div></div>
              : <p key={e.id} className="small muted">{e.user ? `${e.user} ` : ""}{e.body} · {niceTime(e.created_at)}</p>)}
            <Form onSubmit={async (d, f) => { await api("task.comment", { id, body: d.body }); f.reset(); await act("me"); }}><textarea className="input" name="body" required maxLength={10000} rows={3} aria-label="Comment" placeholder="Write a comment. Type @ and a full name to alert someone." /><button className="btn primary" style={{ justifySelf: "start" }}>Comment</button></Form>
          </div>
          <div className="row wrap"><span className="small muted">Followers: {t.followers.map(name).join(", ") || "no one"}</span>{me && <button className="btn" onClick={() => act("task.follow", { id, user: me.user.id, on: !following })}>{following ? "Stop following" : "Follow"}</button>}</div>
        </>}
      </div>
      {confirm}
    </section>
  );
}

function FieldRow({ f, task }: { f: Any; task: string }) {
  const save = (value: string) => act("task.field", { id: task, field: f.id, value });
  return <><label htmlFor={f.id} className="trunc">{f.name}</label>{f.type === "select"
    ? <select id={f.id} className="input plain" value={f.value ?? ""} onChange={(e) => save(e.target.value)}><option value="">Not set</option>{f.options.map((o: string) => <option key={o}>{o}</option>)}</select>
    : <Editable id={f.id} className="input plain" inputMode={f.type === "number" ? "decimal" : undefined} value={f.value ?? ""} onSave={save} />}</>;
}
