export type GridCellState = 'idle' | 'selected' | 'editing' | 'conflict';
export type GridCellAlign = 'left' | 'right';

export interface GridCellProps {
  value: string;
  state?: GridCellState;
  align?: GridCellAlign;
}

export function GridCell({ value, state = 'idle', align = 'left' }: GridCellProps) {
  return (
    <div className={`pk-gridcell pk-gridcell--${state} pk-gridcell--${align}`}>
      <span className="pk-gridcell__value">{value}</span>
      {state === 'conflict' ? (
        <span className="pk-gridcell__chip" role="img" aria-label="Conflict">
          !
        </span>
      ) : null}
    </div>
  );
}
