/**
 * Seed file format (SPEC.md §4). One file per pack per batch of up to 10
 * prompts: seed/packs/<pack>-<n>.json. Answers are grouped by tier so a
 * reviewer can see the distribution at a glance.
 */
import { z } from "zod";

export const PACKS = {
  "food-drink": "Food & Drink",
  "movies-tv": "Movies & TV",
  music: "Music",
  sports: "Sports",
  geography: "Geography",
  "science-nature": "Science & Nature",
  history: "History",
  brands: "Brands",
  "video-games": "Video Games",
  random: "Random",
} as const;

export type PackSlug = keyof typeof PACKS;
export const PACK_SLUGS = Object.keys(PACKS) as [PackSlug, ...PackSlug[]];

export const MIN_ANSWERS = 40;
export const MAX_ANSWERS = 120;
export const MAX_PROMPTS_PER_FILE = 10;

const answerText = z.string().trim().min(1).max(80);

export const seedPromptSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "kebab-case, e.g. pasta-shape")
      .max(60)
      .describe(
        "Stable id used for idempotent upserts. Never change it once seeded.",
      ),
    text: z
      .string()
      .trim()
      .min(3)
      .max(140)
      .describe('What the player sees, e.g. "Name a pasta shape"'),
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    dailyEligible: z.boolean().default(true),
    gem: answerText.describe("The one hand-picked Abyss (top-tier) answer"),
    redHerrings: z
      .array(answerText)
      .min(1)
      .max(3)
      .describe("The clever answer everyone thinks of. 1–3, curated only"),
    tiers: z
      .object({
        plankton: z.array(answerText).min(1),
        shoal: z.array(answerText),
        rare_catch: z.array(answerText),
        deep_cut: z.array(answerText),
      })
      .strict(),
    aliases: z
      .record(answerText, z.array(answerText).min(1))
      .default({})
      .describe("canonical answer → other accepted spellings / short forms"),
  })
  .strict();

export const seedFileSchema = z
  .object({
    $schema: z.string().optional(),
    pack: z.enum(PACK_SLUGS),
    prompts: z.array(seedPromptSchema).min(1).max(MAX_PROMPTS_PER_FILE),
  })
  .strict();

export type SeedPrompt = z.infer<typeof seedPromptSchema>;
export type SeedFile = z.infer<typeof seedFileSchema>;
