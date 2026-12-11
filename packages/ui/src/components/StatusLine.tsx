export type StatusState = 'synced' | 'pending' | 'offline' | 'conflict' | 'error';

export interface StatusLineProps {
  state: StatusState;
  refreshedAt?: Date;
  pending?: number;
  conflicts?: number;
}

function two(value: number): string {
  return String(value).padStart(2, '0');
}

function clock(value: Date | undefined): string {
  if (!value) return '--:--';
  return `${two(value.getHours())}:${two(value.getMinutes())}`;
}

export function StatusLine({ state, refreshedAt, pending = 0, conflicts = 0 }: StatusLineProps) {
  let text: string;
  switch (state) {
    case 'offline':
      text = `OFFLINE · ${pending} PENDING`;
      break;
    case 'pending':
      text = `SYNCING · ${pending} PENDING`;
      break;
    case 'conflict':
      text = `CONFLICT IN ${conflicts} ${conflicts === 1 ? 'FILE' : 'FILES'}`;
      break;
    case 'error':
      text = 'SYNC ERROR';
      break;
    case 'synced':
    default:
      text = `REFRESHED ${clock(refreshedAt)} · ${pending} PENDING`;
      break;
  }

  return (
    <div className="pk-status" role="status" aria-live="polite">
      {text}
    </div>
  );
}
