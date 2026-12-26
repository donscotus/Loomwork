"use client";
import { useTaskLink } from "@/components/shell";
import { Empty, Problem, Skeleton } from "@/components/ui";
import { act, niceTime, useApi, type Any } from "@/lib/client";
export default function Page() {
  const { data, error } = useApi<Any[]>("inbox"), { set } = useTaskLink();
  return <div className="scroll"><div className="page">
    <div className="row"><h1 className="grow">Inbox</h1>{data?.some((n) => !n.read_at) && <button className="btn" onClick={() => act("inbox.read")}>Mark all read</button>}</div>
    {error && !data ? <Problem error={error} /> : !data ? <Skeleton /> : !data.length ? <Empty>No updates yet. You get one when someone assigns you a task, comments or finishes work you follow.</Empty>
      : <ul className="list">{data.map((n) => <li key={n.id} className="trow">
        <span className="swatch" style={{ borderRadius: 9, width: 8, height: 8, visibility: n.read_at ? "hidden" : "visible" }} role={n.read_at ? undefined : "img"} aria-label="Unread" />
        <button className="tname" style={{ fontWeight: n.read_at ? 400 : 600 }} onClick={() => { if (!n.read_at) act("inbox.read", { id: n.id }); if (n.task_id) set(n.task_id); }}>{n.actor ?? "Someone"} {n.body}: {n.title}</button>
        <span className="small muted hide-s">{niceTime(n.created_at)}</span><button className="btn ghost" onClick={() => act("inbox.read", { id: n.id, read: !n.read_at })}>{n.read_at ? "Unread" : "Read"}</button></li>)}</ul>}
  </div></div>;
}
