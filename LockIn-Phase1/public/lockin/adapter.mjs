import { initial, timeline, dateKey, START, validateSchedule, STUDY } from "./domain.mjs";
import { applyLearning } from './learning-store.mjs';
import { emptyPlanner, futureDate } from './planner.mjs';
import { validateReview } from './reports.mjs';
import { previewBackup,previewRestore } from './backup.mjs';

const key = "lockin.preview.v1";
const setEntry = (rows, predicate, replacement) => {
  const index = rows.findIndex(predicate);
  if (index < 0) rows.push(replacement);
  else rows[index] = replacement;
};
export async function preview(action, args = {}) {
  const raw = localStorage.getItem(key);
  const data = raw ? JSON.parse(raw) : initial();
  if (action.startsWith('learning_')) {
    const result = applyLearning(data, action.slice(9), args, dateKey());
    if (action !== 'learning_load') localStorage.setItem(key, JSON.stringify(data));
    return result;
  }
  if (action === "load") return data;
  if (action==='reporting_load') return {logs:data.logs.filter(row=>row.date>=args.start && row.date<=args.end),review:data.reviews?.[args.week]};
  if (action==='reporting_review') {
    validateReview(args);
    const reviews=data.reviews??={};
    if ((reviews[args.week]?.revision??0)!==args.expected) throw Error('Weekly review changed. Reload before saving.');
    reviews[args.week]={week:args.week,targets:args.targets,reflection:args.reflection,next_goals:args.next_goals,revision:args.expected+1};
    localStorage.setItem(key,JSON.stringify(data));
    return {ok:true};
  }
  if (action==='backup_export') return previewBackup(data);
  if (action==='backup_preview' || action==='backup_restore') {
    const restored=previewRestore(args.backup);
    if(args.mode!=='replace') throw Error('Browser preview supports replacing its workspace.');
    if(action==='backup_restore') {
      if(args.confirmation!=='RESTORE') throw Error('Type RESTORE to replace this workspace.');
      localStorage.setItem(key,JSON.stringify(restored));
    }
    return {ok:true,sections:Object.fromEntries(Object.entries(restored).map(([name,rows])=>{
      const count=Array.isArray(rows)?rows.length:Object.keys(rows??{}).length;
      return [name,{file:count,written:count}];
    }))};
  }
  const { date = dateKey() } = args;
  const today = dateKey();
  const focusCommit = action === 'planner_focus';
  if (focusCommit) {
    const planner = data.planner ??= emptyPlanner();
    planner.receipts ??= [];
    if (planner.receipts.includes(args.id)) return {ok:true};
    action = 'log';
    args = {...args,source:'focus'};
  }
  if (action.startsWith('planner_')) {
    const planner = data.planner ??= emptyPlanner();
    if (action === 'planner_load') return planner;
    if (action === 'planner_plans') {
      if (args.plans.some(row=>!futureDate(row.date,today) || data.days[row.date]?.rest)) throw Error('Choose active dates.');
      if (args.mode==='exam' && args.plans.some(row=>planner.plans.some(other=>other.mode==='exam' && other.date===row.date && other.key!==args.key))) throw Error('Another exam plan already uses this date.');
      planner.plans = planner.plans.filter(row=>!(row.mode===args.mode && (args.mode==='exam' ? row.key===args.key && row.date>=today : args.plans.some(plan=>plan.date===row.date))));
      planner.plans.push(...args.plans.map(row=>({...row,mode:args.mode,key:args.key})));
    } else if (action === 'planner_clear') {
      planner.plans = planner.plans.filter(row=>!(row.mode===args.mode && row.date>=today && (args.mode==='recovery' ? row.date===date : row.key===args.key)));
      if (args.mode==='move') planner.moves = planner.moves.filter(row=>row.key!==args.key || row.date<today);
    } else if (action === 'planner_move') {
      const source=timeline(data,args.source_date).find(row=>row.key===args.source_key);
      if (!source || source.done || !STUDY.includes(source.subject) || source.optional || args.source_date>=today || !futureDate(date,today) ||
          data.days[date]?.rest || data.days[args.source_date]?.rest || planner.moves.some(row=>row.source_date===args.source_date && row.source_key===args.source_key)) throw Error('This session cannot be rescheduled.');
      const moveKey='catch-'+crypto.randomUUID().replaceAll('-','');
      planner.moves.push({...args,key:moveKey,subject:source.subject,title:('Catch up: '+source.title).slice(0,80),original_minutes:source.original_minutes??source.minutes});
    } else if (action === 'planner_event') {
      setEntry(data.events,row=>row.id===args.id,{...args,minutes:args.start==null?null:Math.min(args.minutes,1440-args.start)});
      setEntry(planner.events,row=>row.id===args.id,{id:args.id,minutes:args.minutes,blocking:args.blocking});
    } else if (action === 'planner_delete_event') {
      data.events=data.events.filter(row=>row.id!==args.id);
      planner.events=planner.events.filter(row=>row.id!==args.id);
    } else if (action === 'planner_adjust') {
      if (!futureDate(date,today) || !timeline(data,date).some(row=>row.key===args.key && !row.locked && !row.done)) throw Error('This block cannot be changed.');
      data.overrides=data.overrides.filter(row=>row.date!==date || row.key!==args.key);
      if (!args.reset) data.overrides.push({date,key:args.key,start:args.start,minutes:args.minutes});
    } else if (action === 'planner_focus_edit') {
      const row=data.logs.find(row=>row.id===args.id && row.date===date && row.source==='focus');
      if (!row) throw Error('Focus entry was not found.');
      Object.assign(row,{seconds:args.seconds,note:args.note});
    } else throw Error('Unsupported planner action.');
    localStorage.setItem(key,JSON.stringify(data));
    return {ok:true};
  }
  if (action === "schedule") {
    validateSchedule(args.blocks);
    const latest = Math.max(...data.versions.map(version => version.revision));
    if (latest !== args.expected) throw Error("The timetable changed. Reopen it and try again.");
    if (args.effective < today || args.effective < START) throw Error("Choose a future or currently editable date.");
    data.versions.push({ effective: args.effective, revision: latest + 1, blocks: args.blocks });
  } else if (action === "mission" || action === "lock") {
    const mission = timeline(data, date).find(row => row.key === args.key);
    if (date < START || date > today || !mission || !STUDY.includes(mission.subject) || data.days[date]?.rest) throw Error("This mission is unavailable.");
    setEntry(data.missions, row => row.id === mission.id, { ...mission, locked: true, done: action === "mission" ? args.done : mission.done });
  } else if (action === "override") {
    if (date < today || !timeline(data, date).some(row => row.key === args.key && !row.locked)) throw Error("This block is locked.");
    data.overrides = data.overrides.filter(row => row.date !== date || row.key !== args.key);
    if (!args.reset) data.overrides.push({ date, key: args.key, start: args.start, minutes: args.minutes });
  } else if (action === "day") {
    if (date < START || (date < today && (data.days[date]?.rest ?? false) !== args.rest)) throw Error("Past rest-day settings are locked.");
    if (args.rest && !data.days[date]?.rest && timeline(data, date).some(row => row.locked && STUDY.includes(row.subject))) throw Error("This day already has study activity.");
    data.days[date] = { rest: args.rest, notes: args.notes };
  } else if (action === "workout") {
    if (date > today) throw Error("This workout date has not started.");
    const done = args.split !== "Rest" && args.done;
    data.gym[date] = { split: args.split, done, notes: args.notes, exercises: args.exercises };
    if (args.split !== "Rest" && (done || args.exercises.length)) {
      for (const row of timeline(data, date).filter(row => row.subject === "gym")) {
        setEntry(data.missions, item => item.id === row.id, { ...row, locked: true });
      }
    }
  } else if (action === "log") {
    if (!STUDY.includes(args.subject) || args.entries.some(row => row.date < START || row.date > today || row.seconds < 1)) throw Error("Choose an active study date and positive duration.");
    if (args.mission_key) {
      const mission = timeline(data, args.mission_date).find(row => row.key === args.mission_key && row.subject === args.subject);
      if (!mission) throw Error("The linked mission was not found.");
      setEntry(data.missions, row => row.id === mission.id, { ...mission, locked: true });
    }
    for (const entry of args.entries) {
      const match = row => row.id === args.id && row.date === entry.date;
      if (args.source === "focus" && data.logs.some(match)) continue;
      setEntry(data.logs, match, {
        id: args.id, ...entry, subject: args.subject, source: args.source, note: args.note ?? "",
        mission_key: args.mission_key ?? null, mission_date: args.mission_date ?? null,
      });
    }
  } else if (action === "delete_log") data.logs = data.logs.filter(row => row.id !== args.id || row.date !== date);
  else if (action === "event") {
    const { id, date, title, kind, start, minutes, notes, done } = args;
    setEntry(data.events, row => row.id === id, { id, date, title, kind, start, minutes, notes, done });
  } else if (action === "delete_event") data.events = data.events.filter(row => row.id !== args.id);
  else throw Error("Unexpected operation.");
  if (focusCommit) data.planner.receipts.push(args.id);
  localStorage.setItem(key, JSON.stringify(data));
  return { ok: true };
}

export async function cloud(action, args = {}) {
  const response = await fetch("/api/lockin", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...args }),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error ?? "The request failed.");
  return result;
}

