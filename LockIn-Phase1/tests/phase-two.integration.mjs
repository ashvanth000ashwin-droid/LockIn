import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { CATALOG } from '../public/lockin/learning.mjs';
import { addDays, dateKey } from '../public/lockin/domain.mjs';

assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, 'https://cgogafqgbrzrywcccykx.supabase.co', 'Use only LockIn-test');
const make = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession:false, autoRefreshToken:false } });
const anon=make(), a=make(), b=make();
const today=dateKey();
const fixtures=[];
const clients=[];
let count=0;
async function check(label, fn) { await fn(); count++; console.log('PASS '+label); }
async function rpc(c, action, payload={}, name='lockin_learning_action') {
  const result=await c.rpc(name,{action,payload});
  if(result.error) throw Error(`${action} failed (${result.error.code})`);
  return result.data;
}
async function rejected(c, action, payload) {
  const result=await c.rpc('lockin_learning_action',{action,payload});
  assert.ok(result.error, 'Expected guarded RPC rejection');
}
const load=c=>rpc(c,'load');
const remember=(c,type,id)=>{fixtures.push([c,type,id]);return id;};
try {
  await check('Phase 2 anonymous RPC and table access denied',async()=>{
    const result=await anon.rpc('lockin_learning_action',{action:'load',payload:{}});
    assert.ok(result.error);
    for(const table of ['lockin_learning_items','lockin_resources','lockin_learning_catalog']) {
      const read=await anon.from(table).select('*');
      assert.ok(read.error || read.data.length===0);
    }
  });
  for(const [c,suffix] of [[a,'A'],[b,'B']]) {
    await check(`Phase 2 account ${suffix} authenticates and refreshes`,async()=>{
      const email=process.env[`LOCKIN_TEST_EMAIL_${suffix}`],password=process.env[`LOCKIN_TEST_PASSWORD_${suffix}`];
      assert.ok(email && password, 'Missing local test account configuration');
      const result=await c.auth.signInWithPassword({email,password});
      if(result.error) throw Error(`Account ${suffix} login failed (${result.error.code})`);
      clients.push(c);
      const refreshed=await c.auth.refreshSession(); assert.ifError(refreshed.error);
    });
  }
  const ownerA=(await a.auth.getUser()).data.user.id,ownerB=(await b.auth.getUser()).data.user.id;
  assert.notEqual(ownerA,ownerB);
  const phaseOneA=await rpc(a,'load',{},'lockin_action'),phaseOneB=await rpc(b,'load',{},'lockin_action');
  const baselineA=await load(a), baselineB=await load(b);
  await check('hosted roadmap catalog matches the shipped 63-topic roadmap',async()=>{
    const result=await a.from('lockin_learning_catalog').select('*');assert.ifError(result.error);
    assert.equal(result.data.length,CATALOG.length);
    for(const row of CATALOG) assert.deepEqual(result.data.find(item=>item.topic_key===row.topic_key),row);
  });
  const id=remember(a,'item',randomUUID());
  const problem={id,expected:0,subject:'dsa',kind:'problem',title:'Phase 2 isolated fixture',group_name:'Graphs',difficulty:'Medium',status:'completed',confidence:3,notes:'BFS approach',minutes:15,next_review:addDays(today,-1)};
  const resourceId=remember(a,'resource',randomUUID());
  const resource={id:resourceId,expected:0,subject:'design',title:'Phase 2 reference fixture',url:'https://example.com/reference',notes:'Fixture notes'};
  await check('problem and vault records persist through owner-scoped RPC',async()=>{
    await rpc(a,'item',problem);await rpc(a,'resource',resource);
    const data=await load(a);
    assert.equal(data.items.find(row=>row.id===id).notes,'BFS approach');
    assert.equal(data.resources.find(row=>row.id===resourceId).url,resource.url);
  });
  await check('all Phase 2 direct insert, update and delete operations are denied',async()=>{
    for(const c of [a,b]) for(const table of ['lockin_learning_items','lockin_resources']) {
      const result=await c.from(table).delete().eq('id',id);assert.equal(result.error?.code,'42501');
      const update=await c.from(table).update({title:'Denied'}).eq('id',id);assert.equal(update.error?.code,'42501');
      const insert=await c.from(table).insert({owner:ownerA,id:randomUUID()});assert.equal(insert.error?.code,'42501');
    }
    const result=await a.from('lockin_learning_catalog').update({title:'Denied'}).eq('topic_key',CATALOG[0].topic_key);assert.equal(result.error?.code,'42501');
  });
  await check('both accounts cannot read the other owner learning or vault rows',async()=>{
    for(const [c,foreign] of [[a,ownerB],[b,ownerA]]) for(const table of ['lockin_learning_items','lockin_resources']) {
      const result=await c.from(table).select('*').eq('owner',foreign);assert.ifError(result.error);assert.equal(result.data.length,0);
    }
    assert.ok(!(await load(b)).items.some(row=>row.id===id));
  });
  await check('foreign IDs and forged owner fields cannot update/delete another user records',async()=>{
    await rejected(b,'item',{...problem,expected:1});
    await rejected(b,'delete_item',{id,expected:1});
    await rejected(b,'review',{id,expected:1});
    await rejected(b,'delete_resource',{id:resourceId,expected:1});
    remember(b,'item',id);
    await rpc(b,'item',{...problem,owner:ownerA,title:'Second owner fixture'});
    assert.equal((await load(a)).items.find(row=>row.id===id).title,problem.title);
    assert.equal((await load(b)).items.find(row=>row.id===id).title,'Second owner fixture');
  });
  await check('server rejects unsafe URLs, forged topics, invalid confidence and stale saves',async()=>{
    await rejected(a,'resource',{...resource,id:randomUUID(),url:'javascript:alert(1)'});
    await rejected(a,'resource',{...resource,id:remember(a,'resource',randomUUID()),url:'https://user:password@example.com'});
    await rejected(a,'item',{...problem,id:randomUUID(),confidence:6});
    await rejected(a,'item',{...CATALOG[0],id:randomUUID(),expected:0,title:'Forged',status:'completed',confidence:3,minutes:15});
    await rejected(a,'item',problem);
    await rejected(a,'unsupported',{});
  });
  await check('due review advances to 3 days, records actual date, and duplicate retry is rejected',async()=>{
    await rpc(a,'review',{id,expected:1});
    const row=(await load(a)).items.find(row=>row.id===id);
    assert.equal(row.review_stage,1);assert.equal(row.next_review,addDays(today,3));assert.equal(row.last_review,today);
    await rejected(a,'review',{id,expected:1});
    await rejected(a,'review',{id,expected:2});
  });
  await check('simultaneous stale edits accept only one mutation',async()=>{
    const row=(await load(a)).items.find(row=>row.id===id);
    const payload={...row,expected:row.revision};
    const results=await Promise.all(['Race one','Race two'].map(notes=>a.rpc('lockin_learning_action',{action:'item',payload:{...payload,notes}})));
    assert.equal(results.filter(result=>!result.error).length,1);
    assert.equal(results.filter(result=>!!result.error).length,1);
  });
  // Avoid changing any pre-existing checklist progress in these accounts.
  const topic=CATALOG.find(row=>!baselineA.items.some(item=>item.topic_key===row.topic_key));
  assert.ok(topic,'Use disposable accounts with an untouched roadmap topic');
  const topicId=remember(a,'item',randomUUID());
  await check('roadmap confidence, notes and completion schedule a one-day revision',async()=>{
    await rpc(a,'item',{...topic,id:topicId,expected:0,status:'completed',confidence:4,notes:'Explain this clearly',minutes:10});
    const row=(await load(a)).items.find(row=>row.id===topicId);
    assert.equal(row.confidence,4);assert.equal(row.next_review,addDays(today,1));assert.equal(row.review_stage,0);
  });
  for(const [c,suffix] of [[a,'A'],[b,'B']]) {
    await check(`production Phase 2 API account ${suffix} authenticates and returns only its own records`,async()=>{
      const origin='http://127.0.0.1:3001';
      const post=(body,cookie='')=>fetch(origin+'/api/lockin',{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
      const login=await post({action:'login',email:process.env[`LOCKIN_TEST_EMAIL_${suffix}`],password:process.env[`LOCKIN_TEST_PASSWORD_${suffix}`]});
      assert.equal(login.status,200);assert.equal((await login.json()).signedIn,true);
      const cookie=login.headers.getSetCookie().map(row=>row.split(';')[0]).join('; ');
      try {
        const result=await post({action:'learning_load'},cookie);assert.equal(result.status,200);
        const data=await result.json();const fixture=data.items.find(row=>row.id===id);
        assert.equal(fixture?.title,suffix==='A'?problem.title:'Second owner fixture');
        const page=await fetch(origin,{headers:{cookie}});assert.equal(page.status,200);
        assert.ok((await page.text()).includes('data-configured="true"'));
      } finally { const logout=await post({action:'logout'},cookie);assert.equal(logout.status,200); }
    });
  }
  await check('Phase 1 data snapshots unchanged for both users',async()=>{
    assert.deepEqual(await rpc(a,'load',{},'lockin_action'),phaseOneA);
    assert.deepEqual(await rpc(b,'load',{},'lockin_action'),phaseOneB);
  });
  // Record baselines for final cleanup verification without printing user content.
  a.fixtureBaseline=baselineA;b.fixtureBaseline=baselineB;
} finally {
  for(const [c,type,id] of fixtures.reverse()) {
    const data=await load(c);
    const row=data[type==='resource'?'resources':'items'].find(row=>row.id===id);
    if(row) await rpc(c,type==='resource'?'delete_resource':'delete_item',{id,expected:row.revision});
  }
  for(const c of clients) {
    if(c.fixtureBaseline) {
      const now=await load(c);assert.deepEqual(now,c.fixtureBaseline);
    }
    const result=await c.auth.signOut({scope:'local'});assert.ifError(result.error);
  }
  console.log('PASS Phase 2 fixture cleanup and sign-out; pre-existing learning data preserved');
}
console.log(`Completed ${count+1} Phase 2 live integration checks.`);
