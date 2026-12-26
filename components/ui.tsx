"use client";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PRIORITY, act, cap, niceDay, onToast, today, useMe, type Any } from "@/lib/client";

export const Avatar = ({ name }: { name: string }) => (
  <span className="avatar" title={name} aria-hidden>{name.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase()}</span>
);
export const Swatch = ({ color }: { color: string }) => <span className="swatch" style={{ "--pc": `var(--c-${color})` } as any} aria-hidden />;
export const Skeleton = () => <div className="stack" aria-busy="true" aria-label="Loading">{[70, 90, 60, 80].map((w) => <div key={w} className="skel" style={{ width: `${w}%` }} />)}</div>;
export const Problem = ({ error }: { error: Error }) => <p className="err" role="alert">{error.message}</p>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;
export const Due = ({ t }: { t: Any }) => (t.due_on ? <span className={!t.completed_at && t.due_on < today() ? "late" : "muted"}>{niceDay(t.due_on)}</span> : null);
export const Priority = ({ p }: { p: string }) => (p === "none" ? null : <span className={`pill ${PRIORITY[p]}`}>{cap(p)}</span>);

export function Done({ t }: { t: Any }) {
  return (
    <button className={`check ${t.kind === "milestone" ? "diamond" : ""}`} aria-pressed={!!t.completed_at} aria-label={`${t.completed_at ? "Reopen" : "Complete"} ${t.title}`}
      onClick={(e) => { e.stopPropagation(); act("task.update", { id: t.id, done: !t.completed_at }); }}><Check size={13} strokeWidth={3} /></button>
  );
}

export function Toasts() {
  const [msg, set] = useState("");
  useEffect(() => {
    let h: any;
    onToast((s) => { set(s); clearTimeout(h); h = setTimeout(() => set(""), 6000); });
    return () => clearTimeout(h);
  }, []);
  return <div role="status" aria-live="polite">{msg && <div className="toast">{msg}</div>}</div>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()} aria-label={title}>
      <div className="stack">
        <div className="row"><h2 className="grow">{title}</h2><button className="btn ghost icon" aria-label="Close" onClick={() => ref.current?.close()}><X size={18} /></button></div>
        {children}
      </div>
    </dialog>
  );
}

export function useConfirm() {
  const [ask, set] = useState<{ title: string; body: string; label: string; go: () => unknown } | null>(null);
  const node = ask && (
    <Dialog title={ask.title} onClose={() => set(null)}>
      <p>{ask.body}</p>
      <div className="row"><button className="btn danger" onClick={() => { ask.go(); set(null); }}>{ask.label}</button><button className="btn" onClick={() => set(null)}>Keep it</button></div>
    </Dialog>
  );
  return [node, set] as const;
}

/** Runs an async submit once at a time and shows its error next to the form. */
export function Form({ onSubmit, children, className = "stack" }: { onSubmit: (d: Record<string, string>, f: HTMLFormElement) => Promise<unknown>; children: ReactNode; className?: string }) {
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = e.currentTarget;
    setBusy(true); setErr("");
    try { await onSubmit(Object.fromEntries(new FormData(f)) as any, f); } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  }
  return <form className={className} onSubmit={submit} aria-busy={busy}>{err && <p className="err" role="alert">{err}</p>}<fieldset disabled={busy} style={{ display: "contents" }}>{children}</fieldset></form>;
}
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <span className="small muted" style={{ fontWeight: 400 }}>{hint}</span>}</label>;

export function PersonSelect({ value, onChange, label, only, empty = "No one", className = "input", id }: { value: string | null; onChange: (v: string | null) => void; label: string; only?: string[]; empty?: string; className?: string; id?: string }) {
  const { data: me } = useMe();
  const people = (me?.members ?? []).filter((m: Any) => !only || only.includes(m.id));
  return (
    <select id={id} className={className} aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{empty}</option>
      {value && !people.some((m: Any) => m.id === value) && <option value={value}>Former member</option>}
      {people.map((m: Any) => <option key={m.id} value={m.id}>{m.name}</option>)}
    </select>
  );
}
export const useName = () => {
  const { data: me } = useMe();
  return (id: string | null) => (id ? me?.members.find((m: Any) => m.id === id)?.name ?? "Former member" : "");
};

/** Saves when focus leaves, and only when the text changed. */
export function Editable({ value, onSave, multiline, ...rest }: { value: string; onSave: (v: string) => unknown; multiline?: boolean } & Record<string, any>) {
  const [v, set] = useState(value), focused = useRef(false);
  useEffect(() => { if (!focused.current) set(value); }, [value]);
  const props = {
    ...rest, value: v, onChange: (e: any) => set(e.target.value), onFocus: () => { focused.current = true; },
    onBlur: () => { focused.current = false; if (v !== value) onSave(v); },
    onKeyDown: (e: any) => { if (e.key === "Enter" && !multiline) { e.preventDefault(); e.target.blur(); } },
  };
  return multiline || rest.wrap ? <textarea {...props} wrap="soft" /> : <input {...props} />;
}
