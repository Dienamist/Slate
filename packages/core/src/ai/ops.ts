import { z } from 'zod';

/**
 * Proposed operations (SPEC §8.2). The AI only ever proposes; the owner accepts, edits or rejects
 * each card, and accepted ops run through `applyOps`, the same list mutations the UI uses.
 * `from` lists the capture numbers (as numbered in the prompt) an op came from, so accepting it
 * marks those captures sorted.
 */
const cell = z.union([z.string(), z.number(), z.boolean()]).transform((v) => String(v).trim());
const values = z.record(z.string().max(64), cell);
const confidence = z.number().min(0).max(1).catch(0.5);
const why = z.string().max(600).catch('');
const from = z.array(z.number().int().min(1)).max(50).catch([]);
const listPath = z.string().regex(/^(business|school|tasks)\/[a-z0-9][a-z0-9-]*\.md$/, 'list must be one of the listed files');

export const AddRowOp = z.object({ op: z.literal('add_row'), list: listPath, values, confidence, why, from });
export const UpdateRowOp = z.object({
  op: z.literal('update_row'),
  list: listPath,
  id: z.string().regex(/^[a-z0-9]{2,12}$/),
  set: values,
  confidence,
  why,
  from,
});
export const AddTaskOp = z.object({ op: z.literal('add_task'), values, confidence, why, from });
export const AppendNoteOp = z.object({
  op: z.literal('append_note'),
  path: z.string().regex(/^notes\/[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*\.md$/, 'notes path like notes/ideas.md'),
  markdown: z.string().min(1).max(20_000),
  confidence,
  why,
  from,
});
export const SuggestSignalOp = z.object({ op: z.literal('suggest_signal'), text: z.string().min(1).max(200), why, from });
export const AskOp = z.object({ op: z.literal('ask'), question: z.string().min(1).max(400), from });

export const Op = z.discriminatedUnion('op', [AddRowOp, UpdateRowOp, AddTaskOp, AppendNoteOp, SuggestSignalOp, AskOp]);
export type Op = z.infer<typeof Op>;
export type OpKind = Op['op'];

export const OpsResponse = z.object({ ops: z.array(Op).max(60) });
export type OpsResponse = z.infer<typeof OpsResponse>;

/** Ops that change files (the rest are shown, not applied). */
export function isWriteOp(op: Op): op is Extract<Op, { op: 'add_row' | 'update_row' | 'add_task' | 'append_note' }> {
  return op.op === 'add_row' || op.op === 'update_row' || op.op === 'add_task' || op.op === 'append_note';
}

export function opConfidence(op: Op): number | null {
  return 'confidence' in op ? op.confidence : null;
}
