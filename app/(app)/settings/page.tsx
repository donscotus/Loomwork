"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Editable, Field, Form, Skeleton, useConfirm } from "@/components/ui";
import { act, api, niceTime, refresh, toast, useApi, useMe, type Any } from "@/lib/client";
function Inner() {
  const { data: me } = useMe(), { data: tokens } = useApi<Any[]>("token.list"), sp = useSearchParams(), [fresh, setFresh] = useState(""), [confirm, ask] = useConfirm();
  if (!me) return <Skeleton />;
  const g = me.google;
  return <><h1>Settings</h1>
    {sp.get("google") === "connected" && <p className="ok" role="status">Google is connected.</p>}{sp.get("google") === "failed" && <p className="err" role="alert">Google did not connect. Try again and allow the access it lists.</p>}
    <section className="stack"><h2>Profile</h2><Field label="Full name"><Editable className="input" maxLength={80} value={me.user.name} onSave={(name: string) => act("me.update", { name })} /></Field><p className="muted">{me.user.email}</p>
      {me.mail && <label className="row"><input type="checkbox" checked={me.user.email_on} onChange={(e) => act("me.update", { email_on: e.target.checked })} /> Email me when someone assigns me work or comments</label>}</section>
    <section className="block"><h2>Google Workspace</h2>
      {!g.available ? <p className="muted">This server has no Google keys yet. The setup guide is in docs/GOOGLE_SETUP.md.</p> : !g.connected ? <><p>Connect Google to put your due dates in Google Calendar, attach Drive files and export projects to Sheets.</p><a className="btn primary" style={{ justifySelf: "start" }} href="/api/google/start?mode=connect">Connect Google</a></> : <>
        <p>Connected as {g.email}</p>{g.error && <p className="err" role="alert">{g.error}</p>}
        <label className="row"><input type="checkbox" checked={g.calendar_on} disabled={!g.calendar_ok} onChange={(e) => act("google.calendar", { on: e.target.checked })} /> Show my tasks in Google Calendar</label>
        <p className="small muted">Tasks go into their own calendar. Changes you make in Google Calendar do not come back here.</p>
        {(!g.calendar_ok || !g.drive_ok) && <p>You did not allow {[!g.calendar_ok && "Calendar", !g.drive_ok && "Drive"].filter(Boolean).join(" or ")} access. <a href="/api/google/start?mode=connect">Connect again</a> to add it.</p>}
        <button className="btn" style={{ justifySelf: "start" }} onClick={() => ask({ title: "Disconnect Google?", body: "Sync stops. The calendar and sheets already in your Google account stay there.", label: "Disconnect", go: () => act("google.disconnect") })}>Disconnect Google</button></>}</section>
    <section className="block"><h2>API tokens</h2><p className="muted">The Gmail add-on uses one. A token can do what you can do in {me.workspace.name}.</p>
      <Form className="row wrap" onSubmit={async (d, f) => { setFresh((await api("token.create", { name: d.name })).token); f.reset(); await refresh(); }}><input className="input grow" name="name" required maxLength={60} aria-label="Token name" placeholder="Name, such as Gmail add-on" style={{ minWidth: 180 }} /><button className="btn">Create token</button></Form>
      {fresh && <div className="stack"><p className="ok" role="status">Copy this token now. You will not see it again.</p><p className="code">{fresh}</p></div>}
      <ul className="list" hidden={!tokens?.length}>{tokens?.map((t) => <li key={t.id} className="trow"><span className="grow trunc">{t.name}</span><span className="small muted">{t.last_used_at ? `Used ${niceTime(t.last_used_at)}` : "Not used yet"}</span><button className="btn ghost" onClick={() => act("token.delete", { id: t.id })}>Delete</button></li>)}</ul></section>
    {me.workspace.role !== "member" && <section className="block"><h2>Workspace</h2><Field label="Workspace name"><Editable className="input" maxLength={80} value={me.workspace.name} onSave={(name: string) => act("workspace.rename", { name })} /></Field></section>}
    <section className="block"><h2>Add a workspace</h2><Form className="row wrap" onSubmit={async (d) => { await api("workspace.create", d); location.assign("/home"); }}><input className="input grow" name="name" required maxLength={80} aria-label="New workspace name" placeholder="Workspace name" /><button className="btn">Create</button></Form></section>
    <section className="block"><h2>Account</h2><button className="btn" style={{ justifySelf: "start" }} onClick={async () => { if (await act("me.signOutOthers")) toast("Signed out everywhere else."); }}>Sign out other devices</button>
      <Form className="row wrap" onSubmit={async (d) => { await api("me.delete", { confirm: d.confirm }); location.assign("/signup"); }}><input className="input grow" name="confirm" type="email" required aria-label="Type your email to delete your account" placeholder="Type your email to delete your account" style={{ minWidth: 220 }} /><button className="btn danger">Delete account</button></Form></section>{confirm}</>;
}
export default function Page() { return <div className="scroll"><div className="page" style={{ maxWidth: 640 }}><Suspense><Inner /></Suspense></div></div>; }
