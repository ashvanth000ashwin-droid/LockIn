import test from 'node:test';
import assert from 'node:assert/strict';
import { initial,timeline,metrics,collectTimer,dateKey,START } from '../public/lockin/domain.mjs';
import { blockers,conflictSuggestions,emptyPlanner,proposeDay } from '../public/lockin/planner.mjs';
import { preview } from '../public/lockin/adapter.mjs';

const date='2026-12-23';
const settings={mode:'recovery',budget:30,dsa:15,cs:15,from:1050,to:1439,examMinutes:0};
test('recovery preserves daily minimums, retains manual blocks and exposes unplaced work',()=>{
  const data=initial();
  data.planner=emptyPlanner();
  const rows=timeline(data,date);
  const result=proposeDay(rows,[],settings);
  assert.deepEqual(result.rows.map(row=>[row.subject,row.minutes]),[['dsa',15],['cs',15]]);
  assert.ok(result.removed.includes('rotation'));
  assert.deepEqual(result.shortage,[]);
  data.planner.plans.push({...result,date,mode:'recovery'});
  assert.equal(metrics(data,date,'2026-12-24').planned,12*3600+30*60-120*60);
  assert.ok(proposeDay(rows,[],{...settings,budget:20}).shortage.includes('cs'));
});
test('overlap detection handles exact adjacency, midnight and nonblocking events',()=>{
  const data=initial();
  data.planner=emptyPlanner();
  data.events.push({id:'event',date,start:1430,minutes:10,title:'College'});
  data.planner.events.push({id:'event',minutes:35,blocking:true});
  assert.equal(blockers(data,'2026-12-24')[0].minutes,25);
  const row={key:'dsa',start:0,minutes:25,subject:'dsa'};
  assert.equal(conflictSuggestions([{...row,start:25}],blockers(data,'2026-12-24')).length,0);
  assert.equal(conflictSuggestions([row],blockers(data,'2026-12-24'))[0].minutes,25);
  data.planner.events[0].blocking=false;
  assert.deepEqual(blockers(data,'2026-12-24'),[]);
});
test('long suspension logs only configured seconds split across Kolkata midnight',()=>{
  const started=Date.parse('2026-12-23T18:29:30Z');
  assert.deepEqual(collectTimer({started,remaining:60,phase:'work'},started+86400000),
    [{date,seconds:30},{date:'2026-12-24',seconds:30}]);
});
test('session retries never recreate a deleted preview log',async()=>{
  const storage=new Map();
  const realNow=Date.now;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)
  }});
  try {
    Date.now=()=>Date.parse(START+'T12:00:00Z');
    const payload={id:'session',date:dateKey(),subject:'dsa',entries:[{date:dateKey(),seconds:23}]};
    await preview('planner_focus',payload);
    await preview('planner_focus',payload);
    assert.equal((await preview('load')).logs.length,1);
    await preview('delete_log',payload);
    await preview('planner_focus',payload);
    assert.deepEqual((await preview('load')).logs,[]);
  } finally {
    Date.now=realNow;
    delete globalThis.localStorage;
  }
});
