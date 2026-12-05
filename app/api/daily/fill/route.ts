import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { getBank } from "@/lib/bank";
import { addDays, chicagoDate } from "@/lib/daily";

/** How many days ahead the cron keeps sets ready (today included). */
const AHEAD = 3;

function authorized(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? "", "utf8");
  const expected = Buffer.from(`Bearer ${secret}`, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Cron: make sure today's and the next few daily sets exist (SPEC.md §5).
 * Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
 * Future sets stay hidden from clients by row-level security until their date.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "cron_not_configured" }, { status: 503 });
  if (!authorized(request.headers.get("authorization"), secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const bank = getBank();
  if (bank.kind === "seed") return Response.json({ ok: true, practice: true, filled: [] });

  const today = chicagoDate(Date.now());
  const filled: { date: string; ok: boolean }[] = [];
  for (let i = 0; i < AHEAD; i++) {
    const date = addDays(today, i);
    filled.push({ date, ok: (await bank.getDailySet(date)) !== null });
  }
  const ok = filled.every((f) => f.ok);
  return Response.json({ ok, filled }, { status: ok ? 200 : 500 });
}
