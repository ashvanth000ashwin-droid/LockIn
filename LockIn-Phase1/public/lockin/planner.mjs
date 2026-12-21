import { addDays, overlaps, START, STUDY } from './domain.mjs';

export const emptyPlanner = () => ({ plans: [], moves: [], events: [] });
export const priority = subject => subject === 'dsa' || subject === 'cs';
export function blockers(data, date) {
  return data.events.flatMap(event => {
    const meta = data.planner?.events.find(row => row.id === event.id);
    if (event.done || event.start == null || meta?.blocking === false) return [];
    const minutes = meta?.minutes ?? event.minutes;
    if (event.date === date) return [{ ...event, minutes: Math.min(minutes, 1440 - event.start) }];
    if (addDays(event.date, 1) === date && event.start + minutes > 1440)
      return [{ ...event, start: 0, minutes: event.start + minutes - 1440 }];
    return [];
  });
}

export function gaps(rows, from = 0, to = 1440) {
  let cursor = from;
  const slots = [];
  for (const row of [...rows].sort((a,b) => a.start - b.start)) {
    const start = Math.min(row.start, to);
    if (start > cursor) slots.push({start: cursor, minutes: start - cursor});
    cursor = Math.max(cursor, row.start + row.minutes);
    if (cursor >= to) break;
  }
  if (cursor < to) slots.push({start: cursor, minutes: to - cursor});
  return slots;
}

export function conflictSuggestions(rows, events) {
  const active = rows.filter(row => row.subject !== 'break');
  const conflicts = [];
  for (const [index, row] of active.entries()) {
    const others = [...active.slice(index + 1), ...events];
    for (const other of others.filter(other => overlaps(row, other))) {
      const slots = gaps([...rows.filter(item => item.key !== row.key), ...events], Math.min(1050,row.start));
      const fit = slots.find(slot => slot.minutes >= row.minutes);
      const shortest = [...slots].sort((a,b) => b.minutes-a.minutes)[0];
      conflicts.push({ row, other, minutes: Math.min(row.start+row.minutes,other.start+other.minutes)-Math.max(row.start,other.start),
        suggestion: fit ? {...fit,minutes:row.minutes} : shortest });
    }
  }
  return conflicts;
}

export function proposeDay(rows, events, settings) {
  const studies = rows.filter(row => STUDY.includes(row.subject));
  const fixed = studies.filter(row => row.locked || row.done || row.manual || row.optional);
  const mutable = studies.filter(row => !fixed.includes(row));
  const occupied = [...rows.filter(row => !mutable.includes(row)), ...events];
  const result = [], unplaced = [];
  let left = Math.max(0, settings.budget - fixed.reduce((sum,row) => sum+row.minutes,0));
  const work = [];
  for (const subject of ['dsa','cs']) {
    const retained = fixed.filter(row => row.subject === subject).reduce((sum,row) => sum+row.minutes,0);
    const row = mutable.find(row => row.subject === subject && !row.key.startsWith('exam-'));
    const minimum = settings[subject];
    if (retained < minimum && row) work.push({...row, original_minutes:row.original_minutes??row.minutes, minutes:minimum-retained});
    else if (retained < minimum) unplaced.push({title:subject.toUpperCase()+' minimum',minutes:minimum-retained});
  }
  if (settings.examMinutes > 0) {
    const elective=mutable.find(row=>!priority(row.subject));
    const start=settings.rank>=4?undefined:elective?.start;
    work.push({key:settings.examKey, title:settings.title, subject:settings.subject, minutes:settings.examMinutes,start});
  }
  for (const row of mutable) {
    if (settings.mode==='recovery' && row.key.startsWith('exam-')) {
      unplaced.push({title:row.title,minutes:row.minutes});
      continue;
    }
    const used = work.find(item => item.key === row.key)?.minutes ?? 0;
    if (used && settings.mode === 'recovery' && !row.key.startsWith('exam-')) {
      if (row.minutes > used) unplaced.push({title:row.title,minutes:row.minutes-used});
    } else if (!used) work.push({...row, elective:true});
    else if (row.minutes > used) unplaced.push({title:row.title,minutes:row.minutes-used});
  }
  let examPlaced = 0;
  for (const row of work) {
    const available = gaps(occupied,settings.from,settings.to);
    const preferred = available.find(slot=>row.start >= slot.start && row.start+row.minutes<=slot.start+slot.minutes);
    const slot = preferred ?? available.find(slot=>slot.minutes>=Math.min(left,row.minutes))
      ?? [...available].sort((a,b)=>b.minutes-a.minutes)[0];
    const minutes = Math.min(left,row.minutes,slot?.minutes ?? 0);
    if (minutes && (row.elective || row.key === settings.examKey || minutes === row.minutes)) {
      const patch = {key:row.key,subject:row.subject,title:row.title,start:preferred ? row.start : slot.start,minutes,
        original_minutes:row.original_minutes ?? row.minutes,optional:settings.mode==='recovery' && !!row.elective};
      result.push(patch);
      occupied.push(patch);
      left -= minutes;
      if (row.key === settings.examKey) examPlaced += minutes;
    }
    const placed = result.find(item=>item.key===row.key)?.minutes ?? 0;
    if (placed < row.minutes) unplaced.push({title:row.title,minutes:row.minutes-placed});
  }
  const planned = [...fixed,...result];
  const shortage = ['dsa','cs'].filter(subject=>planned.filter(row=>row.subject===subject).reduce((n,row)=>n+row.minutes,0)<settings[subject]);
  return {rows:result, removed:mutable.filter(row=>!result.some(item=>item.key===row.key)).map(row=>row.key), shortage, unplaced, examPlaced};
}

export function applyPlannerPlan(data,date,rows) {
  const patches = (data.planner?.plans ?? []).filter(row=>row.date===date)
    .sort((a,b)=>Number(a.mode==='recovery')-Number(b.mode==='recovery'));
  const manual = data.overrides.filter(row=>row.date===date);
  let result = rows;
  for (const patch of patches) {
    result = result.filter(row=>manual.some(item=>item.key===row.key) ||
      (!patch.removed.includes(row.key) && !patch.rows.some(item=>item.key===row.key)));
    result.push(...patch.rows.filter(row=>!manual.some(item=>item.key===row.key && result.some(base=>base.key===row.key))));
  }
  const additions = (data.planner?.moves ?? []).filter(row=>row.date===date).map(row=>({...row,optional:true}));
  return [...result,...additions].map(row=>{
    const override = manual.find(item=>item.key===row.key);
    return override ? {...row,start:override.start,minutes:override.minutes,manual:true} : row;
  }).sort((a,b)=>a.start-b.start);
}

export function futureDate(date,today) { return date >= START && date >= today && date <= '2100-12-30'; }
