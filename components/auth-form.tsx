"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { APP_NAME } from "@/lib/config";
import { api, useApi } from "@/lib/client";
import { Field, Form } from "./ui";

const ERRORS: Record<string, string> = { google_failed: "Google sign-in did not finish. Try again.", google_off: "Google sign-in is not set up on this server." };

function Inner({ mode }: { mode: "login" | "signup" }) {
  const sp = useSearchParams(), { data: o } = useApi("auth.options");
  const raw = sp.get("next") || "", next = /^\/invite\/[\w-]+$/.test(raw) ? raw : "";
  const up = mode === "signup", keep = next ? `?next=${encodeURIComponent(next)}` : "";
  return <>
    <span className="brand" style={{ padding: 0 }}>{APP_NAME}</span>
    <h1>{up ? "Create your account" : "Sign in"}</h1>
    {ERRORS[sp.get("error") || ""] && <p className="err" role="alert">{ERRORS[sp.get("error")!]}</p>}
    {sp.get("reset") && <p className="ok">Your new password is set. Sign in with it.</p>}
    {o?.google && <><a className="btn" href={`/api/google/start${keep}`}>Continue with Google</a><p className="small muted" style={{ textAlign: "center" }}>or use your email</p></>}
    <Form onSubmit={async (d) => { await api(`auth.${mode}`, d); location.assign(next || "/home"); }}>
      {up && <Field label="Full name"><input className="input" name="name" autoComplete="name" required maxLength={80} /></Field>}
      <Field label="Email"><input className="input" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" hint={up ? "At least 10 characters." : undefined}><input className="input" name="password" type="password" autoComplete={up ? "new-password" : "current-password"} required minLength={up ? 10 : 1} /></Field>
      <button className="btn primary">{up ? "Create account" : "Sign in"}</button>
    </Form>
    {!up && o?.mail && <Link href="/forgot">Forgot your password?</Link>}
    <p>{up ? <>Have an account? <Link href={`/login${keep}`}>Sign in</Link></> : <>New here? <Link href={`/signup${keep}`}>Create an account</Link></>}</p>
  </>;
}
export const AuthForm = (p: { mode: "login" | "signup" }) => <Suspense><Inner {...p} /></Suspense>;
