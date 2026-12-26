"use client";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Dialog, Editable, Empty, Field, Form, Problem, Skeleton, useConfirm, useName } from "@/components/ui";
import { act, api, niceDay, refresh, toast, useApi, useMe, type Any } from "@/lib/client";
export default function Page() {
  const { data, error } = useApi<Any[]>("goal.list"), { data: projects } = useApi<Any[]>("project.list"), { data: me } = useMe(), name = useName();
  const [adding, setAdding] = useState(false), [link, setLink] = useState(""), [confirm, ask] = useConfirm();
  return <div className="scroll"><div className="page">
    <div className="row"><h1 className="grow">Goals</h1><button className="btn primary" onClick={() => { setLink(""); setAdding(true); }}>New goal</button></div>
    {error && !data ? <Problem error={error} /> : !data ? <Skeleton /> : !data.length ? <Empty>No goals yet. Set a target, or link a goal to a project and let finished tasks move it.</Empty> : <ul className="list">{data.map((g) => { const pct = Math.min(100, (100 * g.current) / g.target); return <li key={g.id} className="trow wrap" style={{ padding: "12px 8px" }}>
      <div className="grow stack" style={{ gap: 6, minWidth: 200 }}><b style={{ overflowWrap: "anywhere" }}>{g.name}</b><span className="small muted">{[name(g.owner_id), g.due_on && `due ${niceDay(g.due_on)}`].filter(Boolean).join(" · ")}{g.project && <> · follows <Link href={`/p/${g.project_id}`}>{g.project}</Link></>}</span>
        <div className="meter" role="progressbar" aria-label={`Progress on ${g.name}`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div></div>
      <span className="row num">{g.project_id ? Math.round(g.current) : <Editable className="input" style={{ width: 84 }} inputMode="decimal" aria-label={`Current value of ${g.name}`} value={String(g.current)} onSave={(v: string) => (v.trim() && Number.isFinite(+v) ? act("goal.save", { id: g.id, current: +v }) : toast("Enter a number."))} />} of {g.target} {g.unit}</span>
      {(g.owner_id === me?.user.id || me?.workspace.role !== "member") && <button className="btn ghost icon" aria-label={`Delete ${g.name}`} onClick={() => ask({ title: "Delete this goal?", body: g.name, label: "Delete goal", go: () => act("goal.delete", { id: g.id }) })}><Trash2 size={16} /></button>}</li>; })}</ul>}
    {adding && <Dialog title="New goal" onClose={() => setAdding(false)}><Form onSubmit={async (d) => { await api("goal.save", { name: d.name, project: link || null, due_on: d.due || null, ...(link ? {} : { target: +d.target, unit: d.unit }) }); await refresh(); setAdding(false); }}>
      <Field label="Goal"><input className="input" name="name" required maxLength={200} autoFocus /></Field>
      <Field label="Track with"><select className="input" value={link} onChange={(e) => setLink(e.target.value)}><option value="">A number I update</option>{projects?.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>Tasks finished in {p.name}</option>)}</select></Field>
      {!link && <div className="row"><Field label="Target"><input className="input" name="target" type="number" min="0.01" step="any" defaultValue={100} required /></Field><Field label="Unit"><input className="input" name="unit" defaultValue="%" maxLength={12} /></Field></div>}
      <Field label="Due date"><input className="input" type="date" name="due" /></Field><button className="btn primary">Create goal</button></Form></Dialog>}{confirm}
  </div></div>;
}
