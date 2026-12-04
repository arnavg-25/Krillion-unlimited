/**
 * npm run seed — load seed/packs/*.json into Supabase (idempotent upsert).
 *
 *   --dry-run   validate and print what would be written, touch nothing
 *   --prune     also delete answers/aliases that were removed from the JSON
 *               (prompts are never deleted: that would cascade to plays)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local.
 * The service-role key bypasses RLS, so this only ever runs locally/CI.
 */
import { existsSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SeedPromptRows } from "@/lib/seed/validate";
import { formatIssue, loadSeed } from "./lib/load-seed";

const dryRun = process.argv.includes("--dry-run");
const prune = process.argv.includes("--prune");

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function seedPrompt(db: SupabaseClient, p: SeedPromptRows) {
  const { data: prompt, error: promptErr } = await db
    .from("prompts")
    .upsert(
      { slug: p.slug, text: p.text, pack: p.pack, difficulty: p.difficulty, is_daily_eligible: p.dailyEligible },
      { onConflict: "slug" },
    )
    .select("id")
    .single();
  if (promptErr || !prompt) throw new Error(`prompt ${p.slug}: ${promptErr?.message}`);
  const promptId = prompt.id as number;

  // Only one gem per prompt is allowed by a unique index: clear a moved gem first.
  const gem = p.answers.find((a) => a.isGem)!;
  const { error: gemErr } = await db
    .from("answers")
    .update({ is_gem: false })
    .eq("prompt_id", promptId)
    .eq("is_gem", true)
    .neq("canonical", gem.canonical);
  if (gemErr) throw new Error(`clear gem ${p.slug}: ${gemErr.message}`);

  const { data: answerRows, error: answersErr } = await db
    .from("answers")
    .upsert(
      p.answers.map((a) => ({
        prompt_id: promptId,
        canonical: a.canonical,
        seed_tier: a.seedTier,
        is_gem: a.isGem,
        is_red_herring: a.isRedHerring,
      })),
      { onConflict: "prompt_id,canonical" },
    )
    .select("id, canonical");
  if (answersErr || !answerRows) throw new Error(`answers ${p.slug}: ${answersErr?.message}`);
  const idByCanonical = new Map(answerRows.map((r) => [r.canonical as string, r.id as number]));

  const aliasRows = p.answers.flatMap((a) =>
    a.aliases.map((alias) => ({ answer_id: idByCanonical.get(a.canonical)!, prompt_id: promptId, alias })),
  );
  if (aliasRows.length) {
    const { error: aliasErr } = await db.from("aliases").upsert(aliasRows, { onConflict: "prompt_id,alias" });
    if (aliasErr) throw new Error(`aliases ${p.slug}: ${aliasErr.message}`);
  }

  let pruned = 0;
  if (prune) {
    const keepAnswers = new Set(idByCanonical.values());
    const { data: existing } = await db.from("answers").select("id").eq("prompt_id", promptId);
    const staleAnswers = (existing ?? []).map((r) => r.id as number).filter((id) => !keepAnswers.has(id));
    if (staleAnswers.length) {
      const { error } = await db.from("answers").delete().in("id", staleAnswers);
      if (error) throw new Error(`prune answers ${p.slug}: ${error.message}`);
    }
    const keepAliases = new Set(aliasRows.map((r) => r.alias));
    const { data: existingAliases } = await db.from("aliases").select("id, alias").eq("prompt_id", promptId);
    const staleAliases = (existingAliases ?? []).filter((r) => !keepAliases.has(r.alias as string)).map((r) => r.id as number);
    if (staleAliases.length) {
      const { error } = await db.from("aliases").delete().in("id", staleAliases);
      if (error) throw new Error(`prune aliases ${p.slug}: ${error.message}`);
    }
    pruned = staleAnswers.length + staleAliases.length;
  }

  return { answers: answerRows.length, aliases: aliasRows.length, pruned };
}

async function main() {
  const report = loadSeed();
  if (report.errors.length) {
    report.errors.forEach((e) => console.error(formatIssue(e)));
    fail(`${report.errors.length} seed error(s). Run npm run seed:validate and fix them first.`);
  }
  const answerCount = report.prompts.reduce((n, p) => n + p.answers.length, 0);
  console.log(`Seed valid: ${report.prompts.length} prompts, ${answerCount} answers.`);

  if (dryRun) {
    console.log("Dry run: nothing written.");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let totals = { answers: 0, aliases: 0, pruned: 0 };
  for (const p of report.prompts) {
    const r = await seedPrompt(db, p);
    totals = { answers: totals.answers + r.answers, aliases: totals.aliases + r.aliases, pruned: totals.pruned + r.pruned };
    console.log(`  ✓ ${p.slug} (${r.answers} answers, ${r.aliases} aliases${prune ? `, ${r.pruned} pruned` : ""})`);
  }

  const { data: all } = await db.from("prompts").select("slug");
  const seeded = new Set(report.prompts.map((p) => p.slug));
  const orphans = (all ?? []).map((r) => r.slug as string).filter((s) => !seeded.has(s));
  if (orphans.length) console.log(`\nIn the database but not in seed files (left alone): ${orphans.join(", ")}`);

  console.log(
    `\n✓ Seeded ${report.prompts.length} prompts, ${totals.answers} answers, ${totals.aliases} aliases` +
      (prune ? `, pruned ${totals.pruned}` : "") +
      ".",
  );
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
