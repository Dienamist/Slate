import type { ListDoc, Row } from '@slate/core';
import { newList } from '@slate/core';

/**
 * Build a synthetic 2,000-row list for the manual performance check (WP-07 §perf).
 * Uses the same schema shape as `business/clients.md` so it exercises text, select,
 * currency, date, phone and email cells plus a pinned first column.
 */
export function makePerfList(rows = 2000): ListDoc {
  const doc = newList({
    title: 'Perf check',
    columns: [
      { key: 'name', label: 'Name', type: 'text', width: 220, pinned: true },
      { key: 'company', label: 'Company', type: 'text' },
      { key: 'stage', label: 'Stage', type: 'select', options: ['Lead', 'Talking', 'Proposal', 'Active', 'Paused', 'Done'] },
      { key: 'value', label: 'Value', type: 'currency', currency: 'PKR' },
      { key: 'next', label: 'Next step', type: 'text' },
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'phone', label: 'Phone', type: 'phone' },
      { key: 'email', label: 'Email', type: 'email' },
    ],
    views: [],
  });
  const stages = ['Lead', 'Talking', 'Proposal', 'Active', 'Paused', 'Done'];
  doc.rows = Array.from({ length: rows }, (_, i): Row => {
    const n = i + 1;
    return {
      id: `r${n}`,
      name: `Client ${n}`,
      company: `Acme ${n}`,
      stage: stages[i % stages.length] ?? 'Lead',
      value: String(n * 1000),
      next: `Follow up item ${n}`,
      due: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`,
      phone: `+92 300 ${String(n).padStart(7, '0')}`,
      email: `client${n}@example.com`,
    };
  });
  return doc;
}
