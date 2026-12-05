import "server-only";

import {
  addDays,
  NO_REPEAT_DAYS,
  pickDailySet,
  type DailyCandidate,
} from "@/lib/daily";
import { PACKS } from "@/lib/seed/schema";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { isTierKey } from "@/lib/tiers";
import type { RevealAnswer } from "@/lib/reveal";
import {
  AlreadyPlayedError,
  type Bank,
  type DailyPlay,
  type PromptCard,
} from "./types";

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

const toCard = (r: PromptRow): PromptCard => ({
  slug: r.slug,
  text: r.text,
  pack: r.pack,
  packName: packName(r.pack),
});

async function storedDailyIds(date: string): Promise<number[] | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("daily_sets")
    .select("prompt_ids")
    .eq("date", date)
    .maybeSingle<{ prompt_ids: number[] }>();
  if (error) fail("load daily set", error);
  return data?.prompt_ids ?? null;
}

/** Pick the set for a date from the eligible pool and the last 60 days of sets, then store it. */
async function createDailySet(date: string): Promise<number[] | null> {
  const admin = getSupabaseAdminClient();
  const [pool, recent] = await Promise.all([
    admin
      .from("prompts")
      .select("id, slug, pack, difficulty")
      .eq("is_daily_eligible", true)
      .returns<
        { id: number; slug: string; pack: string; difficulty: number }[]
      >(),
    admin
      .from("daily_sets")
      .select("date, prompt_ids")
      .gte("date", addDays(date, -NO_REPEAT_DAYS))
      .lt("date", date)
      .order("date", { ascending: true })
      .returns<{ date: string; prompt_ids: number[] }[]>(),
  ]);
  if (pool.error) fail("load daily pool", pool.error);
  if (recent.error) fail("load recent daily sets", recent.error);

  const rows = pool.data ?? [];
  const slugById = new Map(rows.map((r) => [r.id, r.slug]));
  const idBySlug = new Map(rows.map((r) => [r.slug, r.id]));
  const lastUsed = new Map<string, string>();
  for (const set of recent.data ?? []) {
    for (const id of set.prompt_ids) {
      const slug = slugById.get(Number(id));
      if (slug) lastUsed.set(slug, set.date);
    }
  }
  const candidates: DailyCandidate[] = rows.map((r) => ({
    slug: r.slug,
    pack: r.pack,
    difficulty: r.difficulty,
  }));
  const slugs = pickDailySet(date, candidates, lastUsed);
  if (slugs.length < 7) return null;

  // Two requests may race to create the same day: the first insert wins, both read it back.
  const { error } = await admin
    .from("daily_sets")
    .upsert(
      { date, prompt_ids: slugs.map((s) => idBySlug.get(s)!) },
      { onConflict: "date", ignoreDuplicates: true },
    );
  if (error) fail("save daily set", error);
  return storedDailyIds(date);
}

/** Live bank: service-role reads/writes. Only ever runs on the server. */
export const supabaseBank: Bank = {
  kind: "supabase",
  async listPrompts(pack) {
    let q = getSupabaseAdminClient()
      .from("prompts")
      .select("id, slug, text, pack");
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
      .select(
        "id, canonical, seed_tier, is_gem, is_red_herring, aliases(alias)",
      )
      .eq("prompt_id", row.id)
      .returns<
        {
          id: number;
          canonical: string;
          seed_tier: string;
          is_gem: boolean;
          is_red_herring: boolean;
          aliases: { alias: string }[];
        }[]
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
    return {
      total: rows[0]?.prompt_total ?? 0,
      byAnswer: new Map(rows.map((r) => [r.answer_id, r.plays])),
    };
  },
  async recordPlay(play) {
    const row = await promptRow(play.promptSlug);
    if (!row) return;
    const { error } = await getSupabaseAdminClient()
      .from("plays")
      .insert({
        user_id: play.userId,
        prompt_id: row.id,
        answer_id: play.answerId,
        raw_input: play.rawInput,
        tier: play.tier,
        points: play.points,
        mode: play.mode ?? "unlimited",
        daily_date: play.dailyDate ?? null,
      });
    if (error?.code === "23505") throw new AlreadyPlayedError();
    if (error) fail("save play", error);
  },
  async getDailySet(date) {
    const ids = (await storedDailyIds(date)) ?? (await createDailySet(date));
    if (!ids) return null;
    const { data, error } = await getSupabaseAdminClient()
      .from("prompts")
      .select("id, slug, text, pack")
      .in("id", ids)
      .returns<PromptRow[]>();
    if (error) fail("load daily prompts", error);
    const byId = new Map((data ?? []).map((r) => [Number(r.id), r]));
    const cards = ids.flatMap((id) => {
      const row = byId.get(Number(id));
      return row ? [toCard(row)] : [];
    });
    return cards.length === ids.length ? cards : null;
  },
  async getDailyPlays(userId, date) {
    const { data, error } = await getSupabaseAdminClient()
      .from("plays")
      .select("raw_input, tier, points, prompts(slug), answers(canonical)")
      .eq("user_id", userId)
      .eq("mode", "daily")
      .eq("daily_date", date)
      .returns<
        {
          raw_input: string;
          tier: string | null;
          points: number;
          prompts: { slug: string } | null;
          answers: { canonical: string } | null;
        }[]
      >();
    if (error) fail("load daily plays", error);
    return (data ?? []).flatMap((r): DailyPlay[] =>
      r.prompts
        ? [
            {
              slug: r.prompts.slug,
              input: r.raw_input,
              answer: r.answers?.canonical ?? null,
              tier: r.tier && isTierKey(r.tier) ? r.tier : null,
              points: r.points,
            },
          ]
        : [],
    );
  },
  async startDailyPrompt(userId, date, slug) {
    const row = await promptRow(slug);
    if (!row) throw new Error(`start daily prompt: unknown prompt ${slug}`);
    const admin = getSupabaseAdminClient();
    const insert = await admin
      .from("daily_starts")
      .upsert(
        { user_id: userId, daily_date: date, prompt_id: row.id },
        { onConflict: "user_id,daily_date,prompt_id", ignoreDuplicates: true },
      );
    if (insert.error) fail("start daily prompt", insert.error);
    const { data, error } = await admin
      .from("daily_starts")
      .select("started_at")
      .eq("user_id", userId)
      .eq("daily_date", date)
      .eq("prompt_id", row.id)
      .single<{ started_at: string }>();
    if (error) fail("read daily start", error);
    return Date.parse(data.started_at);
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
