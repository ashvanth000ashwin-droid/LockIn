import { test,expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { dateKey,START } from '../public/lockin/domain.mjs';

const testUrl='https://cgogafqgbrzrywcccykx.supabase.co';
const loginPayload=label=>({email:process.env['LOCKIN_TEST_EMAIL_'+label],password:process.env['LOCKIN_TEST_PASSWORD_'+label]});
const day=dateKey();

async function result(request, name) {
  const {data,error}=await request;
  if(error) throw Error(name+' failed ('+error.code+').');
  return data;
}

test('AI release: real Groq stream, study data, persistence, RLS, quota and mobile',async({page,browser,context,baseURL})=>{
  expect(process.env.NEXT_PUBLIC_SUPABASE_URL).toBe(testUrl);
  if(!process.env.GROQ_API_KEY?.trim()) throw Error('GROQ_API_KEY is required locally for the release test.');
  const make=()=>createClient(testUrl,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const a=make(),b=make();
  const active=[];
  const fixture=randomUUID();
  const title='AI release verification '+fixture.slice(0,8);
  let chat,fixtureWritten=false,baseline,otherBaseline,otherBrowser;
  const rpc=(c,action,payload={})=>c.rpc('lockin_ai_action',{action,payload});
  const exportData=c=>result(c.rpc('lockin_backup_action',{action:'export'}),'Workspace snapshot');
  const list=c=>result(rpc(c,'list'),'Conversation list');
  const post=(ctx,path,data)=>ctx.request.post(path,{headers:{origin:baseURL},data});
  try{
    for(const [client,label] of [[a,'A'],[b,'B']]){
      await result(client.auth.signInWithPassword(loginPayload(label)),'Supabase sign-in '+label);
      active.push(client);
      await result(client.rpc('lockin_action',{action:'load',payload:{date:day<START?START:day}}),'Establish normal Today baseline');
    }
    baseline=await exportData(a);
    otherBaseline=await exportData(b);
    expect(baseline.owner!==otherBaseline.owner).toBe(true);
    const existingA=await list(a);
    const existingB=await list(b);
    const summaryBefore=await result(a.rpc('lockin_ai_context'),'Study context before fixture');
    const summaryBeforeB=await result(b.rpc('lockin_ai_context'),'Second account study context baseline');
    const secondsForToday=summary=>summary.study_history.filter(row=>row.date===day && row.subject==='dsa').reduce((sum,row)=>sum+row.seconds,0);
    const isolated={...baseline,rows:Object.fromEntries(Object.keys(baseline.rows).map(key=>[key,[]]))};
    isolated.rows.profiles=baseline.rows.profiles;
    isolated.rows.logs=[{
      owner:baseline.owner,id:fixture,date:day,subject:'dsa',seconds:1859,source:'manual',
      mission_date:null,mission_key:null,note:'Temporary AI release verification log',created_at:new Date().toISOString(),
    }];
    fixtureWritten=true;
    const merged=await result(a.rpc('lockin_backup_action',{action:'restore',payload:{backup:isolated,mode:'merge'}}),'Insert disposable study fixture');
    expect(merged.sections.logs.written).toBe(1);
    const study=await result(a.rpc('lockin_ai_context'),'Study context with real recorded fixture');
    const total=secondsForToday(study);
    expect(total-secondsForToday(summaryBefore)).toBe(1859);
    expect(JSON.stringify(study).includes('Temporary AI release verification log')).toBe(false);
    chat=(await result(rpc(a,'create'),'Create disposable AI chat')).id;
    await result(rpc(a,'rename',{conversation:chat,title}),'Name disposable AI chat');

    const appLogin=await post(context,'/api/lockin',{action:'login',...loginPayload('A')});
    expect(appLogin.status()).toBe(200);
    expect((await appLogin.json()).signedIn).toBe(true);
    await page.goto('/');
    await page.getByRole('button',{name:'Open navigation',exact:true}).click();
    await page.locator('nav').getByRole('button',{name:'AI Coach',exact:true}).click();
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await page.getByLabel('Include my study summary with replies').check();
    const prompt='Use my study history and its current date. Give one brief practical next step for DSA and CS Fundamentals. End with RECORDED_SECONDS=<integer> using the exact total DSA seconds recorded today, with no rounding or comma.';
    await page.getByRole('textbox',{name:'Message',exact:true}).fill(prompt);
    const incoming=page.waitForResponse(response=>response.url()===baseURL+'/api/ai' && response.request().postDataJSON()?.action==='send');
    await page.getByRole('button',{name:'Send message',exact:true}).click();
    const stream=await incoming;
    expect(stream.status()).toBe(200);
    expect(stream.headers()['content-type']).toContain('application/x-ndjson');
    const events=(await stream.text()).trim().split('\n').map(line=>JSON.parse(line));
    const deltas=events.filter(event=>event.type==='delta');
    expect(deltas.length).toBeGreaterThan(1);
    expect(events.at(-1)?.type).toBe('done');
    const answer=deltas.map(event=>event.content).join('');
    const exact=answer.match(/RECORDED_SECONDS\s*=\s*(\d+)/i)?.[1];
    expect(Number(exact)).toBe(total);
    expect(/DSA/i.test(answer) && /CS Fundamentals/i.test(answer)).toBe(true);
    await expect(page.locator('.coach-message').last()).toContainText('RECORDED_SECONDS');
    await page.reload();
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await expect(page.locator('.coach-message').last()).toContainText('RECORDED_SECONDS');
    for(const width of [360,390]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await expect(page.getByRole('button',{name:'Send message'})).toBeVisible();
    }
    const history=await result(rpc(a,'messages',{conversation:chat}),'Read persisted chat');
    expect(history.messages.length).toBe(2);
    expect(history.messages[1].status).toBe('complete');
    expect(history.messages[1].content===answer.trim()).toBe(true);
    console.log('PASS real signed-in Groq stream, exact study data, saved history and 360/390 px layout');

    otherBrowser=await browser.newContext();
    const loginB=await post(otherBrowser,'/api/lockin',{action:'login',...loginPayload('B')});
    expect(loginB.status()).toBe(200);
    expect((await loginB.json()).signedIn).toBe(true);
    const inaccessible=await post(otherBrowser,'/api/ai',{action:'messages',conversation:chat});
    expect(inaccessible.status()).toBe(404);
    expect((await list(b)).conversations.some(row=>row.id===chat)).toBe(false);
    const hidden=await result(b.from('lockin_ai_messages').select('id').eq('conversation_id',chat),'Foreign chat RLS lookup');
    expect(hidden.length).toBe(0);
    expect((await b.from('lockin_ai_messages').delete().eq('conversation_id',chat)).error?.code).toBe('42501');
    const foreignSummary=await result(b.rpc('lockin_ai_context'),'Second account study context');
    expect(isDeepStrictEqual(foreignSummary,summaryBeforeB)).toBe(true);
    console.log('PASS cross-account chat access denied by both API and database policies');

    // Reserve through the same database limiter without spending more provider credits.
    let reserved=0;
    let throttled=false;
    for(let index=0;index<4;index++){
      const attempt=await rpc(a,'begin',{conversation:chat,content:'Quota verification only'});
      if(attempt.error?.code==='LK429'){throttled=true;break;}
      const {reply}=await result(Promise.resolve(attempt),'Reserve disposable quota attempt');
      reserved++;
      await result(rpc(a,'finish',{conversation:chat,reply,complete:false,content:''}),'Close quota attempt');
    }
    expect(throttled).toBe(true);
    const denied=await post(context,'/api/ai',{action:'send',conversation:chat,content:'This request should be rejected before Groq.'});
    expect(denied.status()).toBe(429);
    expect(denied.headers()['retry-after']).toBe('60');
    const afterLimit=await result(rpc(a,'messages',{conversation:chat}),'History after rate rejection');
    expect(afterLimit.messages.length).toBe(2+2*reserved);
    console.log('PASS rate limit returns HTTP 429 before creating a turn or contacting Groq');
    await result(rpc(a,'delete',{conversation:chat}),'Remove disposable AI chat');
    chat=null;
    await result(a.rpc('lockin_action',{action:'delete_log',payload:{id:fixture,date:day}}),'Remove disposable study log');
    fixtureWritten=false;
    expect(isDeepStrictEqual(await exportData(a),baseline)).toBe(true);
    expect(isDeepStrictEqual(await exportData(b),otherBaseline)).toBe(true);
    expect(isDeepStrictEqual(await list(a),existingA)).toBe(true);
    expect(isDeepStrictEqual(await list(b),existingB)).toBe(true);
    console.log('PASS both workspace and chat baselines preserved after fixture cleanup');
  }finally{
    const cleanup=[];
    if(chat) cleanup.push(result(rpc(a,'delete',{conversation:chat}),'Remove AI fixture on failure'));
    if(fixtureWritten) cleanup.push(result(a.rpc('lockin_action',{action:'delete_log',payload:{id:fixture,date:day}}),'Remove study fixture on failure'));
    const outcomes=await Promise.allSettled(cleanup);
    await post(context,'/api/lockin',{action:'logout'}).catch(()=>{});
    if(otherBrowser){
      await post(otherBrowser,'/api/lockin',{action:'logout'}).catch(()=>{});
      await otherBrowser.close();
    }
    await Promise.allSettled(active.map(client=>client.auth.signOut({scope:'local'})));
    if(outcomes.some(outcome=>outcome.status==='rejected')) throw Error('AI release fixture cleanup failed.');
  }
});
