import { Button, Card, Sheet } from '@slate/ui';
import type { Row } from '@slate/core';
import { useState } from 'react';
import { useList } from '../../data/lists';
import { Grid } from '../../grid/Grid';
import './business.css';

const CLIENTS = 'business/clients.md';
const ENGAGEMENTS = 'business/engagements.md';

type Tab = 'clients' | 'engagements';

function fieldsOf(row: Row, columns: Array<{ key: string; label: string }>): Array<{ label: string; value: string }> {
  return columns.map((c) => ({ label: c.label, value: row[c.key] ?? '' }));
}

export default function BusinessSection() {
  const [tab, setTab] = useState<Tab>('clients');
  const [detail, setDetail] = useState<Row | null>(null);

  const clients = useList(CLIENTS);
  const engagements = useList(ENGAGEMENTS);
  const tasks = useList('tasks/tasks.md');

  const clientName = detail ? (detail['name'] ?? '') : '';
  const clientNameLower = clientName.toLowerCase();

  const clientEngagements = detail
    ? (engagements.doc?.rows ?? []).filter((r) => (r['client'] ?? '') === detail.id)
    : [];
  const linkedTasks = detail
    ? (tasks.doc?.rows ?? []).filter((r) => {
        const hay = `${r['title'] ?? ''} ${r['notes'] ?? ''}`.toLowerCase();
        return clientNameLower !== '' && hay.includes(clientNameLower);
      })
    : [];

  return (
    <div className="ls">
      <h1 className="ls-title">BUSINESS</h1>

      <div className="ls-tabs" role="tablist">
        <Button pressed={tab === 'clients'} onClick={() => setTab('clients')}>
          CLIENTS
        </Button>
        <Button pressed={tab === 'engagements'} onClick={() => setTab('engagements')}>
          ENGAGEMENTS
        </Button>
      </div>

      {tab === 'clients' ? (
        clients.doc ? (
          <Grid path={CLIENTS} doc={clients.doc} onOpenRow={setDetail} />
        ) : (
          <p className="ls-empty">{clients.loading ? 'LOADING…' : 'missing'}</p>
        )
      ) : engagements.doc ? (
        <Grid path={ENGAGEMENTS} doc={engagements.doc} />
      ) : (
        <p className="ls-empty">{engagements.loading ? 'LOADING…' : 'missing'}</p>
      )}

      <Sheet open={detail !== null} title={clientName || 'CLIENT'} onClose={() => setDetail(null)}>
        {detail ? (
          <div className="ls-sheet">
            <Card title="FIELDS">
              <dl className="ls-fields">
                {fieldsOf(detail, clients.doc?.schema.columns ?? []).map((f) => (
                  <div key={f.label} className="ls-fields__row">
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
            <Card title={`ENGAGEMENTS (${clientEngagements.length})`}>
              {clientEngagements.length ? (
                <ul className="ls-list">
                  {clientEngagements.map((e) => (
                    <li key={e.id} className="ls-list__item">
                      {e['title'] ?? ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ls-empty">None</p>
              )}
            </Card>
            <Card title={`TASKS (${linkedTasks.length})`}>
              {linkedTasks.length ? (
                <ul className="ls-list">
                  {linkedTasks.map((t) => (
                    <li key={t.id} className="ls-list__item">
                      {t['title'] ?? ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ls-empty">None</p>
              )}
            </Card>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
