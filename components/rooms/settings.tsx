"use client";

import { Plus } from "@/components/ui/icons";
import { MAX_START_LIVES, MIN_LIVES } from "@/lib/party";
import type { VersusGoal } from "@/lib/rooms/types";

/** A row of mutually exclusive choices, pressed state in text and colour. */
function Segmented<T extends string | number>({
  legend,
  hint,
  options,
  value,
  onChange,
  disabled,
}: {
  legend: string;
  hint?: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="font-pixel text-sm text-paper">{legend}</legend>
      {hint ? <p className="mt-1 text-sm text-foam">{hint}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={o.value === value}
            onClick={() => onChange(o.value)}
            className={`chip min-w-14 ${o.value === value ? "chip-on" : ""}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function GoalPicker({
  value,
  onChange,
  disabled,
}: {
  value: VersusGoal;
  onChange: (v: VersusGoal) => void;
  disabled?: boolean;
}) {
  return (
    <Segmented
      legend="Goal"
      hint={
        value === "deep"
          ? "Go Deep: rarest answers score most. Highest total wins."
          : "Go Shallow: name what everyone would. Lowest total wins; a miss costs 1,000 m."
      }
      options={[
        { value: "deep", label: "Go Deep" },
        { value: "shallow", label: "Go Shallow" },
      ]}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

export function RoundsPicker({
  value,
  onChange,
  disabled,
}: {
  value: 3 | 5 | 7;
  onChange: (v: 3 | 5 | 7) => void;
  disabled?: boolean;
}) {
  return (
    <Segmented
      legend="Rounds"
      options={[3, 5, 7].map((n) => ({
        value: n as 3 | 5 | 7,
        label: String(n),
      }))}
      value={value}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

export function LivesStepper({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="font-pixel text-sm text-paper">Lives each</legend>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          className="chip inline-flex size-11 items-center justify-center p-0"
          aria-label="One fewer life"
          onClick={() => onChange(Math.max(MIN_LIVES, value - 1))}
          disabled={disabled || value <= MIN_LIVES}
        >
          <span aria-hidden className="block h-0.5 w-3 bg-current" />
        </button>
        <output
          className="min-w-8 text-center font-pixel text-2xl"
          aria-live="polite"
        >
          {value}
        </output>
        <button
          type="button"
          className="chip inline-flex size-11 items-center justify-center p-0"
          aria-label="One more life"
          onClick={() => onChange(Math.min(MAX_START_LIVES, value + 1))}
          disabled={disabled || value >= MAX_START_LIVES}
        >
          <Plus size={12} />
        </button>
      </div>
    </fieldset>
  );
}
