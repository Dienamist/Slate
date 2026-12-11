import { Card, TextInput } from '@slate/ui';
import { useState } from 'react';
import { addRow, useList } from '../../data/lists';
import { Grid } from '../../grid/Grid';
import { parseQuickAdd } from './quickadd';
import './tasks.css';

const TASKS = 'tasks/tasks.md';

export default function TasksSection() {
  const tasks = useList(TASKS);
  const [input, setInput] = useState('');
  const parsed = parseQuickAdd(input);

  function save(): void {
    if (!parsed.title) return;
    void addRow(TASKS, {
      title: parsed.title,
      area: parsed.area ?? '',
      due: parsed.due ?? '',
      priority: parsed.priority ?? '',
      status: 'Todo',
    })
      .then(() => setInput(''))
      .catch(() => undefined);
  }

  return (
    <div className="ls">
      <h1 className="ls-title">TASKS</h1>

      <Card title="QUICK ADD">
        <TextInput
          label=""
          placeholder="call the printer tmrw 5pm #business !1"
          value={input}
          onChange={(e) => setInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            }
          }}
        />
        {(parsed.due || parsed.area || parsed.priority) && parsed.title ? (
          <div className="ls-chips">
            <span className="ls-chip ls-chip--title">{parsed.title}</span>
            {parsed.due ? <span className="ls-chip">due {parsed.due}</span> : null}
            {parsed.area ? <span className="ls-chip">{parsed.area}</span> : null}
            {parsed.priority ? <span className="ls-chip">{parsed.priority}</span> : null}
          </div>
        ) : null}
      </Card>

      {tasks.doc ? (
        <Grid path={TASKS} doc={tasks.doc} />
      ) : (
        <p className="ls-empty">{tasks.loading ? 'LOADING…' : 'missing'}</p>
      )}
    </div>
  );
}
