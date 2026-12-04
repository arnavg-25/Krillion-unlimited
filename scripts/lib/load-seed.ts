import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { validateSeedFiles, type SeedReport } from "@/lib/seed/validate";

export const PACKS_DIR = path.join(process.cwd(), "seed", "packs");

/** Read every seed/packs/*.json file and validate the lot. */
export function loadSeed(): SeedReport & { fileCount: number } {
  const names = readdirSync(PACKS_DIR)
    .filter((n) => n.endsWith(".json"))
    .sort();
  const files: { name: string; data: unknown }[] = [];
  const parseErrors: SeedReport["errors"] = [];
  for (const name of names) {
    const raw = readFileSync(path.join(PACKS_DIR, name), "utf8");
    try {
      files.push({ name, data: JSON.parse(raw) as unknown });
    } catch (err) {
      parseErrors.push({ file: name, message: `invalid JSON: ${err instanceof Error ? err.message : String(err)}` });
    }
  }
  const report = validateSeedFiles(files);
  return { ...report, errors: [...parseErrors, ...report.errors], fileCount: names.length };
}

export function formatIssue(i: { file: string; prompt?: string; message: string }): string {
  return `  ${i.file}${i.prompt ? ` › ${i.prompt}` : ""}: ${i.message}`;
}
