"use client";
import useSWR, { mutate } from "swr";

export type Any = Record<string, any>;

export async function api<T = any>(action: string, input: Any = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api/rpc/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) }); }
  catch { throw new Error("You are offline. Check your connection and try again."); }
  const body = await r.json().catch(() => ({ error: "The server did not answer. Try again." }));
  if (r.status === 401 && !action.startsWith("auth.") && !/^\/(login|signup|invite)/.test(location.pathname)) location.assign("/login");
  if (!r.ok) throw new Error(body.error);
  return body.data;
}
export const useApi = <T = any>(action: string | null, input: Any = {}) =>
  useSWR<T>(action ? [action, JSON.stringify(input)] : null, () => api<T>(action!, input), { refreshInterval: 15000, keepPreviousData: false });
export const refresh = () => mutate(() => true);
export const useMe = () => useApi("me");

let show: (s: string) => void = () => {};
export const onToast = (f: typeof show) => { show = f; };
export const toast = (s: string) => show(s);

/** Runs a change, reloads what is on screen, and shows any error. */
export async function act<T = any>(action: string, input: Any = {}): Promise<T | undefined> {
  try { const out = await api<T>(action, input); await refresh(); return out ?? (true as T); }
  catch (e) { toast((e as Error).message); refresh(); }
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => iso(new Date());
export const parseDay = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
export const dayGap = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000);
export const niceDay = (s: string) => {
  const g = dayGap(today(), s);
  if (g === 0) return "Today"; if (g === 1) return "Tomorrow"; if (g === -1) return "Yesterday";
  const d = parseDay(s);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
};
export const niceTime = (s: string) => new Date(s).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const STATUS: Record<string, [string, string]> = { on_track: ["On track", "good"], at_risk: ["At risk", "warn"], off_track: ["Off track", "bad"], done: ["Finished", "tint"] };
export const PRIORITY: Record<string, string> = { none: "", low: "", medium: "warn", high: "bad" };
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
