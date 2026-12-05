import "server-only";

import { randomBytes } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { seedBank } from "./seed";
import { supabaseBank } from "./supabase";
import type { Bank } from "./types";

export type { Bank, PromptCard } from "./types";

export function supabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/** Supabase when all three keys are set, otherwise the practice bank from seed files. */
export function getBank(): Bank {
  return supabaseConfigured() ? supabaseBank : seedBank;
}

// Kept on globalThis so dev hot reloads don't invalidate rounds in flight.
const holder = globalThis as typeof globalThis & {
  __fathomRoundSecret?: string;
};

/**
 * Secret for round tokens. ROUND_TOKEN_SECRET if set; otherwise derived from
 * the service-role key; otherwise (practice mode) a per-process random value.
 */
export function roundSecret(): string {
  const explicit =
    process.env.ROUND_TOKEN_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (explicit) return `fathom-round:${explicit}`;
  holder.__fathomRoundSecret ??= randomBytes(32).toString("hex");
  return holder.__fathomRoundSecret;
}

/**
 * The player behind this request. Supabase: the signed-in (usually
 * anonymous) user from cookies. Practice bank: a placeholder, since
 * nothing is saved.
 */
export async function currentPlayerId(): Promise<string | null> {
  if (!supabaseConfigured()) return "practice";
  const supabase = await getSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}
