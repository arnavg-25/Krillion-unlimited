import "server-only";

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { buildSchedule, isDailyDate, type DailyCandidate } from "@/lib/daily";
import { PACKS } from "@/lib/seed/schema";
import { validateSeedFiles, type SeedPromptRows } from "@/lib/seed/validate";
import type { RevealAnswer } from "@/lib/reveal";
import type { Bank, PromptCard } from "./types";

/**
 * Practice bank read straight from seed/packs. Used when Supabase keys are
 * missing so the game is playable anyway. Scores use curated tiers only
 * (there is no crowd), and nothing is saved.
 */
let cache:
  | {
      cards: PromptCard[];
      answers: Map<string, RevealAnswer[]>;
      daily: DailyCandidate[];
    }
  | undefined;
/** Daily sets from the epoch on, rebuilt only when a later date is asked for. */
let schedule: { through: string; sets: Map<string, string[]> } | undefined;

function packName(slug: string): string {
  return (PACKS as Record<string, string>)[slug] ?? slug;
}

function load() {
  if (cache) return cache;
  const dir = path.join(process.cwd(), "seed", "packs");
  const files = readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .sort()
    .map((name) => ({
      name,
      data: JSON.parse(readFileSync(path.join(dir, name), "utf8")) as unknown,
    }));
  const report = validateSeedFiles(files);
  if (report.errors.length > 0) {
    throw new Error(
      `seed/packs is invalid (${report.errors.length} errors); run npm run seed:validate`,
    );
  }
  const cards: PromptCard[] = [];
  const answers = new Map<string, RevealAnswer[]>();
  const daily: DailyCandidate[] = [];
  report.prompts.forEach((p: SeedPromptRows) => {
    cards.push({
      slug: p.slug,
      text: p.text,
      pack: p.pack,
      packName: packName(p.pack),
    });
    if (p.dailyEligible)
      daily.push({ slug: p.slug, pack: p.pack, difficulty: p.difficulty });
    answers.set(
      p.slug,
      p.answers.map((a, i) => ({
        id: i + 1,
        canonical: a.canonical,
        seedTier: a.seedTier,
        isGem: a.isGem,
        isRedHerring: a.isRedHerring,
        aliases: a.aliases,
      })),
    );
  });
  cache = { cards, answers, daily };
  return cache;
}

function dailySlugs(date: string): string[] | null {
  if (!isDailyDate(date)) return null;
  if (!schedule || schedule.through < date) {
    schedule = { through: date, sets: buildSchedule(load().daily, date) };
  }
  return schedule.sets.get(date) ?? null;
}

export const seedBank: Bank = {
  kind: "seed",
  async listPrompts(pack) {
    const { cards } = load();
    return pack ? cards.filter((c) => c.pack === pack) : cards;
  },
  async getPrompt(slug) {
    return load().cards.find((c) => c.slug === slug) ?? null;
  },
  async getAnswers(slug) {
    return load().answers.get(slug) ?? null;
  },
  async getStats() {
    return { total: 0, byAnswer: new Map() };
  },
  async recordPlay() {},
  async getDailySet(date) {
    const slugs = dailySlugs(date);
    if (!slugs || slugs.length < 7) return null;
    const bySlug = new Map(load().cards.map((c) => [c.slug, c]));
    return slugs.map((slug) => bySlug.get(slug)!);
  },
  async getDailyPlays() {
    return [];
  },
  async startDailyPrompt() {
    return Date.now();
  },
  async suggest() {},
};
