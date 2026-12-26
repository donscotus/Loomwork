"use client";
import { useParams } from "next/navigation";
import { Field, Form } from "@/components/ui";
import { api } from "@/lib/client";
export default function Page() {
  const { token } = useParams<{ token: string }>();
  return <><h1>Set a new password</h1><Form onSubmit={async (d) => { await api("auth.reset", { token, password: d.password }); location.assign("/login?reset=1"); }}>
    <Field label="New password" hint="At least 10 characters. This signs you out on every device."><input className="input" name="password" type="password" required minLength={10} autoComplete="new-password" /></Field><button className="btn primary">Save password</button></Form></>;
}
