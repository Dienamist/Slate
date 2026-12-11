/**
 * University grade scale (owner, kickoff Q5): 86+ is an A (4.00), and every
 * 4 marks lower drops one step. Stored as data so it can move into config later.
 */
export interface GradeBand {
  min: number; // inclusive lower bound, percent
  letter: string;
  points: number;
}

export const DEFAULT_GRADE_SCALE: readonly GradeBand[] = [
  { min: 86, letter: 'A', points: 4.0 },
  { min: 82, letter: 'A-', points: 3.67 },
  { min: 78, letter: 'B+', points: 3.33 },
  { min: 74, letter: 'B', points: 3.0 },
  { min: 70, letter: 'B-', points: 2.67 },
  { min: 66, letter: 'C+', points: 2.33 },
  { min: 62, letter: 'C', points: 2.0 },
  { min: 58, letter: 'C-', points: 1.67 },
  { min: 54, letter: 'D+', points: 1.33 },
  { min: 50, letter: 'D', points: 1.0 },
  { min: 0, letter: 'F', points: 0 },
];

export function gradeFor(percent: number, scale: readonly GradeBand[] = DEFAULT_GRADE_SCALE): GradeBand {
  if (!Number.isFinite(percent)) throw new RangeError('percent must be a finite number');
  const band = scale.find((b) => percent >= b.min);
  const last = scale[scale.length - 1];
  if (!last) throw new Error('empty grade scale');
  return band ?? last;
}

/** Credit-weighted GPA. Courses with no credits are ignored. */
export function gpa(courses: ReadonlyArray<{ percent: number; credits: number }>, scale = DEFAULT_GRADE_SCALE): number | null {
  let pts = 0;
  let cr = 0;
  for (const c of courses) {
    if (!(c.credits > 0)) continue;
    pts += gradeFor(c.percent, scale).points * c.credits;
    cr += c.credits;
  }
  return cr === 0 ? null : Math.round((pts / cr) * 100) / 100;
}
