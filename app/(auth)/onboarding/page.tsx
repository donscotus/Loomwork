"use client";
import { Field, Form } from "@/components/ui";
import { api } from "@/lib/client";
export default function Page() {
  return <><h1>Name your workspace</h1><p className="muted">Use your team or company name. If a teammate invited you, open their link instead.</p>
    <Form onSubmit={async (d) => { await api("workspace.create", d); location.assign("/home"); }}><Field label="Workspace name"><input className="input" name="name" required maxLength={80} autoFocus /></Field><button className="btn primary">Create workspace</button></Form></>;
}
