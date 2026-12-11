import { useId } from 'react';
import type { TextareaHTMLAttributes } from 'react';

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

export function TextArea({ label, id, className, rows = 4, ...rest }: TextAreaProps) {
  const generated = useId();
  const areaId = id ?? generated;

  return (
    <div className="pk-field">
      {label ? (
        <label className="pk-field__label" htmlFor={areaId}>
          {label}
        </label>
      ) : null}
      <textarea
        id={areaId}
        rows={rows}
        className={['pk-textarea', className].filter(Boolean).join(' ')}
        {...rest}
      />
    </div>
  );
}
