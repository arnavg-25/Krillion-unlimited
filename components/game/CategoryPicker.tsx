"use client";

/**
 * Pick any mix of categories ("waters"). None picked = everything, mixed.
 * Shared by Endless and room setup.
 */
export function CategoryPicker({
  packs,
  selected,
  onChange,
  legend = "Categories",
}: {
  packs: readonly { slug: string; name: string }[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  legend?: string;
}) {
  const all = selected.length === 0 || selected.length === packs.length;
  const toggle = (slug: string) => {
    const base = all ? [] : selected;
    const next = base.includes(slug) ? base.filter((s) => s !== slug) : [...base, slug];
    onChange(next.length === packs.length ? [] : next);
  };
  return (
    <fieldset>
      <legend className="font-pixel text-sm text-paper">{legend}</legend>
      <p className="mt-1 text-sm text-foam">
        {all
          ? "Everything, mixed. Tap categories to narrow it down."
          : `${selected.length} picked, mixed in random order.`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={all}
          onClick={() => onChange([])}
          className={`chip ${all ? "chip-on" : ""}`}
        >
          Everything
        </button>
        {packs.map((p) => {
          const on = !all && selected.includes(p.slug);
          return (
            <button
              key={p.slug}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(p.slug)}
              className={`chip ${on ? "chip-on" : ""}`}
            >
              {p.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
