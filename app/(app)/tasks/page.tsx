"use client";
import { useState } from "react";
import { TaskRow } from "@/components/task-list";
import { Empty, Form, Problem, Skeleton } from "@/components/ui";
import { act, addDays, api, today, useApi, useMe, type Any } from "@/lib/client";

export default function Page() {
  const { data, error } = useApi<Any[]>("mytasks"), { data: me } = useMe(), [done, setDone] = useState(false);
  const now = today(), week = addDays(now, 7), open = data?.filter((t) => !t.completed_at) ?? [];
  const groups: [string, Any[]][] = done ? [["Finished in the last 14 days", data?.filter((t) => t.completed_at) ?? []]] : [
    ["Overdue", open.filter((t) => t.due_on && t.due_on < now)], ["Today", open.filter((t) => t.due_on === now)],
    ["Next 7 days", open.filter((t) => t.due_on > now && t.due_on <= week)], ["Later", open.filter((t) => t.due_on > week)], ["No date", open.filter((t) => !t.due_on)]];
  return <div className="scroll"><div className="page">
    <div className="row wrap"><h1 className="grow">My tasks</h1><button className="btn" aria-pressed={done} onClick={() => setDone(!done)}>{done ? "Show open" : "Show finished"}</button></div>
    <Form className="row wrap" onSubmit={async (d, f) => { await api("task.create", { title: d.title, assignee: me.user.id, due_on: d.due || null }); f.reset(); await act("me"); }}>
      <input className="input grow" name="title" aria-label="New task" placeholder="Add a task for yourself" required maxLength={300} style={{ minWidth: 180 }} /><input className="input auto" type="date" name="due" aria-label="Due date" /><button className="btn primary">Add task</button></Form>
    {error && !data ? <Problem error={error} /> : !data ? <Skeleton /> : groups.every(([, g]) => !g.length) ? <Empty>{done ? "Nothing finished in the last 14 days." : "No open tasks. Add one above."}</Empty>
      : groups.filter(([, g]) => g.length).map(([l, g]) => <section key={l}><h2 style={{ paddingBottom: 8 }}>{l} <span className="muted num">{g.length}</span></h2><ul className="list">{g.map((t) => <TaskRow key={t.id} t={t} showProject />)}</ul></section>)}
  </div></div>;
}
