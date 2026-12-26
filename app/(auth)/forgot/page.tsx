"use client";
import Link from "next/link";
import { useState } from "react";
import { Field, Form } from "@/components/ui";
import { api } from "@/lib/client";
export default function Page() {
  const [sent, set] = useState(false);
  return <><h1>Reset your password</h1>{sent ? <p className="ok">If that address has an account, a reset link is on its way.</p>
    : <Form onSubmit={async (d) => { await api("auth.forgot", d); set(true); }}><Field label="Email"><input className="input" name="email" type="email" required autoComplete="email" /></Field><button className="btn primary">Send reset link</button></Form>}
    <Link href="/login">Back to sign in</Link></>;
}
