export interface CheckboxProps {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}

export function Checkbox({ label, checked, onChange }: CheckboxProps) {
  return (
    <label className="pk-checkbox">
      <input
        type="checkbox"
        className="pk-checkbox__input"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="pk-checkbox__box" aria-hidden="true" />
      <span className="pk-checkbox__label">{label}</span>
    </label>
  );
}
