import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { catalogItems, learningProgress, topicGroups, validateLearningItem } from '../public/lockin/learning.mjs';
import { applyLearning } from '../public/lockin/learning-store.mjs';

const custom = extra => ({ id: randomUUID(), expected: 0, subject: 'cs', kind: 'custom', topic_key: null, title: 'Paging and TLB', group_name: 'OS', difficulty: null,
  status: 'completed', confidence: 3, notes: 'Page tables, TLB misses', url: '', minutes: 15, next_review: null, ...extra });

test('custom topics validate per track and join the catalog and progress', () => {
  assert.deepEqual(topicGroups('design'), ['LLD', 'HLD', 'Design patterns', 'Case studies', 'Other']);
  validateLearningItem(custom());
  validateLearningItem(custom({ subject: 'stack', group_name: 'Other', url: 'https://example.com/notes' }));
  assert.throws(() => validateLearningItem(custom({ subject: 'dsa' })), /DSA entries must be problems/);
  assert.throws(() => validateLearningItem(custom({ topic_key: 'cs-0-0' })), /Invalid learning subject/);
  assert.throws(() => validateLearningItem(custom({ title: ' ' })), /title/);
  const data = { learning: { items: [], resources: [] }, logs: [], days: {}, gym: {} };
  const before = learningProgress(data.learning, 'cs');
  applyLearning(data, 'item', custom(), '2026-12-24');
  const rows = catalogItems(data.learning, 'cs');
  assert.equal(rows.at(-1).title, 'Paging and TLB');
  assert.equal(rows.at(-1).next_review, '2026-12-25');
  assert.deepEqual(learningProgress(data.learning, 'cs'), { total: before.total + 1, completed: 1, started: 1 });
  assert.equal(catalogItems(data.learning, 'design').length, catalogItems({ items: [] }, 'design').length);
});

test('custom topics migration keeps roadmap rules and stores custom topics through the RPC and restore', async () => {
  const db = new PGlite();
  const a = '11111111-1111-4111-8111-111111111111';
  const as = async id => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('set role authenticated'); };
  const rpc = async (action, payload = {}, name = 'lockin_learning_action') => (await db.query(`select public.${name}($1,$2::jsonb) as data`, [action, JSON.stringify(payload)])).rows[0].data;
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
    const dir = new URL('../supabase/migrations/', import.meta.url);
    const files = (await readdir(dir)).filter(name => name.endsWith('.sql')).sort();
    const target = '202612240001_custom_topics.sql';
    assert.ok(files.includes(target));
    for (const file of files.filter(name => name < target)) await db.exec(await readFile(new URL(file, dir), 'utf8'));
    await db.query('insert into auth.users(id) values($1)', [a]);
    await as(a);
    const roadmap = { id: randomUUID(), expected: 0, subject: 'cs', kind: 'topic', topic_key: 'cs-0-0', title: 'Processes and threads', group_name: 'OS', status: 'completed', confidence: 2, notes: '', minutes: 15 };
    await rpc('item', roadmap);
    await assert.rejects(() => rpc('item', custom()), /Choose a roadmap topic|check constraint/);
    await db.exec('reset role');
    await db.exec(await readFile(new URL(target, dir), 'utf8'));
    await as(a);
    const first = custom();
    await rpc('item', first);
    await rpc('item', { ...first, expected: 1, title: 'Paging, TLB and page faults', group_name: 'Other', status: 'in-progress' });
    const items = (await rpc('load')).items;
    const saved = items.find(row => row.id === first.id);
    assert.equal(saved.kind, 'custom'); assert.equal(saved.topic_key, null);
    assert.equal(saved.title, 'Paging, TLB and page faults'); assert.equal(saved.group_name, 'Other'); assert.equal(saved.revision, 2);
    assert.ok(items.some(row => row.topic_key === 'cs-0-0'), 'existing roadmap progress is kept');
    await assert.rejects(() => rpc('item', custom({ subject: 'dsa' })), /pattern|Invalid|check constraint/);
    await assert.rejects(() => rpc('item', custom({ topic_key: 'cs-0-1' })), /Invalid learning subject/);
    await assert.rejects(() => rpc('item', { ...roadmap, id: randomUUID(), kind: 'topic', topic_key: '', title: 'Made up' }), /roadmap topic/);
    await assert.rejects(() => rpc('item', { ...first, expected: 2, kind: 'topic', topic_key: 'cs-0-2' }), /identity cannot change/);
    const backup = await rpc('export', {}, 'lockin_backup_action');
    const preview = await rpc('preview', { mode: 'replace', backup }, 'lockin_backup_action');
    assert.ok(preview.sections.learning_items.file >= 2);
    await rpc('delete_item', { id: first.id, expected: 2 });
    assert.equal((await rpc('load')).items.some(row => row.id === first.id), false);
    await rpc('restore', { mode: 'replace', backup, confirmation: 'RESTORE' }, 'lockin_backup_action');
    const restored = (await rpc('load')).items.find(row => row.id === first.id);
    assert.equal(restored?.kind, 'custom');
    assert.equal(restored.title, 'Paging, TLB and page faults');
  } finally { await db.close(); }
});
