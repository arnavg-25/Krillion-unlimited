/**
 * Seed validation (SPEC.md §4). Pure: takes parsed JSON + file names,
 * returns errors (block seeding) and warnings (worth a look).
 * Uses the same matchKey() as live matching, so "collision" here means
 * exactly what the game would treat as the same answer.
 */
import { damerauLevenshtein, fuzzyThreshold, matchKey } from "@/lib/match";
import type { TierKey } from "@/lib/tiers";
import {
  MAX_ANSWERS,
  MIN_ANSWERS,
  seedFileSchema,
  type SeedFile,
  type SeedPrompt,
} from "./schema";

export interface SeedIssue {
  file: string;
  prompt?: string;
  message: string;
}

export interface SeedAnswerRow {
  canonical: string;
  seedTier: TierKey;
  isGem: boolean;
  isRedHerring: boolean;
  aliases: string[];
}

export interface SeedPromptRows {
  slug: string;
  text: string;
  pack: string;
  difficulty: 1 | 2 | 3;
  dailyEligible: boolean;
  answers: SeedAnswerRow[];
}

export interface SeedReport {
  errors: SeedIssue[];
  warnings: SeedIssue[];
  prompts: SeedPromptRows[];
}

export const FILE_NAME = /^([a-z0-9-]+)-(\d+)\.json$/;

/** Flatten a prompt's tier groups into one row per answer (gem + red herrings included). */
export function toAnswerRows(prompt: SeedPrompt): SeedAnswerRow[] {
  const rows: SeedAnswerRow[] = [];
  const aliasesFor = (canonical: string) => prompt.aliases[canonical] ?? [];
  rows.push({
    canonical: prompt.gem,
    seedTier: "leviathan",
    isGem: true,
    isRedHerring: false,
    aliases: aliasesFor(prompt.gem),
  });
  for (const rh of prompt.redHerrings) {
    rows.push({
      canonical: rh,
      seedTier: "red_herring",
      isGem: false,
      isRedHerring: true,
      aliases: aliasesFor(rh),
    });
  }
  for (const tier of ["plankton", "shoal", "rare_catch", "deep_cut"] as const) {
    for (const canonical of prompt.tiers[tier]) {
      rows.push({
        canonical,
        seedTier: tier,
        isGem: false,
        isRedHerring: false,
        aliases: aliasesFor(canonical),
      });
    }
  }
  return rows;
}

function pct(n: number, total: number): number {
  return Math.round((n / total) * 100);
}

