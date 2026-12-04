/**
 * npm run seed:validate — checks every seed/packs/*.json file.
 * Exits 1 on errors. Warnings are printed but do not fail (use --strict to fail on them).
 */
import { PACKS } from "@/lib/seed/schema";
import { formatIssue, loadSeed } from "./lib/load-seed";

const strict = process.argv.includes("--strict");
const report = loadSeed();

const byPack = new Map<string, number>();
let answers = 0;
for (const p of report.prompts) {
  byPack.set(p.pack, (byPack.get(p.pack) ?? 0) + 1);
  answers += p.answers.length;
}

console.log(`Seed: ${report.fileCount} files, ${report.prompts.length} prompts, ${answers} answers`);
for (const [slug, name] of Object.entries(PACKS)) {
  console.log(`  ${name.padEnd(18)} ${byPack.get(slug) ?? 0}`);
}

// "Within typo distance" notes are informational (e.g. Judo/Kudo); list them with --verbose.
const verbose = process.argv.includes("--verbose");
const isNearPair = (w: { message: string }) => w.message.includes("within typo distance");
const nearPairs = report.warnings.filter(isNearPair);
const shown = verbose ? report.warnings : report.warnings.filter((w) => !isNearPair(w));
if (shown.length) {
  console.log(`\n${shown.length} warning(s):`);
  shown.forEach((w) => console.log(formatIssue(w)));
}
if (!verbose && nearPairs.length) {
  console.log(`\n${nearPairs.length} answer pair(s) sit within typo distance of each other (run with --verbose to list).`);
}
if (report.errors.length) {
  console.error(`\n${report.errors.length} error(s):`);
  report.errors.forEach((e) => console.error(formatIssue(e)));
}

const failed = report.errors.length > 0 || (strict && report.warnings.some((w) => !isNearPair(w)));
console.log(failed ? "\n✗ Seed is not valid." : "\n✓ Seed is valid.");
process.exit(failed ? 1 : 0);
