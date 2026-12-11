export interface ToggleProps {
  label: string;
  checked: boolean;
  onChange(v: boolean): void;
}

export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="pk-toggle"
      onClick={() => onChange(!checked)}
    >
      <span className="pk-toggle__track" aria-hidden="true">
        <span className="pk-toggle__knob" />
      </span>
      <span className="pk-toggle__label">{label}</span>
    </button>
  );
}
