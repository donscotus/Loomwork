"use client";
import { MessageSquare } from "lucide-react";
import { type Any } from "@/lib/client";
import { Avatar, Done, Due, Priority, Swatch, useName } from "./ui";
import { useTaskLink } from "./shell";

export function TaskRow({ t, fields = [], showProject }: { t: Any; fields?: Any[]; showProject?: boolean }) {
  const { open, set } = useTaskLink(), name = useName();
  return (
    <li className={`trow ${open === t.id ? "sel" : ""}`}>
      <Done t={t} />
      <button className={`tname ${t.completed_at ? "done" : ""}`} onClick={() => set(t.id)}>{t.title}</button>
      {t.blocked && !t.completed_at && <span className="pill bad">Waiting</span>}
      {t.subtasks > 0 && <span className="small muted num hide-s" title="Subtasks done">{t.subtasks_done}/{t.subtasks}</span>}
      {t.comments > 0 && <span className="small muted row hide-s" style={{ gap: 3 }} title="Comments"><MessageSquare size={13} aria-hidden />{t.comments}</span>}
      {showProject && t.project && <span className="cell muted hide-s"><Swatch color={t.color} /> {t.project}</span>}
      {fields.map((f) => <span key={f.id} className="cell s muted hide-s" title={f.name}>{t.values?.[f.id]}</span>)}
      <Priority p={t.priority} />
      <span className="cell s hide-s"><Due t={t} /></span>
      {!showProject && (t.assignee_id ? <Avatar name={name(t.assignee_id)} /> : <span style={{ width: 24 }} className="hide-s" />)}
    </li>
  );
}
