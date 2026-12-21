import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { addDays,dateKey,START,timeline } from '../public/lockin/domain.mjs';
import { blockers,proposeDay } from '../public/lockin/planner.mjs';

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(url,'https://cgogafqgbrzrywcccykx.supabase.co');
const make=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const anon=make(),a=make(),b=make();
const rpc=(client,action,payload={})=>client.rpc('lockin_planner_action',{action,payload});
async function read(result) {
  const {data,error}=await result;
  if (error) throw Error('Integration RPC failed: '+error.code+' '+error.message);
  return data;
}
const core=(client,date)=>read(client.rpc('lockin_action',{action:'load',payload:{date}}));
const learning=client=>read(client.rpc('lockin_learning_action',{action:'load'}));
const today=dateKey();
const id=randomUUID();
const active=[];
let date,created=false;
try {
  assert.equal((await rpc(anon,'load')).error?.code,'42501');
  console.log('PASS anonymous planner access denied');
  for (const [client,suffix] of [[a,'A'],[b,'B']]) {
    const result=await client.auth.signInWithPassword({email:process.env['LOCKIN_TEST_EMAIL_'+suffix],password:process.env['LOCKIN_TEST_PASSWORD_'+suffix]});
    if (result.error) throw Error('Account '+suffix+' login failed: '+result.error.code);
    active.push(client);
    assert.ifError((await client.auth.refreshSession()).error);
  }
  const ownerA=(await a.auth.getUser()).data.user.id;
  const ownerB=(await b.auth.getUser()).data.user.id;
  assert.notEqual(ownerA,ownerB);
  console.log('PASS distinct users authenticate and refresh');
  const missingFocus=await rpc(b,'focus_edit',{id:randomUUID(),date:today,seconds:25,note:'Missing fixture'});
  assert.equal(missingFocus.error?.code,'P0001');
  assert.equal(missingFocus.error?.message,'Focus entry was not found.');
  console.log('PASS hosted focus edit handles an absent or inaccessible entry');
  const before=await read(rpc(a,'load'));
  const other=await read(rpc(b,'load'));
  const learnBefore=await learning(a);
  date=addDays(today>START?today:START,6);
  let base=await core(a,date);
  for(let i=0;i<30;i++) {
    if(!before.plans.some(row=>row.date===date) && !before.moves.some(row=>row.date===date) &&
      !base.days[date]?.rest && !base.overrides.some(row=>row.date===date) &&
      !blockers({...base,planner:before},date).length) break;
    date=addDays(date,1);base=await core(a,date);
  }
  assert.ok(!before.plans.some(row=>row.date===date));
  const rows=timeline({...base,planner:before},date);
  const settings={mode:'exam',budget:150,dsa:15,cs:15,from:0,to:1440,
    examKey:'exam-'+id,title:'Integration exam preparation',subject:'cs',examMinutes:25};
  const proposal=proposeDay(rows,[],settings);
  assert.deepEqual(proposal.shortage,[]);
  await read(rpc(a,'plans',{mode:'exam',key:id,plans:[{date,rows:proposal.rows,removed:proposal.removed,settings}]}));
  created=true;
  assert.ok((await read(rpc(a,'load'))).plans.some(row=>row.key===id));
  await read(rpc(b,'clear',{mode:'exam',key:id,date}));
  assert.ok((await read(rpc(a,'load'))).plans.some(row=>row.key===id));
  assert.deepEqual(await read(rpc(b,'load')),other);
  console.log('PASS plan persists and a foreign RPC cannot read or clear it');
  for (const [client,foreign] of [[a,ownerB],[b,ownerA]]) {
    assert.deepEqual(await read(client.from('lockin_planner').select('key').eq('owner',foreign)),[]);
    assert.equal((await client.from('lockin_planner').delete().eq('key',id)).error?.code,'42501');
    assert.equal((await client.from('lockin_planner').insert({owner:ownerA,date,key:id,mode:'exam',body:{}})).error?.code,'42501');
    assert.equal((await client.from('lockin_planner').update({body:{}}).eq('key',id)).error?.code,'42501');
  }
  console.log('PASS planner RLS and denied direct writes for both accounts');
  const origin=process.env.LOCKIN_PHASE3_ORIGIN??'http://127.0.0.1:3003';
  assert.equal(origin,'http://127.0.0.1:3003');
  const post=(body,cookie='')=>fetch(origin+'/api/lockin',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)});
  for (const suffix of ['A','B']) {
    const login=await post({action:'login',email:process.env['LOCKIN_TEST_EMAIL_'+suffix],password:process.env['LOCKIN_TEST_PASSWORD_'+suffix]});
    assert.equal(login.status,200);
    const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
    try {
      const response=await post({action:'planner_load'},cookie);
      assert.equal(response.status,200);
      assert.equal((await response.json()).plans.some(row=>row.key===id),suffix==='A');
    } finally { assert.equal((await post({action:'logout'},cookie)).status,200); }
  }
  console.log('PASS production cookie API returns the correct planner for both users');
  await read(rpc(a,'clear',{mode:'exam',key:id,date}));
  created=false;
  assert.deepEqual(await read(rpc(a,'load')),before);
  assert.deepEqual(await core(a,date),base);
  assert.deepEqual(await learning(a),learnBefore);
  console.log('PASS fixture removed and existing planner, Phase 1 and Phase 2 data preserved');
} finally {
  if(created) await read(rpc(a,'clear',{mode:'exam',key:id,date}));
  for(const client of active) assert.ifError((await client.auth.signOut({scope:'local'})).error);
}
