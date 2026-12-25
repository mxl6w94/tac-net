import { useState } from "react";

/** Reads "12", or "+3" / "-5" relative to the current value. Null if it is not a number. */
export function parseEntry(text: string, current: number): number | null {
  const t = text.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  const n = parseInt(t, 10);
  return Math.max(0, /^[+-]/.test(t) ? current + n : n);
}

export function NumberInput({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null) {
      const n = parseEntry(draft, value);
      if (n !== null && n !== value) onChange(n);
    }
    setDraft(null);
  };
  return (
    <input
      className="num"
      aria-label={label}
      title={`${label} (type +3 or -5 to adjust)`}
      value={draft ?? value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
