interface Props<T> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange(value: T): void;
}

/** Joined buttons of which one is on. */
export function Choice<T>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="choice">
      {options.map((option) => (
        <button key={option.label} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
