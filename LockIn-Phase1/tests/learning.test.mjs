import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initial, dayMetrics } from '../public/lockin/domain.mjs';
import { CATALOG, catalogItems, dueRevisions, learningProgress, revisionBudget, reviewStep, validResourceUrl } from '../public/lockin/learning.mjs';
import { applyLearning } from '../public/lockin/learning-store.mjs';

const today = '2026-12-23';
const problem = extra => ({ id: randomUUID(), expected: 0, subject: 'dsa', kind: 'problem', title: 'Two sum', group_name: 'Arrays & hashing', difficulty: 'Easy', status: 'completed', notes: 'Use a map', confidence: 3, minutes: 15, ...extra });
test('existing preview data upgrades without losing Phase 1 records; catalogs start at zero', () => {
  const data = initial();
  data.events.push({ title: 'Existing event' });
  const before = JSON.stringify(data);
  const learning = applyLearning(data, 'load', {}, today);
  assert.equal(JSON.stringify({ ...data, learning: undefined }), before);
  assert.equal(CATALOG.length, 63);
  assert.equal(new Set(CATALOG.map(row => row.topic_key)).size, 63);
  for (const subject of ['cs', 'design', 'stack']) {
    assert.ok(catalogItems(learning, subject).length);
    assert.equal(learningProgress(learning, subject).completed, 0);
  }
});
test('problem edits preserve revision cycles, optimistic versions reject retries and notes are retained', () => {
  const data = initial();
  const item = problem();
  applyLearning(data, 'item', item, today);
  const saved = data.learning.items[0];
  assert.equal(saved.next_review, '2026-12-24');
  assert.equal(saved.revision, 1);
  assert.throws(() => applyLearning(data, 'item', item, today), /changed/);
  applyLearning(data, 'item', { ...saved, expected: 1, notes: 'Improved approach' }, today);
  assert.equal(data.learning.items[0].next_review, '2026-12-24');
  assert.equal(data.learning.items[0].notes, 'Improved approach');
  assert.throws(() => applyLearning(data, 'item', { ...item, id: randomUUID(), title: '' }, today));
});
test('spaced repetition advances through 1, 3, 7, 14, 30 days; late reviews anchor on actual day', () => {
  let item = { next_review: '2026-12-24', review_stage: 0 };
  assert.throws(() => reviewStep(item, today), /not due/);
  for (const [date, expected] of [['2026-12-25','2026-12-28'],['2026-12-28','2027-01-04'],['2027-01-04','2027-01-18'],['2027-01-18','2027-02-17'],['2027-02-17',null]]) {
    item = { ...item, ...reviewStep(item, date) };
    assert.equal(item.next_review, expected);
  }
  assert.equal(item.review_stage, 5);
  assert.deepEqual(reviewStep({ next_review: today, review_stage: 4 }, today, true), { next_review: '2026-12-24', review_stage: 0, last_review: today });
});
test('Today suggestions fit subject budgets, exclude rest and completed blocks, and never log time', () => {
  const data = initial();
  applyLearning(data, 'item', problem({ minutes: 40, next_review: today }), today);
  applyLearning(data, 'item', problem({ minutes: 30, next_review: today }), today);
  const before = structuredClone(data);
  assert.equal(dueRevisions(data.learning, today).length, 2);
  const dsa = revisionBudget(data, today).find(row => row.subject === 'dsa');
  assert.equal(dsa.capacity, 60); assert.equal(dsa.used, 40); assert.equal(dsa.deferred, 1);
  assert.deepEqual(data, before);
  assert.equal(dayMetrics(data, today).done, 0);
  data.logs.push({ subject: 'dsa', date: today, seconds: 1800 });
  assert.equal(revisionBudget(data, today).find(row => row.subject === 'dsa').used, 30);
  data.days[today] = { rest: true };
  assert.ok(revisionBudget(data, today).every(row => row.used === 0 && row.capacity === 0));
});
test('roadmap checklist and resource edits persist with deletion, safety and stale-write protection', () => {
  const data = initial();
  const item = { ...catalogItems({}, 'cs')[0], id: randomUUID(), expected: 0, status: 'completed' };
  applyLearning(data, 'item', item, today);
  assert.equal(learningProgress(data.learning, 'cs').completed, 1);
  const bad = { ...catalogItems({}, 'cs')[1], id: randomUUID(), expected: 0, title: 'Forged topic' };
  assert.throws(() => applyLearning(data, 'item', bad, today), /roadmap/);
  const resource = { id: randomUUID(), expected: 0, subject: 'cs', title: 'Reference', url: 'https://example.com', notes: 'Read chapters 1–3' };
  applyLearning(data, 'resource', resource, today);
  assert.equal(data.learning.resources.length, 1);
  assert.throws(() => applyLearning(data, 'resource', resource, today), /changed/);
  for (const url of ['javascript:alert(1)', 'data:text/html,hi', 'https://user:pass@example.com', 'file:///tmp/file']) assert.equal(validResourceUrl(url), false);
  applyLearning(data, 'delete_resource', { id: resource.id, expected: 1 }, today);
  applyLearning(data, 'delete_item', { id: item.id, expected: 1 }, today);
  assert.equal(data.learning.resources.length, 0);
  assert.equal(learningProgress(data.learning, 'cs').completed, 0);
});
