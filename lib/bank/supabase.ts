import "server-only";

import { PACKS } from "@/lib/seed/schema";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { isTierKey } from "@/lib/tiers";
import type { RevealAnswer } from "@/lib/reveal";
import type { Bank, PromptCard } from "./types";

function packName(slug: string): string {
  return (PACKS as Record<string, string>)[slug] ?? slug;
}

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "unknown error"}`);
}

interface PromptRow {
  id: number;
  slug: string;
  text: string;
  pack: string;
}

async function promptRow(slug: string): Promise<PromptRow | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("prompts")
    .select("id, slug, text, pack")
    .eq("slug", slug)
    .maybeSingle<PromptRow>();
  if (error) fail("load prompt", error);
  return data;
}

const toCard = (r: PromptRow): PromptCard => ({ slug: r.slug, text: r.text, pack: r.pack, packName: packName(r.pack) });

/** Live bank: service-role reads/writes. Only ever runs on the server. */
export const supabaseBank: Bank = {
  kind: "supabase",
  async listPrompts(pack) {
    let q = getSupabaseAdminClient().from("prompts").select("id, slug, text, pack");
    if (pack) q = q.eq("pack", pack);
    const { data, error } = await q.returns<PromptRow[]>();
    if (error) fail("list prompts", error);
    return (data ?? []).map(toCard);
  },
  async getPrompt(slug) {
    const row = await promptRow(slug);
    return row ? toCard(row) : null;
  },
  async getAnswers(slug) {
    const row = await promptRow(slug);
    if (!row) return null;
    const { data, error } = await getSupabaseAdminClient()
      .from("answers")
      .select("id, canonical, seed_tier, is_gem, is_red_herring, aliases(alias)")
      .eq("prompt_id", row.id)
      .returns<
        { id: number; canonical: string; seed_tier: string; is_gem: boolean; is_red_herring: boolean; aliases: { alias: string }[] }[]
      >();
    if (error) fail("load answers", error);
    return (data ?? []).flatMap((a): RevealAnswer[] =>
      isTierKey(a.seed_tier)
        ? [
            {
              id: a.id,
              canonical: a.canonical,
              seedTier: a.seed_tier,
              isGem: a.is_gem,
              isRedHerring: a.is_red_herring,
              aliases: a.aliases.map((x) => x.alias),
            },
          ]
        : [],
    );
  },
  async getStats(slug) {
    const row = await promptRow(slug);
    if (!row) return { total: 0, byAnswer: new Map() };
    const { data, error } = await getSupabaseAdminClient()
      .from("answer_stats")
      .select("answer_id, plays, prompt_total")
      .eq("prompt_id", row.id)
      .returns<{ answer_id: number; plays: number; prompt_total: number }[]>();
    if (error) fail("load crowd stats", error);
    const rows = data ?? [];
    return { total: rows[0]?.prompt_total ?? 0, byAnswer: new Map(rows.map((r) => [r.answer_id, r.plays])) };
  },
  async recordPlay(play) {
    const row = await promptRow(play.promptSlug);
    if (!row) return;
    const { error } = await getSupabaseAdminClient().from("plays").insert({
      user_id: play.userId,
      prompt_id: row.id,
      answer_id: play.answerId,
      raw_input: play.rawInput,
      tier: play.tier,
      points: play.points,
      mode: "unlimited",
    });
    if (error) fail("save play", error);
  },
  async suggest(s) {
    const row = await promptRow(s.promptSlug);
    if (!row) return;
    const { error } = await getSupabaseAdminClient()
      .from("answer_suggestions")
      .insert({ prompt_id: row.id, raw_input: s.rawInput, user_id: s.userId });
    if (error) fail("save suggestion", error);
  },
};
