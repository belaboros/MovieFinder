interface Props<T extends string> {
  label: string;
  options: readonly T[];
  chosen: readonly T[];
  nameOf(option: T): string;
  isDisabled?: boolean;
  onChange(chosen: T[]): void;
}

/** A row of buttons that can each be switched on. */
export function Chips<T extends string>({ label, options, chosen, nameOf, isDisabled = false, onChange }: Props<T>) {
  const flip = (option: T) => (chosen.includes(option) ? chosen.filter((other) => other !== option) : [...chosen, option]);
  return (
    <div role="group" aria-label={label} className="chips">
      {options.map((option) => (
        <button
          key={option}
          className="chip"
          aria-pressed={chosen.includes(option)}
          disabled={isDisabled}
          onClick={() => onChange(flip(option))}
        >
          {nameOf(option)}
        </button>
      ))}
    </div>
  );
}
