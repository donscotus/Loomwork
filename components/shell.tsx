"use client";
import { Bell, CheckSquare, FolderKanban, Home, LogOut, Menu, Plus, Search, Settings, Target, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { APP_NAME, PROJECT_COLORS } from "@/lib/config";
import { act, api, cap, refresh, useApi, useMe, type Any } from "@/lib/client";
import { Dialog, Field, Form, Swatch, Toasts } from "./ui";
import { TaskPane } from "./task-pane";

export function useTaskLink() {
  const router = useRouter(), path = usePathname(), sp = useSearchParams();
  return { open: sp.get("task"), set: (id: string | null) => { const p = new URLSearchParams(sp); if (id) p.set("task", id); else p.delete("task"); router.replace(`${path}${p.size ? `?${p}` : ""}`, { scroll: false }); } };
}

export function NewProject({ onClose }: { onClose: () => void }) {
  const router = useRouter(), { data: projects } = useApi<Any[]>("project.list");
  return (
    <Dialog title="New project" onClose={onClose}>
      <Form onSubmit={async (d) => {
        const p = await api("project.create", { name: d.name, color: d.color, private: d.private === "on", ...(d.copy ? { copy_from: d.copy } : {}) });
        await refresh(); onClose(); router.push(`/p/${p.id}`);
      }}>
        <Field label="Name"><input className="input" name="name" required maxLength={120} autoFocus /></Field>
        <Field label="Colour"><select className="input" name="color">{PROJECT_COLORS.map((c) => <option key={c} value={c}>{cap(c)}</option>)}</select></Field>
        <Field label="Start from" hint="A copy takes sections, fields and open tasks. People and dates stay behind."><select className="input" name="copy"><option value="">A blank project</option>{projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <label className="row"><input type="checkbox" name="private" /> Private. Only people you add see this project.</label>
        <button className="btn primary">Create project</button>
      </Form>
    </Dialog>
  );
}

function SearchBox({ onClose }: { onClose: () => void }) {
  const [text, set] = useState(""), [slow, setSlow] = useState("");
  useEffect(() => { const h = setTimeout(() => setSlow(text), 200); return () => clearTimeout(h); }, [text]);
  const { data } = useApi(slow.trim().length > 1 ? "search" : null, { text: slow });
  return (
    <Dialog title="Search" onClose={onClose}>
      <input className="input" type="search" autoFocus aria-label="Search tasks and projects" placeholder="Task or project name" value={text} onChange={(e) => set(e.target.value)} />
      <div className="nav" style={{ maxHeight: "50vh", overflow: "auto" }}>
        {data?.projects.map((p: Any) => <Link key={p.id} href={`/p/${p.id}`} onClick={onClose}><Swatch color={p.color} /><span className="trunc">{p.name}</span></Link>)}
        {data?.tasks.map((t: Any) => <Link key={t.id} href={`/tasks?task=${t.id}`} onClick={onClose}><CheckSquare size={16} /><span className="trunc grow">{t.title}</span><span className="small muted trunc">{t.project}</span></Link>)}
        {data && !data.tasks.length && !data.projects.length && <p className="muted">No task or project matches &ldquo;{slow}&rdquo;.</p>}
      </div>
    </Dialog>
  );
}

const NAV = [["/home", "Home", Home], ["/tasks", "My tasks", CheckSquare], ["/inbox", "Inbox", Bell], ["/projects", "Projects", FolderKanban], ["/goals", "Goals", Target], ["/team", "People", Users], ["/settings", "Settings", Settings]] as const;

function Inner({ children }: { children: ReactNode }) {
  const path = usePathname(), task = useTaskLink();
  const { data: me } = useMe(), { data: projects } = useApi<Any[]>("project.list");
  const [menu, setMenu] = useState(false), [search, setSearch] = useState(false), [adding, setAdding] = useState(false);
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setSearch(true); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  return (
    <div className="shell">
      <button className={`scrim ${menu ? "open" : ""}`} aria-label="Close menu" onClick={() => setMenu(false)} />
      <aside className={`side ${menu ? "open" : ""}`} aria-label="Main menu">
        <Link href="/home" className="brand">{APP_NAME}</Link>
        {me && me.workspaces.length > 1
          ? <select className="input" aria-label="Workspace" value={me.workspace?.id} onChange={async (e) => { await act("workspace.switch", { id: e.target.value }); location.assign("/home"); }}>{me.workspaces.map((w: Any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
          : <span className="muted trunc" style={{ padding: "0 8px" }}>{me?.workspace?.name}</span>}
        <nav className="nav" aria-label="Pages">
          <button onClick={() => setSearch(true)}><Search size={16} /> Search <span className="small muted" style={{ marginLeft: "auto" }}>Ctrl K</span></button>
          {NAV.map(([href, label, Icon]) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}><Icon size={16} /> {label}
              {href === "/inbox" && !!me?.unread && <span className="pill tint" style={{ marginLeft: "auto" }}>{me.unread}<span className="sr"> unread</span></span>}</Link>
          ))}
        </nav>
        <nav className="nav" aria-label="Projects">
          <div className="row"><h2 className="grow small muted" style={{ paddingLeft: 8 }}>Projects</h2><button style={{ width: 34 }} aria-label="New project" onClick={() => setAdding(true)}><Plus size={16} /></button></div>
          {projects?.filter((p) => !p.archived).map((p) => <Link key={p.id} href={`/p/${p.id}`} aria-current={path === `/p/${p.id}` ? "page" : undefined}><Swatch color={p.color} /><span className="trunc">{p.name}</span></Link>)}
        </nav>
        <div className="nav" style={{ marginTop: "auto" }}><button onClick={async () => { await api("auth.logout"); location.assign("/login"); }}><LogOut size={16} /> Sign out</button></div>
      </aside>
      <main className="main">
        <div className="topbar"><button className="btn ghost icon" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={20} /></button><Link href="/home" className="brand grow">{APP_NAME}</Link><button className="btn ghost icon" aria-label="Search" onClick={() => setSearch(true)}><Search size={20} /></button></div>
        {children}
        {task.open && <TaskPane key={task.open} id={task.open} onClose={() => task.set(null)} onOpen={task.set} />}
      </main>
      {search && <SearchBox onClose={() => setSearch(false)} />}
      {adding && <NewProject onClose={() => setAdding(false)} />}
      <Toasts />
    </div>
  );
}
export const Shell = ({ children }: { children: ReactNode }) => <Suspense><Inner>{children}</Inner></Suspense>;
