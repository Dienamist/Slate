import { Checkbox, DatePicker, Select } from '@slate/ui';
import type { Column } from '@slate/core';
import { useEffect, useRef, useState } from 'react';

export interface RelationOption {
  value: string;
  label: string;
}

export type EditMove = 'stay' | 'down' | 'right' | 'left';

export interface CellEditorProps {
  column: Column;
  value: string;
  relationOptions: RelationOption[];
  onCommit(value: string, move: EditMove): void;
  onCancel(): void;
}

function InlineInput({ column, value, onCommit, onCancel }: CellEditorProps) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      el.select();
    }
  }, []);
  return (
    <input
      ref={ref}
      className="gr-editor"
      defaultValue={value}
      inputMode={column.type === 'number' || column.type === 'currency' ? 'decimal' : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onCommit(e.currentTarget.value, 'down');
        } else if (e.key === 'Tab') {
          e.preventDefault();
          onCommit(e.currentTarget.value, e.shiftKey ? 'left' : 'right');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onCancel();
        }
      }}
    />
  );
}

function SelectEditor({ column, value, relationOptions, onCommit }: CellEditorProps) {
  const options = column.type === 'relation' ? relationOptions.map((o) => o.value) : (column.options ?? []);
  const all = options.includes(value) ? options : [...options, value];
  return (
    <div className="gr-editor gr-editor--select">
      <Select
        value={value}
        options={all.filter((o) => o !== '')}
        onChange={(v) => onCommit(v, 'stay')}
      />
    </div>
  );
}

function MultiEditor({ column, value, onCommit, onCancel }: CellEditorProps) {
  const options = column.options ?? [];
  const selected = value.split(',').map((s) => s.trim()).filter(Boolean);
  return (
    <div className="gr-editor gr-editor--multi" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      {options.map((opt) => (
        <Checkbox
          key={opt}
          label={opt}
          checked={selected.includes(opt)}
          onChange={(checked) => {
            const next = checked ? [...selected, opt] : selected.filter((s) => s !== opt);
            onCommit(next.join(', '), 'stay');
          }}
        />
      ))}
    </div>
  );
}

function DateEditor({ value, onCommit, onCancel }: CellEditorProps) {
  return (
    <div className="gr-editor gr-editor--date" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <DatePicker value={value || null} onChange={(v) => onCommit(v, 'stay')} />
    </div>
  );
}

function DateTimeEditor({ value, onCommit, onCancel }: CellEditorProps) {
  const [date, setDate] = useState<string | null>(() => (/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null));
  const [time, setTime] = useState<string>(() => {
    const m = /[T ](\d{2}):(\d{2})/.exec(value);
    return m ? `${m[1]}:${m[2]}` : '09:00';
  });
  const commit = (d: string | null, t: string) => {
    if (d && /^\d{2}:\d{2}$/.test(t)) onCommit(`${d}T${t}`, 'stay');
  };
  return (
    <div className="gr-editor gr-editor--datetime" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
      <DatePicker value={date} onChange={(v) => { setDate(v); commit(v, time); }} />
      <input
        className="gr-editor gr-editor--time"
        value={time}
        onChange={(e) => { setTime(e.target.value); commit(date, e.target.value); }}
        placeholder="HH:MM"
      />
    </div>
  );
}

export function CellEditor(props: CellEditorProps) {
  switch (props.column.type) {
    case 'select':
      return <SelectEditor {...props} />;
    case 'relation':
      return <SelectEditor {...props} />;
    case 'multiselect':
      return <MultiEditor {...props} />;
    case 'date':
      return <DateEditor {...props} />;
    case 'datetime':
      return <DateTimeEditor {...props} />;
    default:
      return <InlineInput {...props} />;
  }
}
