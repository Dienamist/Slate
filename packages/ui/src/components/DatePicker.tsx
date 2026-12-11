import { useEffect, useId, useState } from 'react';
import { Icon } from './Icon';

export interface DatePickerProps {
  value: string | null;
  onChange(v: string): void;
  label?: string;
}

interface Ymd {
  year: number;
  month: number;
  day: number;
}

const MONTHS = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseISO(value: string | null): Ymd | null {
  if (!value) return null;
  const match = ISO_RE.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toISO(year: number, month: number, day: number): string {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function monthTitle(year: number, month: number): string {
  return `${MONTHS[month] ?? ''} ${year}`;
}

export function DatePicker({ value, onChange, label }: DatePickerProps) {
  const labelId = useId();
  const now = new Date();
  const today: Ymd = { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  const selected = parseISO(value);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number }>(() => ({
    year: selected?.year ?? today.year,
    month: selected?.month ?? today.month,
  }));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  function toggleCalendar(): void {
    const base = selected ?? today;
    setView({ year: base.year, month: base.month });
    setOpen((current) => !current);
  }

  function shiftMonth(delta: number): void {
    setView((current) => {
      const month = current.month + delta;
      return {
        year: current.year + Math.floor(month / 12),
        month: ((month % 12) + 12) % 12,
      };
    });
  }

  const offset = (new Date(view.year, view.month, 1).getDay() + 6) % 7;
  const dayCount = new Date(view.year, view.month + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let day = 1; day <= dayCount; day += 1) cells.push(day);

  return (
    <div className="pk-datepicker">
      {label ? (
        <span className="pk-field__label" id={labelId}>
          {label}
        </span>
      ) : null}
      <button
        type="button"
        className="pk-datepicker__trigger"
        onClick={toggleCalendar}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : 'Select date'}
      >
        <span className="pk-datepicker__value">{value ?? 'SELECT DATE'}</span>
        <Icon name="today" size={16} />
      </button>
      {open ? (
        <div
          className="pk-datepicker__cal"
          role="dialog"
          aria-label={`Choose date, ${monthTitle(view.year, view.month)}`}
        >
          <div className="pk-datepicker__head">
            <button
              type="button"
              className="pk-datepicker__nav"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <Icon name="chevron" size={16} />
            </button>
            <span className="pk-datepicker__title">{monthTitle(view.year, view.month)}</span>
            <button
              type="button"
              className="pk-datepicker__nav pk-datepicker__nav--next"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <Icon name="chevron" size={16} />
            </button>
          </div>
          <div className="pk-datepicker__week">
            {WEEKDAYS.map((day) => (
              <span key={day} className="pk-datepicker__dow">
                {day}
              </span>
            ))}
          </div>
          <div className="pk-datepicker__grid">
            {cells.map((day, index) => {
              if (day === null) {
                return <span key={`blank-${index}`} className="pk-datepicker__blank" aria-hidden="true" />;
              }
              const iso = toISO(view.year, view.month, day);
              const isSelected =
                selected !== null &&
                selected.year === view.year &&
                selected.month === view.month &&
                selected.day === day;
              const isToday = today.year === view.year && today.month === view.month && today.day === day;
              const classes = [
                'pk-datepicker__day',
                isToday ? 'pk-datepicker__day--today' : null,
                isSelected ? 'pk-datepicker__day--selected' : null,
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={iso}
                  type="button"
                  className={classes}
                  aria-label={iso}
                  aria-pressed={isSelected}
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
