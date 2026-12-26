"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Form, Problem, Skeleton } from "@/components/ui";
import { api, useApi } from "@/lib/client";
export default function Page() {
  const { token } = useParams<{ token: string }>(), next = `?next=${encodeURIComponent(`/invite/${token}`)}`;
  const { data, error, isLoading } = useApi("invite.peek", { token }), me = useApi("me");
  if (isLoading || me.isLoading) return <Skeleton />;
  if (error) return <Problem error={error} />;
  if (!data) return <><h1>This invite has expired</h1><p>Ask your teammate for a new link.</p></>;
  return <><h1>Join {data.name}</h1>{me.data
    ? <><p>You are signed in as {me.data.user.email}.</p><Form onSubmit={async () => { await api("invite.accept", { token }); location.assign("/home"); }}><button className="btn primary">Join workspace</button></Form></>
    : <><p>Create an account or sign in to accept.</p><Link className="btn primary" href={`/signup${next}`}>Create account</Link><Link className="btn" href={`/login${next}`}>Sign in</Link></>}</>;
}
