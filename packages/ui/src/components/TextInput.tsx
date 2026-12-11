import { useId } from 'react';
import type { InputHTMLAttributes } from 'react';

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function TextInput({ label, id, className, ...rest }: TextInputProps) {
  const generated = useId();
  const inputId = id ?? generated;

  return (
    <div className="pk-field">
      {label ? (
        <label className="pk-field__label" htmlFor={inputId}>
          {label}
        </label>
      ) : null}
      <input id={inputId} className={['pk-input', className].filter(Boolean).join(' ')} {...rest} />
    </div>
  );
}
