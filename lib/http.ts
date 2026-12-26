import { NextResponse, after } from "next/server";
import { ApiError } from "./auth";
import type { Later } from "./domain";
import { drainCalendar } from "./google";

export function clientIp(req: Request) {
  // The last entry is the one our own proxy added. Anything before it can be made up.
  return req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
}
export function fail(e: unknown) {
  if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: "Something broke on our side. Try again." }, { status: 500 });
}
export function finish(later: Later) {
  after(async () => {
    await Promise.allSettled(later.map((f) => f()));
    await drainCalendar().catch((e) => console.error("calendar", e.message));
  });
}
