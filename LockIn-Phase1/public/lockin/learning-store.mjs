import { emptyLearning, validateLearningItem, validateResource, reviewStep } from './learning.mjs';
import { addDays } from './domain.mjs';

export function applyLearning(data, action, args, today) {
  const learning = data.learning ??= emptyLearning();
  if (action === 'load') return learning;
  if (!['item', 'delete_item', 'review', 'resource', 'delete_resource'].includes(action)) throw Error('Unsupported learning action.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(args.id ?? '') || !Number.isInteger(args.expected) || args.expected < 0) throw Error('Reload and try again.');
  const rows = action.includes('resource') ? learning.resources : learning.items;
  const old = rows.find(row => row.id === args.id);
  if ((old?.revision ?? 0) !== args.expected || (!old && ['review', 'delete_item', 'delete_resource'].includes(action))) throw Error('Progress changed. Reload and try again.');
  let row;
  if (action === 'item') {
    validateLearningItem(args);
    if (old && (old.subject !== args.subject || old.kind !== args.kind || (old.topic_key ?? null) !== (args.topic_key ?? null))) throw Error('The learning item identity cannot change.');
    if (args.topic_key && rows.some(item => item.id !== args.id && item.topic_key === args.topic_key)) throw Error('This topic already exists. Reload and try again.');
    const completing = args.status === 'completed' && old?.status !== 'completed';
    const next_review = args.next_review || (completing ? addDays(today, 1) : null);
    row = {
      id: args.id, subject: args.subject, kind: args.kind, topic_key: args.topic_key || null,
      title: args.title.trim(), group_name: args.group_name.trim(), difficulty: args.difficulty || null,
      status: args.status, confidence: args.confidence, notes: args.notes ?? '', url: args.url ?? '', minutes: args.minutes,
      next_review, review_stage: completing || next_review !== (old?.next_review ?? null) ? 0 : old?.review_stage ?? 0,
      last_review: old?.last_review ?? null,
    };
  } else if (action === 'resource') {
    validateResource(args);
    row = { id: args.id, subject: args.subject, title: args.title.trim(), url: args.url, notes: args.notes ?? '' };
  } else if (action === 'review') row = { ...old, ...reviewStep(old, today, args.again) };
  else rows.splice(rows.indexOf(old), 1);
  if (row) {
    row.revision = args.expected + 1;
    row.updated_at = new Date().toISOString();
    if (old) rows.splice(rows.indexOf(old), 1, row);
    else rows.push(row);
  }
  return { ok: true };
}
