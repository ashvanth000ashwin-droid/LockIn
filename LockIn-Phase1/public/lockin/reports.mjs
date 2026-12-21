import { addDays, dateKey, dayMetrics, START, STUDY, weekOf } from './domain.mjs';

export function reportRange(date, period) {
  if (period === 'week') {
    const start = weekOf(date);
    return {start,end:addDays(start,6)};
  }
  const start=date.slice(0,7)+'-01';
  const end=new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).toISOString().slice(0,10);
  return {start,end};
}

export function activity(data,start,end,today=dateKey()) {
  const days=[];
  const schedule={...data,logs:[]};
  const subjects=Object.fromEntries(STUDY.map(subject=>[subject,{planned:0,original:0,actual:0,completed:0}]));
  const logs=new Map();
  for (const row of data.logs) {
    if (row.date<start || row.date>end || !STUDY.includes(row.subject)) continue;
    if (!logs.has(row.date)) logs.set(row.date,[]);
    logs.get(row.date).push(row);
  }
  for(let date=start;date<=end;date=addDays(date,1)) {
    const day=dayMetrics(schedule,date);
    const logged=logs.get(date)??[];
    const required=date<today?day.study.filter(row=>!row.optional):[];
    const row={date,planned:day.planned,actual:logged.reduce((sum,log)=>sum+log.seconds,0),
      due:required.length,completed:required.filter(item=>item.done).length};
    days.push(row);
    for(const mission of day.study) {
      const target=subjects[mission.subject];
      target.planned+=mission.minutes*60;
      target.original+=(mission.original_minutes??mission.minutes)*60;
      if(mission.done) target.completed++;
    }
    for(const log of logged) subjects[log.subject].actual+=log.seconds;
  }
  const summary=days.reduce((total,row)=>{
    for(const field of ['planned','actual','due','completed']) total[field]+=row[field];
    return total;
  },{planned:0,actual:0,due:0,completed:0});
  return {days,subjects,...summary,missed:summary.due-summary.completed};
}

export function heatRange(date) {
  const end=addDays(weekOf(date),6);
  return {start:addDays(end,1-53*7),end};
}

export function heatLevel(seconds) {
  if (!seconds) return 0;
  if (seconds<1800) return 1;
  if (seconds<3600) return 2;
  if (seconds<7200) return 3;
  return 4;
}

export const emptyReview = week => ({week,targets:{},reflection:'',next_goals:'',revision:0});
export function validateReview(row) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.week) || row.week!==weekOf(row.week) || row.week<weekOf(START) || row.week>'2100-12-27')
    throw Error('Choose a valid study week.');
  if (!Number.isInteger(row.expected) || row.expected<0 ||
      typeof row.reflection!=='string' || row.reflection.length>4000 ||
      typeof row.next_goals!=='string' || row.next_goals.length>4000 ||
      Object.entries(row.targets??{}).some(([key,value])=>!STUDY.includes(key) || !Number.isInteger(value) || value<0 || value>10080))
    throw Error('Check the weekly targets and notes.');
}
