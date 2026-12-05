"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const supabaseOn = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

/** With Supabase on, every player gets an anonymous session before their first dive. */
export async function ensurePlayer(): Promise<void> {
  if (!supabaseOn) return;
  const sb = getSupabaseBrowserClient();
  const { data } = await sb.auth.getSession();
  if (data.session) return;
  const { error } = await sb.auth.signInAnonymously();
  if (error) throw new ApiError("signed_out", 401);
}

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

/** POST JSON; signs in anonymously and retries once on 401. */
export async function postJson<T>(
  url: string,
  body: unknown,
  retried = false,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("offline", 0);
  }
  if (res.status === 401 && !retried) {
    await ensurePlayer();
    return postJson<T>(url, body, true);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "server_error", res.status);
  return data;
}
