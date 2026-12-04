/** npm run seed:schema — regenerate seed/schema.json (editor autocomplete) from the zod schema. */
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { seedFileSchema } from "@/lib/seed/schema";

const schema = z.toJSONSchema(seedFileSchema, { io: "input" });
writeFileSync("seed/schema.json", `${JSON.stringify({ title: "Fathom seed pack", ...schema }, null, 2)}\n`);
console.log("✓ Wrote seed/schema.json");
