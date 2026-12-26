"use client";
import { useState } from "react";
import { Avatar, Skeleton, useConfirm } from "@/components/ui";
import { act, cap, niceTime, toast, useApi, useMe, type Any } from "@/lib/client";
export default function Page() {
  const { data: me } = useMe(), admin = me && me.workspace.role !== "member", { data: invites } = useApi<Any[]>(admin ? "invite.list" : null);
  const [role, setRole] = useState("member"), [url, setUrl] = useState(""), [confirm, ask] = useConfirm();
  if (!me) return <div className="scroll"><Skeleton /></div>;
  return <div className="scroll"><div className="page"><h1>People in {me.workspace.name}</h1>
    {admin && <section className="stack"><h2>Invite someone</h2><p className="muted">Anyone with the link joins this workspace. It works for 7 days.</p>
      <div className="row wrap"><select className="input auto" aria-label="Role for the invite" value={role} onChange={(e) => setRole(e.target.value)}><option value="member">Member</option><option value="admin">Admin</option></select><button className="btn primary" onClick={async () => { const r = await act("invite.create", { role }); if (r) setUrl(r.url); }}>Create invite link</button></div>
      {url && <div className="row"><input className="input" readOnly aria-label="Invite link" value={url} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => navigator.clipboard.writeText(url).then(() => toast("Link copied"), () => toast("Select the link and copy it."))}>Copy</button></div>}
      {!!invites?.length && <ul className="list">{invites.map((i) => <li key={i.id} className="trow"><span className="grow">{cap(i.role)} link by {i.by}, works until {niceTime(i.expires_at)}</span><button className="btn ghost" onClick={() => act("invite.revoke", { id: i.id })}>Cancel link</button></li>)}</ul>}</section>}
    <ul className="list">{me.members.map((m: Any) => { const self = m.id === me.user.id, can = admin && (m.role !== "owner" || me.workspace.role === "owner"); return <li key={m.id} className="trow" style={{ minHeight: 52 }}><Avatar name={m.name} /><span className="grow trunc"><b>{m.name}</b>{self && " (you)"}<br /><span className="small muted">{m.email}</span></span>
      {can ? <select className="input auto" aria-label={`Role of ${m.name}`} value={m.role} onChange={(e) => act("member.role", { user: m.id, role: e.target.value })}>{["owner", "admin", "member"].map((r) => <option key={r} value={r} disabled={r === "owner" && me.workspace.role !== "owner"}>{cap(r)}</option>)}</select> : <span className="pill">{cap(m.role)}</span>}
      {(can || self) && <button className="btn ghost" onClick={() => ask({ title: self ? "Leave this workspace?" : `Remove ${m.name}?`, body: "Their open tasks lose their assignee. Finished work and comments stay.", label: self ? "Leave" : "Remove", go: async () => { if (await act("member.remove", { user: m.id }) && self) location.assign("/home"); } })}>{self ? "Leave" : "Remove"}</button>}</li>; })}</ul>{confirm}
  </div></div>;
}
