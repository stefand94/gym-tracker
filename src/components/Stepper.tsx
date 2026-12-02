import { useEffect, useState } from 'react';
import { readNumber, showNumber, stepNumber } from '../lib/numField';

interface FieldProps {
  value: number | undefined;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (v: number) => void;
  label: string;
  decimals?: boolean;
}

/** The box you type in: it commits when you leave it, and only if the number is a new one that makes sense. */
function NumberBox({ value, min, max, onChange, label, decimals, placeholder }: FieldProps & { placeholder?: string }) {
  const [text, setText] = useState(showNumber(value));
  useEffect(() => setText(showNumber(value)), [value]);
  return (
    <input
      aria-label={label}
      inputMode={decimals ? 'decimal' : 'numeric'}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => {
        const next = readNumber(e.target.value, value, { min, max, decimals });
        setText(showNumber(next ?? value));
        if (next !== undefined) onChange(next);
      }}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function Stepper({ step, unit, ...field }: FieldProps & { step: number }) {
  const { value, min, max, label, onChange } = field;
  const bump = (by: number) => onChange(stepNumber(value, by, min, max));
  return (
    <div className="stepper">
      <button type="button" aria-label={`Decrease ${label}`} onClick={() => bump(-step)}>
        −
      </button>
      <label>
        <NumberBox {...field} />
        <span className="unit">{unit}</span>
      </label>
      <button type="button" aria-label={`Increase ${label}`} onClick={() => bump(step)}>
        +
      </button>
    </div>
  );
}

/** A number you tap to edit (opens the number keyboard), for values that rarely change. */
export function NumInput({ unit, ...field }: FieldProps) {
  return (
    <label className="numin">
      <NumberBox {...field} placeholder="0" />
      {unit && <span className="unit">{unit}</span>}
    </label>
  );
}
