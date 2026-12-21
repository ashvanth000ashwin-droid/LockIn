import { test } from "node:test";
import assert from "node:assert/strict";
import { START, initial, dateKey, dayMetrics, metrics, timeline, validateSchedule, versionFor, streaks, collectTimer, timerSeconds } from "../public/lockin/domain.mjs";
import { preview } from "../public/lockin/adapter.mjs";

test("the first Wednesday has the required four missions and no logged activity", () => {
  const data = initial();
  assert.deepEqual(timeline(data, "2026-12-22"), []);
  const day = dayMetrics(data, START);
  assert.deepEqual(day.applicable.map(row => row.subject), ["dsa","gym","stack","cs"]);
  assert.equal(day.done,0);
  assert.equal(day.actual,0);
  assert.equal(metrics(data,START,"2026-12-20").planned,750*60);
  assert.equal(metrics(data,"2026-12-28","2026-12-28").planned,1050*60);
});
test("Kolkata midnight and same-day intervals are explicit", () => {
  assert.equal(dateKey(Date.parse("2026-12-22T18:29:59Z")),"2026-12-22");
  assert.equal(dateKey(Date.parse("2026-12-22T18:30:00Z")),"2026-12-23");
  const data=initial();
  validateSchedule(data.versions[0].blocks);
  const blocks=structuredClone(data.versions[0].blocks);
  blocks[1].start=1079;
  assert.throws(()=>validateSchedule(blocks),/overlaps/);
  assert.throws(()=>validateSchedule(blocks.filter(row=>row.subject!=="cs")),/needs a DSA/);
});
test("effective-date changes keep history and retain started missions", () => {
  const data=initial();
  const edited=structuredClone(data.versions[0]);
  edited.effective="2026-12-24"; edited.revision=2;
  edited.blocks.find(row=>row.day===3 && row.key==="dsa").title="Changed DSA";
  data.missions.push({...timeline(data,"2026-12-24").find(row=>row.key==="dsa"),locked:true,done:true});
  data.versions.push(edited);
  assert.equal(versionFor(data,START).revision,1);
  assert.equal(versionFor(data,"2026-12-24").revision,2);
  assert.equal(timeline(data,"2026-12-24").find(row=>row.key==="dsa").title,"DSA");
  assert.equal(timeline(data,"2026-12-31").find(row=>row.key==="dsa").title,"Changed DSA");
});
test("rest days are neutral, gym is excluded from study streaks, and today's open work is not missed", () => {
  const data=initial();
  data.days["2026-12-24"]={rest:true,notes:""};
  for (const date of [START,"2026-12-25"]) {
    data.missions.push(...timeline(data,date).filter(row=>!["break","gym"].includes(row.subject)).map(row=>({...row,done:true,locked:true})));
  }
  assert.deepEqual(streaks(data,"2026-12-26"),{current:2,longest:2});
  assert.equal(metrics(data,"2026-12-25","2026-12-26").consistency,100);
  assert.deepEqual(streaks(data,"2026-12-27"),{current:0,longest:2});
  assert.equal(metrics(data,"2026-12-25","2026-12-27").missed,3);
});
test("focus counts elapsed work, splits at Kolkata midnight and excludes breaks", () => {
  const start=Date.parse("2026-12-23T18:29:57Z");
  const timer={started:start,remaining:10,phase:"work"};
  assert.equal(timerSeconds(timer,start+6000),4);
  assert.deepEqual(collectTimer(timer,start+30000),[{date:"2026-12-23",seconds:3},{date:"2026-12-24",seconds:7}]);
  assert.deepEqual(collectTimer({...timer,phase:"break"},start+30000),[]);
  assert.equal(timerSeconds({...timer,started:null},start+30000),10);
});
test("browser preview logs and deletes manual time and deduplicates retried focus commits", async t => {
  t.mock.timers.enable({apis:["Date"],now:new Date("2026-12-23T14:00:00Z")});
  const cache=new Map();
  const previous=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value)}});
  t.after(()=>previous ? Object.defineProperty(globalThis,"localStorage",previous) : delete globalThis.localStorage);
  const args={date:START,id:"test-run",subject:"dsa",source:"focus",entries:[{date:START,seconds:60}],mission_key:"dsa",mission_date:START};
  await preview("log",args);
  await preview("log",args);
  await preview("log",{...args,id:"manual",source:"manual",entries:[{date:START,seconds:120}]});
  assert.equal(dayMetrics(await preview("load"),START).actual,180);
  await preview("delete_log",{id:"manual",date:START});
  assert.equal(dayMetrics(await preview("load"),START).actual,60);
});

