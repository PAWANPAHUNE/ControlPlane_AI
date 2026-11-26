// Browser-side client for the pipeline API (the Hugging Face Space).
//
// The site's own server mints a short-lived user token (/api/token) from the
// Auth.js session; the browser then talks to the backend DIRECTLY so Vercel's
// function time limit never sits in the streaming path. Tokens are cached and
// re-minted a minute before they expire; one 401 triggers a single re-mint + retry.
import { parseSSE } from "./sse";
import type { Health, Meta, PipelineState, ThreadSummary, HistoryEntry } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Minted = { token: string; exp: number; backendUrl: string };
let cached: Minted | null = null;
let inflight: Promise<Minted> | null = null;

export async function getToken(force = false): Promise<Minted> {
  const now = Date.now() / 1000;
  if (!force && cached && cached.exp - 60 > now) return cached;
  if (!inflight) {
    inflight = fetch("/api/token", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) throw new ApiError(401, "Your sign-in has expired. Please sign in again.");
        if (!r.ok) throw new ApiError(r.status, "Couldn't start a session with the server.");
        const j = (await r.json()) as Minted;
        cached = j;
        return j;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

async function detailOf(r: Response): Promise<string> {
  try {
    const j = await r.json();
    return typeof j?.detail === "string" ? j.detail : JSON.stringify(j);
  } catch {
    return r.statusText || `HTTP ${r.status}`;
  }
}

async function authed(path: string, init: RequestInit, retry = true): Promise<Response> {
  const { token, backendUrl } = await getToken();
  const r = await fetch(`${backendUrl}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
  });
  if (r.status === 401 && retry) {
    await getToken(true);
    return authed(path, init, false);
  }
  return r;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await authed(path, init);
  if (!r.ok) throw new ApiError(r.status, await detailOf(r));
  return (await r.json()) as T;
}

export type ChatEvent =
  | { name: "meta"; data: { thread_id: string } }
  | { name: "node"; data: { node: string; stage: string; visited: string[] } }
  | { name: "answer_start"; data: Record<string, never> }
  | { name: "token"; data: { token: string } }
  | { name: "reset"; data: Record<string, never> }
  | { name: "answer_done"; data: { answer: string } }
  | { name: "interrupt"; data: Record<string, unknown> & { question?: string; graph_thread?: string } }
  | { name: "final"; data: { state: PipelineState; answer: string } & Partial<HistoryEntry> }
  | { name: "error"; data: { code: string; message: string } }
  | { name: "done"; data: Record<string, never> };

export async function streamChat(
  path: "/api/query" | "/api/resume",
  body: Record<string, unknown>,
  onEvent: (ev: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const r = await authed(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok || !r.body) throw new ApiError(r.status, await detailOf(r));
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let carry = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const parsed = parseSSE(dec.decode(value, { stream: true }), carry);
    carry = parsed.carry;
    for (const f of parsed.events) {
      let data: unknown = {};
      try {
        data = JSON.parse(f.data);
      } catch {
        data = {};
      }
      onEvent({ name: f.event, data } as ChatEvent);
    }
  }
}

export async function health(timeoutMs = 4000): Promise<Health | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const base = process.env.NEXT_PUBLIC_BACKEND_URL ?? "";
    const r = await fetch(`${base}/api/health`, { signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as Health;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export const api = {
  meta: () => apiFetch<Meta>("/api/meta"),
  threads: () => apiFetch<{ threads: ThreadSummary[] }>("/api/threads"),
  thread: (id: string) => apiFetch<{ id: string; history: HistoryEntry[]; state: PipelineState }>(`/api/threads/${id}`),
  deleteThread: (id: string) => apiFetch<{ ok: boolean }>(`/api/threads/${id}`, { method: "DELETE" }),
  cacheSize: () => apiFetch<{ size: number }>("/api/cache"),
  clearCache: () => apiFetch<{ ok: boolean }>("/api/cache", { method: "DELETE" }),
};
