// Server-only: service-to-service calls from Next.js route handlers / Auth.js to
// the Python backend, authenticated with the shared BACKEND_SECRET.

export class BackendError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function backendUrl(): string {
  const url = (process.env.BACKEND_URL ?? "").trim().replace(/\/+$/, "");
  if (!url) throw new BackendError(500, "BACKEND_URL is not configured");
  return url;
}

export async function serviceFetch<T>(path: string, body: unknown): Promise<T> {
  const secret = (process.env.BACKEND_SECRET ?? "").trim();
  if (!secret) throw new BackendError(500, "BACKEND_SECRET is not configured");
  const res = await fetch(`${backendUrl()}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
    // a sleeping Space must fail fast, never hang a Vercel function to its limit
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : text || res.statusText;
    throw new BackendError(res.status, detail);
  }
  return data as T;
}