function checkPrompt(
  file: string,
  prompt: SeedPrompt,
  errors: SeedIssue[],
  warnings: SeedIssue[],
) {
  const at = (message: string): SeedIssue => ({
    file,
    prompt: prompt.slug,
    message,
  });
  const rows = toAnswerRows(prompt);
  const total = rows.length;

  if (total < MIN_ANSWERS)
    errors.push(at(`only ${total} answers (minimum ${MIN_ANSWERS})`));
  if (total > MAX_ANSWERS)
    errors.push(at(`${total} answers (maximum ${MAX_ANSWERS})`));

  // Every canonical answer and alias must produce a distinct match key.
  const owner = new Map<string, string>(); // key → canonical that owns it
  for (const row of rows) {
    const key = matchKey(row.canonical);
    if (!key) {
      errors.push(at(`answer "${row.canonical}" is empty after normalizing`));
      continue;
    }
    const prev = owner.get(key);
    if (prev !== undefined)
      errors.push(
        at(
          `"${row.canonical}" and "${prev}" are the same answer to the matcher`,
        ),
      );
    else owner.set(key, row.canonical);
  }

  const canonicals = new Set(rows.map((r) => r.canonical));
  for (const [canonical, aliases] of Object.entries(prompt.aliases)) {
    if (!canonicals.has(canonical)) {
      errors.push(
        at(`aliases listed for "${canonical}", which is not an answer`),
      );
      continue;
    }
    for (const alias of aliases) {
      const key = matchKey(alias);
      if (!key) {
        errors.push(at(`alias "${alias}" is empty after normalizing`));
        continue;
      }
      const prev = owner.get(key);
      if (prev === canonical)
        warnings.push(
          at(
            `alias "${alias}" is redundant for "${canonical}" (matches already)`,
          ),
        );
      else if (prev !== undefined)
        errors.push(
          at(`alias "${alias}" of "${canonical}" collides with "${prev}"`),
        );
      else owner.set(key, canonical);
    }
  }

  // Tier distribution guide: ~5 plankton, ~20% shoal, ~35% rare catch, rest deep cut.
  const { plankton, shoal, rare_catch, deep_cut } = prompt.tiers;
  if (plankton.length < 3 || plankton.length > 8) {
    warnings.push(at(`${plankton.length} plankton answers (guide: about 5)`));
  }
  const shoalPct = pct(shoal.length, total);
  if (shoalPct < 12 || shoalPct > 30)
    warnings.push(at(`shoal is ${shoalPct}% (guide: about 20%)`));
  const rarePct = pct(rare_catch.length, total);
  if (rarePct < 25 || rarePct > 45)
    warnings.push(at(`rare catch is ${rarePct}% (guide: about 35%)`));
  if (deep_cut.length === 0) errors.push(at("no deep cut answers"));
  else if (pct(deep_cut.length, total) < 15)
    warnings.push(at(`deep cut is only ${pct(deep_cut.length, total)}%`));

  // Typos landing between two answers get rejected as ambiguous; flag close pairs.
  const keys = [...owner.entries()];
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const [ka, ca] = keys[i];
      const [kb, cb] = keys[j];
      if (ca === cb) continue;
      const limit = fuzzyThreshold(
        Math.min(Array.from(ka).length, Array.from(kb).length),
      );
      if (limit === 0 || Math.abs(ka.length - kb.length) > limit) continue;
      if (damerauLevenshtein(ka, kb) <= limit) {
        warnings.push(
          at(
            `"${ca}" and "${cb}" are within typo distance; near-misses will be rejected as ambiguous`,
          ),
        );
      }
    }
  }
}

export function validateSeedFiles(
  files: readonly { name: string; data: unknown }[],
): SeedReport {
  const errors: SeedIssue[] = [];
  const warnings: SeedIssue[] = [];
  const prompts: SeedPromptRows[] = [];
  const slugs = new Map<string, string>();
  const texts = new Map<string, string>();

  for (const { name, data } of files) {
    const parsed = seedFileSchema.safeParse(data);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({
          file: name,
          message: `${issue.path.join(".") || "(root)"}: ${issue.message}`,
        });
      }
      continue;
    }
    const file: SeedFile = parsed.data;

    const nameMatch = FILE_NAME.exec(name);
    if (!nameMatch)
      errors.push({ file: name, message: "file name must be <pack>-<n>.json" });
    else if (nameMatch[1] !== file.pack) {
      errors.push({
        file: name,
        message: `file name says "${nameMatch[1]}" but pack is "${file.pack}"`,
      });
    }

    for (const prompt of file.prompts) {
      const prevSlug = slugs.get(prompt.slug);
      if (prevSlug)
        errors.push({
          file: name,
          prompt: prompt.slug,
          message: `slug also used in ${prevSlug}`,
        });
      else slugs.set(prompt.slug, name);

      const textKey = matchKey(prompt.text);
      const prevText = texts.get(textKey);
      if (prevText)
        errors.push({
          file: name,
          prompt: prompt.slug,
          message: `same prompt text as ${prevText}`,
        });
      else texts.set(textKey, prompt.slug);

      checkPrompt(name, prompt, errors, warnings);
      prompts.push({
        slug: prompt.slug,
        text: prompt.text,
        pack: file.pack,
        difficulty: prompt.difficulty,
        dailyEligible: prompt.dailyEligible,
        answers: toAnswerRows(prompt),
      });
    }
  }

  return { errors, warnings, prompts };
}
