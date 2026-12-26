"use client";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ProjectView } from "@/components/project";
function Inner() { const { id } = useParams<{ id: string }>(), v = useSearchParams().get("view") || "list"; return <ProjectView key={id} id={id} view={v} />; }
export default function Page() { return <Suspense><Inner /></Suspense>; }
