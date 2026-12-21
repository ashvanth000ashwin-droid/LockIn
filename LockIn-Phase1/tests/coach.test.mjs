import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { coachMarkdown } from '../public/lockin/coach-markdown.mjs';
import { groqDeltas,providerMessages } from '../lib/groq-stream.mjs';

test('coach renders bounded Markdown and escapes script, HTML and unsafe links',()=>{
  const html=coachMarkdown('## Topic\n**Bold** and `inline`\n- list\n```html\n<script>alert(1)</script>\n```\n[bad](javascript:alert)\n[ok](https://example.com)');
  assert.match(html,/<h3>Topic<\/h3>/);
  assert.match(html,/<strong>Bold<\/strong>/);
  assert.match(html,/<pre><code>&lt;script&gt;/);
  assert.match(html,/<a href="https:\/\/example.com\//);
  assert.doesNotMatch(html,/<script|href="javascript:/);
});

test('Groq stream forwards only answer text and detects incomplete streams',async()=>{
  const encoder=new TextEncoder();
  const payload=encoder.encode('data: {"choices":[{"delta":{"reasoning":"private","content":"Café"}}]}\r\n\r\ndata: [DONE]\n\n');
  const body=new ReadableStream({start(c){for(const byte of payload)c.enqueue(Uint8Array.of(byte));c.close();}});
  let output='';
  for await(const delta of groqDeltas(body))output+=delta;
  assert.equal(output,'Café');
  const incomplete=new ReadableStream({start(c){c.enqueue(encoder.encode('data: {"choices":[]}\n'));c.close();}});
  await assert.rejects(async()=>{for await(const _ of groqDeltas(incomplete)){}},/before completing/);
  const messages=providerMessages(Array.from({length:20},()=>({role:'assistant',content:'x'.repeat(2000)})),'next',{title:'example@example.test https://example.test'});
  assert.equal(messages.length,11);
  assert.doesNotMatch(messages[1].content,/example\.test/);
  assert.equal(messages[2].content.length,1600);
});

test('additive AI migration preserves base data and guards context, chat ownership and quotas',async()=>{
  const db=new PGlite();
  const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222';
  const as=async uid=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');};
  const query=async(sql,args=[]) => (await db.query(sql,args)).rows[0]?.data;
  const rpc=(action,payload={})=>query('select public.lockin_ai_action($1,$2::jsonb) as data',[action,JSON.stringify(payload)]);
  const context=()=>query('select public.lockin_ai_context() as data');
  try{
    await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to anon,authenticated;");
    const migrations=new URL('../supabase/migrations/',import.meta.url);
    const files=(await readdir(migrations)).filter(name=>name.endsWith('.sql')).sort();
    for(const file of files.slice(0,-1)) await db.exec(await readFile(new URL(file,migrations),'utf8'));
    await db.query('insert into auth.users values($1,$2),($3,$4)',[a,'first-private@example.test',b,'second-private@example.test']);
    await as(a);
    const backup=()=>query("select public.lockin_backup_action('export','{}') as data");
    const rpcCore=(action,payload)=>query('select public.lockin_action($1,$2::jsonb) as data',[action,JSON.stringify(payload)]);
    const before=await backup();
    await db.exec('reset role');
    await db.exec(await readFile(new URL(files.at(-1),migrations),'utf8'));
    assert.equal(await query("select relrowsecurity as data from pg_class where oid='lockin_private.ai_usage'::regclass"),true);
    await as(a);
    await assert.rejects(()=>db.query('select * from lockin_private.ai_usage'),{code:'42501'});
    assert.deepEqual(await backup(),before);
    const day=(await context()).date;
    await rpcCore('event',{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',date:day,title:'private calendar title',notes:'private calendar note',kind:'Exam',start:480,minutes:30});
    const study=await context();
    assert.ok(study.roadmap.length>50);
    assert.equal(study.upcoming_commitments[0].kind,'Exam');
    assert.doesNotMatch(JSON.stringify(study),/private calendar|example\.test|11111111/);
    const {id:conversation}=await rpc('create');
    await rpc('rename',{conversation,title:'Graphs'});
    const {reply,history}=await rpc('begin',{conversation,content:'Explain BFS'});
    assert.deepEqual(history,[]);
    await assert.rejects(()=>rpc('begin',{conversation,content:'Overlapping prompt'}),{code:'LK409'});
    await as(b);
    assert.deepEqual((await context()).upcoming_commitments,[]);
    assert.deepEqual((await rpc('list')).conversations,[]);
    assert.deepEqual((await db.query('select * from public.lockin_ai_messages')).rows,[]);
    for(const action of ['messages','rename','delete','begin','finish']) await assert.rejects(()=>rpc(action,{conversation,reply}),{code:'LK404'});
    await assert.rejects(()=>db.exec('delete from public.lockin_ai_messages'),/permission denied/);
    await as(a);
    await rpc('finish',{conversation,reply,content:'BFS uses a queue.',complete:true});
    assert.deepEqual((await rpc('messages',{conversation})).messages.map(row=>row.role),['user','assistant']);
    for(let i=0;i<2;i++){
      const next=await rpc('begin',{conversation,content:'More'});
      assert.ok(next.history.length>=2);
      await rpc('finish',{conversation,reply:next.reply,content:'',complete:false});
    }
    await rpc('delete',{conversation});
    const newChat=await rpc('create');
    await assert.rejects(()=>rpc('begin',{conversation:newChat.id,content:'Quota still applies'}),{code:'LK429'});
    await db.exec('reset role');
    await db.query("insert into lockin_private.ai_usage(owner,requested_at) select $1,now()-interval '2 hours' from generate_series(1,15)",[a]);
    await as(a);
    await assert.rejects(()=>rpc('begin',{conversation:newChat.id,content:'Daily quota test'}),{code:'LK430'});
    await db.exec('reset role');
    await db.query("insert into lockin_private.ai_usage(owner,requested_at) select $1,now()-interval '2 hours' from generate_series(1,60)",[a]);
    await as(b);
    const secondChat=await rpc('create');
    await assert.rejects(()=>rpc('begin',{conversation:secondChat.id,content:'Shared quota test'}),{code:'LK430'});
    await db.exec('reset role; set role anon');
    await assert.rejects(()=>rpc('list'),{code:'42501'});
    await assert.rejects(()=>context(),{code:'42501'});
  }finally{await db.close();}
});
