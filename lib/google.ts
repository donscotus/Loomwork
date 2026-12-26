import { APP_NAME, appUrl } from "./config";
import { decrypt } from "./crypto";
import { q, type Row } from "./db";

// Google hosts can be pointed at a local stand-in for tests. Production never sets these.
const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const API = () => process.env.GOOGLE_API_URL || "https://www.googleapis.com";

export const SCOPE_CALENDAR = "https://www.googleapis.com/auth/calendar.app.created";
export const SCOPE_DRIVE = "https://www.googleapis.com/auth/drive.file";
export const LOGIN_SCOPES = ["openid", "email", "profile"];
export const CONNECT_SCOPES = [...LOGIN_SCOPES, SCOPE_CALENDAR, SCOPE_DRIVE];
export const redirectUri = () => `${appUrl()}/api/google/callback`;

export async function tokenRequest(params: Record<string, string>) {
  const r = await fetch(TOKEN_URL(), {
    method: "POST",
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(15000),
  });
  const body: Row = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `token request failed (${r.status})`);
  return body;
}

/** A short-lived access token, limited to one scope. Null when the person has not granted it. */
export async function accessToken(userId: string, scope: string): Promise<string | null> {
  const [g] = await q("select refresh_token_enc, scopes from @google_accounts where user_id=$1", [userId]);
  if (!g || !g.scopes.split(" ").includes(scope)) return null;
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: decrypt(g.refresh_token_enc), scope });
    return t.access_token;
  } catch (e) {
    if ((e as Error).message === "invalid_grant") {
      await q("update @google_accounts set calendar_on=false, last_error='Google access ended. Connect again.' where user_id=$1", [userId]);
      return null;
    }
    throw e;
  }
}

class GoogleError extends Error { constructor(public status: number, m: string) { super(m); } }

async function call(token: string, method: string, path: string, body?: unknown) {
  const r = await fetch(API() + path, {
    method, headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new GoogleError(r.status, `Google returned ${r.status}`);
  return r.status === 204 ? null : r.json();
}
const status = (e: unknown) => (e instanceof GoogleError ? e.status : 0);

/* Calendar: one way, app to Google, into a calendar this app creates. */

async function calendarId(userId: string, token: string) {
  const [g] = await q("select calendar_id from @google_accounts where user_id=$1", [userId]);
  if (g?.calendar_id) return g.calendar_id as string;
  const cal = await call(token, "POST", "/calendar/v3/calendars", { summary: `${APP_NAME} tasks` });
  // Two workers can get here together. The first one wins and the other calendar is removed.
  const [won] = await q("update @google_accounts set calendar_id=$2 where user_id=$1 and calendar_id is null returning calendar_id", [userId, cal.id]);
  if (won) return cal.id as string;
  await call(token, "DELETE", `/calendar/v3/calendars/${encodeURIComponent(cal.id)}`).catch(() => {});
  return (await q("select calendar_id from @google_accounts where user_id=$1", [userId]))[0].calendar_id as string;
}

const nextDay = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);

async function pushTask(userId: string, taskId: string, token: string, retry = true): Promise<void> {
  const cal = await calendarId(userId, token);
  const base = `/calendar/v3/calendars/${encodeURIComponent(cal)}/events`;
  const id = taskId.replaceAll("-", ""); // a valid event id, and the same one on every retry
  const [t] = await q(`select t.title, t.due_on, t.completed_at, p.name project from @tasks t left join @projects p on p.id=t.project_id
    where t.id=$1 and t.assignee_id=$2 and t.due_on is not null and p.archived_at is null and loom.can_see_task($2,t.id)`, [taskId, userId]);
  if (!t) {
    await call(token, "DELETE", `${base}/${id}`).catch((e) => { if (![404, 410].includes(status(e))) throw e; });
    return;
  }
  const event = {
    id, status: "confirmed", summary: (t.completed_at ? "Done: " : "") + t.title,
    description: `${t.project ? `Project: ${t.project}\n` : ""}${appUrl()}/tasks?task=${taskId}`,
    start: { date: t.due_on }, end: { date: nextDay(t.due_on) }, transparency: "transparent",
  };
  try {
    await call(token, "PUT", `${base}/${id}`, event);
  } catch (e) {
    if (![404, 410].includes(status(e))) throw e;
    try {
      await call(token, "POST", base, event);
    } catch (e2) {
      if (status(e2) === 409) await call(token, "PUT", `${base}/${id}`, event);
      else if (status(e2) === 404 && retry) { // the person deleted the calendar
        await q("update @google_accounts set calendar_id=null where user_id=$1 and calendar_id=$2", [userId, cal]);
        return pushTask(userId, taskId, token, false);
      } else throw e2;
    }
  }
}

/** Sends queued changes. Safe to run from several places at once. */
export async function drainCalendar(limit = 25) {
  const jobs = await q(`update @calendar_queue c set attempts=attempts+1, run_after=now()+ make_interval(mins => least(60, 2 * (attempts+1) * (attempts+1)))
    where (user_id,task_id) in (select user_id,task_id from @calendar_queue where run_after<=now() and attempts<8 order by run_after limit $1 for update skip locked)
    returning user_id, task_id, attempts`, [limit]);
  const tokens = new Map<string, string | null>();
  let done = 0;
  for (const j of jobs) {
    try {
      if (!tokens.has(j.user_id)) tokens.set(j.user_id, await accessToken(j.user_id, SCOPE_CALENDAR));
      const token = tokens.get(j.user_id);
      if (token) {
        await pushTask(j.user_id, j.task_id, token);
        await q("update @google_accounts set last_error=null where user_id=$1 and last_error is not null", [j.user_id]);
      }
      // A newer edit resets attempts to 0, so this leaves it in the queue.
      await q("delete from @calendar_queue where user_id=$1 and task_id=$2 and attempts=$3", [j.user_id, j.task_id, j.attempts]);
      done++;
    } catch (e) {
      console.error("calendar sync", (e as Error).message);
      await q("update @google_accounts set last_error=$2 where user_id=$1", [j.user_id, `Calendar sync will retry. ${(e as Error).message}`]);
    }
  }
  return { taken: jobs.length, done };
}

/** Drive turns the CSV into a Google Sheet. Needs only the drive.file scope. */
export async function createSheet(token: string, name: string, csv: string) {
  const b = "loom" + Math.random().toString(36).slice(2);
  const body = `--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, mimeType: "application/vnd.google-apps.spreadsheet" })}\r\n--${b}\r\ncontent-type: text/csv; charset=UTF-8\r\n\r\n${csv}\r\n--${b}--`;
  const r = await fetch(`${API()}/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": `multipart/related; boundary=${b}` }, body, signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new GoogleError(r.status, `Google returned ${r.status}`);
  return (await r.json()) as { id: string; webViewLink: string };
}

export const CHAT_WEBHOOK = /^https:\/\/chat\.googleapis\.com\/v1\/spaces\/[\w-]+\/messages\?key=[^\s]+$/;
export async function postChat(url: string, text: string) {
  if (!CHAT_WEBHOOK.test(url)) return;
  const r = await fetch(process.env.GOOGLE_CHAT_TEST_URL || url, {
    method: "POST", headers: { "content-type": "application/json; charset=UTF-8" }, body: JSON.stringify({ text }), redirect: "error", signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (!r?.ok) console.error("chat alert failed", r?.status);
}
