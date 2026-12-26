"use client";
import Link from "next/link";
import { useState } from "react";
import { NewProject } from "@/components/shell";
import { TaskRow } from "@/components/task-list";
import { Empty, Skeleton, Swatch } from "@/components/ui";
import { STATUS, today, useApi, useMe, type Any } from "@/lib/client";

export default function Page() {
  const { data: me } = useMe(), { data: tasks } = useApi<Any[]>("mytasks"), { data: projects } = useApi<Any[]>("project.list"), [adding, setAdding] = useState(false);
  const due = tasks?.filter((t) => !t.completed_at && t.due_on && t.due_on <= today()) ?? [], live = projects?.filter((p) => !p.archived) ?? [];
  return <div className="scroll"><div className="page">
    <h1>{me ? `Hello, ${me.user.name.split(" ")[0]}` : "Home"}</h1>
    <section><h2 style={{ paddingBottom: 8 }}>Due today or earlier</h2>{!tasks ? <Skeleton /> : due.length ? <ul className="list">{due.map((t) => <TaskRow key={t.id} t={t} showProject />)}</ul> : <p className="muted">Nothing is due. See <Link href="/tasks">all your tasks</Link>.</p>}</section>
    <section><h2 style={{ paddingBottom: 8 }}>Projects</h2>{!projects ? <Skeleton /> : live.length ? <ul className="list">{live.map((p) => <li key={p.id} className="trow"><Swatch color={p.color} /><Link className="grow trunc" style={{ color: "inherit" }} href={`/p/${p.id}`}>{p.name}</Link>{p.status && <span className={`pill ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>}<span className="muted num">{p.done}/{p.total} done</span></li>)}</ul>
      : <Empty><p>Start with one project. Add its tasks, owners and dates.</p><button className="btn primary" onClick={() => setAdding(true)}>Create a project</button></Empty>}</section>
    {adding && <NewProject onClose={() => setAdding(false)} />}
  </div></div>;
}
