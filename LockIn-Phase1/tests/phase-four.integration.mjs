import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { decodeBackup,encodeBackup } from '../public/lockin/backup.mjs';
import { dateKey,START,weekOf } from '../public/lockin/domain.mjs';

const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(url,'https://cgogafqgbrzrywcccykx.supabase.co');
const make=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const [anon,a,b]=[make(),make(),make()];
const active=[];
const fixture=randomUUID();
const date=dateKey()<START?START:dateKey();
let cleanup=false;
const backup=(client,action,payload={})=>client.rpc('lockin_backup_action',{action,payload});
const report=(client,action,payload={})=>client.rpc('lockin_reporting_action',{action,payload});
async function read(result) {
  const {data,error}=await result;
  if(error) throw Error('Hosted operation failed ('+error.code+').');
  return data;
}
const range={start:date,end:date,week:weekOf(date)};
async function remove() {
  await read(a.rpc('lockin_action',{action:'delete_log',payload:{id:fixture,date}}));
}
try {
  assert.equal((await backup(anon,'export')).error?.code,'42501');
  assert.equal((await report(anon,'load',range)).error?.code,'42501');
  console.log('PASS anonymous export and reporting denied');
  for(const [client,suffix] of [[a,'A'],[b,'B']]){
    const result=await client.auth.signInWithPassword({
      email:process.env['LOCKIN_TEST_EMAIL_'+suffix],password:process.env['LOCKIN_TEST_PASSWORD_'+suffix]
    });
    if(result.error) throw Error('Test account '+suffix+' login failed ('+result.error.code+').');
    active.push(client);
    assert.ifError((await client.auth.refreshSession()).error);
  }
  const baseline=await read(backup(a,'export'));
  const other=await read(backup(b,'export'));
  assert.notEqual(baseline.owner,other.owner);
  for(const [c,owner] of [[a,other.owner],[b,baseline.owner]]) {
    assert.deepEqual(await read(c.from('lockin_weekly_reviews').select('week').eq('owner',owner)),[]);
    assert.equal((await c.from('lockin_weekly_reviews').delete().eq('owner',owner)).error?.code,'42501');
  }
  assert.equal((await backup(b,'preview',{backup:baseline,mode:'merge'})).error?.code,'P0001');
  console.log('PASS authenticated review RLS, denied direct writes and cross-account backup rejection');
  const imported={...baseline,rows:Object.fromEntries(Object.keys(baseline.rows).map(key=>[key,[]]))};
  imported.rows.profiles=baseline.rows.profiles;
  imported.rows.logs=[{owner:baseline.owner,id:fixture,date,subject:'dsa',seconds:1859,source:'manual',mission_date:null,mission_key:null,
    note:'Disposable analytics verification fixture',created_at:new Date().toISOString()}];
  const decoded=decodeBackup(encodeBackup(imported,'csv'),'csv');
  const snapshot=await read(report(a,'load',range));
  assert.equal((await read(backup(a,'preview',{backup:decoded,mode:'merge'}))).sections.logs.written,1);
  assert.deepEqual(await read(backup(a,'export')),baseline);
  cleanup=true;
  assert.equal((await read(backup(a,'restore',{backup:decoded,mode:'merge'}))).sections.logs.written,1);
  assert.equal((await read(backup(a,'restore',{backup:decoded,mode:'merge'}))).sections.logs.written,0);
  const observed=await read(report(a,'load',range));
  const sum=payload=>payload.logs.reduce((total,row)=>total+row.seconds,0);
  assert.equal(sum(observed)-sum(snapshot),1859);
  assert.ok(!(await read(report(b,'load',range))).logs.some(row=>row.id===fixture));
  console.log('PASS validated CSV merge, idempotent replay and exact recorded analytics with owner isolation');
  const origin='http://127.0.0.1:3003';
  const post=(body,cookie='')=>fetch(origin+'/api/lockin',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)});
  for(const suffix of ['A','B']){
    const login=await post({action:'login',email:process.env['LOCKIN_TEST_EMAIL_'+suffix],password:process.env['LOCKIN_TEST_PASSWORD_'+suffix]});
    assert.equal(login.status,200);
    const cookie=login.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
    try {
      const response=await post({action:'reporting_load',...range},cookie);
      assert.equal(response.status,200);
      assert.equal((await response.json()).logs.some(row=>row.id===fixture),suffix==='A');
      const exported=await post({action:'backup_export'},cookie);
      assert.equal(exported.status,200);
      assert.match(exported.headers.get('cache-control'),/no-store/);
      assert.equal((await exported.json()).owner,suffix==='A'?baseline.owner:other.owner);
    } finally {assert.equal((await post({action:'logout'},cookie)).status,200);}
  }
  console.log('PASS production cookie API returns private reports and backups for both owners');
  await remove();
  cleanup=false;
  assert.deepEqual(await read(backup(a,'export')),baseline);
  assert.deepEqual(await read(backup(b,'export')),other);
  const dryRun=await read(backup(a,'preview',{backup:baseline,mode:'replace'}));
  assert.equal(dryRun.sections.profiles.written,1);
  assert.deepEqual(await read(backup(a,'export')),baseline);
  console.log('PASS cleanup and replace preview preserve both existing workspaces');
} finally {
  if(cleanup) await remove();
  for(const client of active) assert.ifError((await client.auth.signOut({scope:'local'})).error);
}
