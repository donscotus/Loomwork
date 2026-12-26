"use client";
import Link from "next/link";
import { useState } from "react";
import { NewProject } from "@/components/shell";
import { Empty, Problem, Skeleton, Swatch, useName } from "@/components/ui";
import { STATUS, niceDay, useApi, type Any } from "@/lib/client";
export default function Page() {
  const { data, error } = useApi<Any[]>("project.list"), name = useName(), [adding, setAdding] = useState(false), [old, setOld] = useState(false);
  const rows = data?.filter((p) => p.archived === old) ?? [];
  return <div className="scroll"><div className="page">
    <div className="row wrap"><h1 className="grow">Projects</h1><button className="btn" aria-pressed={old} onClick={() => setOld(!old)}>{old ? "Show active" : "Show archived"}</button><button className="btn primary" onClick={() => setAdding(true)}>New project</button></div>
    {error && !data ? <Problem error={error} /> : !data ? <Skeleton /> : !rows.length ? <Empty>{old ? "No archived projects." : "No projects yet."}</Empty> : <ul className="list">{rows.map((p) => <li key={p.id} className="trow" style={{ minHeight: 52 }}><Swatch color={p.color} />
      <Link className="grow trunc" style={{ color: "inherit", fontWeight: 600 }} href={`/p/${p.id}`}>{p.name}</Link>{p.private && <span className="pill">Private</span>}{p.overdue > 0 && <span className="pill bad">{p.overdue} overdue</span>}
      {p.status && <span className={`pill ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>}<span className="cell muted hide-s">{name(p.owner_id)}</span><span className="cell s muted hide-s">{p.due_on && niceDay(p.due_on)}</span>
      <span className="hide-s" style={{ width: 90 }}><span className="small muted num">{p.done} of {p.total}</span><span className="meter" style={{ display: "block" }}><i style={{ width: `${p.total ? (100 * p.done) / p.total : 0}%` }} /></span></span></li>)}</ul>}
    {adding && <NewProject onClose={() => setAdding(false)} />}
  </div></div>;
}
