import { gpa, gradeFor } from '@slate/core';
import { Button, Card } from '@slate/ui';
import type { Row } from '@slate/core';
import { useState } from 'react';
import { useList } from '../../data/lists';
import { Grid } from '../../grid/Grid';
import './school.css';

const COURSES = 'school/courses.md';
const DEADLINES = 'school/deadlines.md';

type Tab = 'courses' | 'deadlines' | 'grades';

interface CourseGrade {
  course: Row;
  percent: number | null;
  letter: string | null;
  gradedWeight: number;
  ungraded: Row[];
}

function number(v: string | undefined): number | null {
  if (v === undefined || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default function SchoolSection() {
  const [tab, setTab] = useState<Tab>('courses');
  const courses = useList(COURSES);
  const deadlines = useList(DEADLINES);

  const grades: CourseGrade[] = (courses.doc?.rows ?? []).map((course) => {
    const rows = (deadlines.doc?.rows ?? []).filter((d) => (d['course'] ?? '') === course.id);
    let weighted = 0;
    let gradedWeight = 0;
    const ungraded: Row[] = [];
    for (const d of rows) {
      if (d['status'] !== 'Graded') {
        ungraded.push(d);
        continue;
      }
      const score = number(d['score']);
      const out = number(d['out_of']);
      const weight = number(d['weight']);
      if (score === null || out === null || out <= 0) {
        ungraded.push(d);
        continue;
      }
      const w = weight ?? 0;
      weighted += (score / out) * w;
      gradedWeight += w;
    }
    const percent = gradedWeight > 0 ? (weighted / gradedWeight) * 100 : null;
    return { course, percent, letter: percent === null ? null : gradeFor(percent).letter, gradedWeight, ungraded };
  });

  const gradedCourses = grades.filter((g) => g.percent !== null);
  const projected = gpa(
    gradedCourses.map((g) => ({ percent: g.percent as number, credits: number(g.course['credits']) ?? 0 })),
  );

  return (
    <div className="ls">
      <h1 className="ls-title">SCHOOL</h1>

      <div className="ls-tabs" role="tablist">
        <Button pressed={tab === 'courses'} onClick={() => setTab('courses')}>
          COURSES
        </Button>
        <Button pressed={tab === 'deadlines'} onClick={() => setTab('deadlines')}>
          DEADLINES
        </Button>
        <Button pressed={tab === 'grades'} onClick={() => setTab('grades')}>
          GRADES
        </Button>
      </div>

      {tab === 'courses' ? (
        courses.doc ? (
          <Grid path={COURSES} doc={courses.doc} />
        ) : (
          <p className="ls-empty">{courses.loading ? 'LOADING…' : 'missing'}</p>
        )
      ) : tab === 'deadlines' ? (
        deadlines.doc ? (
          <Grid path={DEADLINES} doc={deadlines.doc} />
        ) : (
          <p className="ls-empty">{deadlines.loading ? 'LOADING…' : 'missing'}</p>
        )
      ) : (
        <div className="ls-grades">
          <Card title="PROJECTED GPA">
            <p className="ls-gpa">{projected === null ? '—' : projected.toFixed(2)}</p>
            <p className="ls-hint">
              From {gradedCourses.length} course{gradedCourses.length === 1 ? '' : 's'} with graded work.
            </p>
          </Card>
          {grades.map((g) => (
            <Card key={g.course.id} title={`${g.course['code'] ?? ''} — ${g.course['title'] ?? ''}`}>
              <div className="ls-grade-row">
                <span className="ls-grade-pct">{g.percent === null ? '—' : `${g.percent.toFixed(1)}%`}</span>
                <span className="ls-grade-letter">{g.letter ?? '—'}</span>
                <span className="ls-grade-credits">{(number(g.course['credits']) ?? 0)} cr</span>
              </div>
              {g.ungraded.length ? (
                <div className="ls-ungraded">
                  <p className="ls-ungraded__head">STILL UNGRADED ({g.ungraded.length})</p>
                  <ul className="ls-list">
                    {g.ungraded.map((d) => (
                      <li key={d.id} className="ls-list__item">
                        {d['title'] ?? ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="ls-hint">All graded.</p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
