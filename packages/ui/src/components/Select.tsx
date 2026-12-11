import { useId } from 'react';

export interface SelectProps {
  label?: string;
  value: string;
  options: string[];
  onChange(v: string): void;
}

export function Select({ label, value, options, onChange }: SelectProps) {
  const generated = useId();
  const selectId = label ? generated : undefined;

  return (
    <div className="pk-select">
      {label ? (
        <label className="pk-field__label" htmlFor={selectId}>
          {label}
        </label>
      ) : null}
      <div className="pk-select__wrap">
        <select
          id={selectId}
          className="pk-select__control"
          value={value}
          aria-label={label ? undefined : 'Select'}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {options.map((option, index) => (
            <option key={`${index}-${option}`} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
