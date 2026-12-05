import { connection } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Setup check. Reports whether env vars are present and whether the
 * first migration has been applied. Never echoes key values.
 */
export async function GET() {
  await connection();

  const env = {
    NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  };

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ ok: false, env, database: "not configured" }, { status: 503 });
  }

  try {
    const admin = getSupabaseAdminClient();
    const { error } = await admin.from("prompts").select("id", { head: true, count: "exact" });
    if (error) {
      return Response.json(
        { ok: false, env, database: "reachable, but the migration is missing", detail: error.message },
        { status: 503 },
      );
    }
    // Each later migration adds something to look for.
    const later = [
      { migration: "20261205000000_prompt_slug.sql", table: "prompts", column: "slug" },
      { migration: "20261206000000_daily_starts.sql", table: "daily_starts", column: "started_at" },
    ];
    const missing: string[] = [];
    for (const m of later) {
      const { error: e } = await admin.from(m.table).select(m.column, { head: true, count: "exact" });
      if (e) missing.push(m.migration);
    }
    if (missing.length > 0) {
      return Response.json(
        { ok: false, env, database: "connected, but some migrations are missing", missing },
        { status: 503 },
      );
    }
    return Response.json({ ok: true, env, database: "connected, schema present" });
  } catch (err) {
    return Response.json(
      { ok: false, env, database: "unreachable", detail: err instanceof Error ? err.message : "unknown" },
      { status: 503 },
    );
  }
}
