import { NextResponse } from "next/server";
import { q } from "@/lib/db";
import { drainCalendar } from "@/lib/google";

// Retries calendar changes that failed and clears expired rows. Run it on a schedule.
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  await q("delete from @sessions where expires_at<now()");
  await q("delete from @rate_limits where resets_at<now()");
  await q("delete from @invites where expires_at<now()");
  await q("delete from @password_resets where expires_at<now()");
  return NextResponse.json(await drainCalendar(100));
}
