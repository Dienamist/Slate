import { describe, expect, it } from 'vitest';
import { gpa, gradeFor } from './grades';

describe('grade scale', () => {
  it.each([
    [100, 'A', 4], [86, 'A', 4], [85.9, 'A-', 3.67], [82, 'A-', 3.67], [81, 'B+', 3.33],
    [74, 'B', 3], [70, 'B-', 2.67], [66, 'C+', 2.33], [62, 'C', 2], [58, 'C-', 1.67],
    [54, 'D+', 1.33], [50, 'D', 1], [49.9, 'F', 0], [0, 'F', 0],
  ])('%s%% → %s', (pct, letter, points) => {
    expect(gradeFor(pct)).toMatchObject({ letter, points });
  });

  it('weights GPA by credits', () => {
    expect(gpa([{ percent: 90, credits: 3 }, { percent: 75, credits: 1 }])).toBe(3.75);
    expect(gpa([])).toBeNull();
  });
});
