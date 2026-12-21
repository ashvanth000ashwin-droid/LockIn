import { applyPlannerPlan } from './planner.mjs';
export const START = "2026-12-23";
export const ZONE = "Asia/Kolkata";
export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const SUBJECTS = {
  dsa: "DSA", cs: "CS Fundamentals", stack: "Full Stack", design: "System Design", gym: "Gym",
};
export const STUDY = ["dsa", "cs", "stack", "design"];
export const EVENT_TYPES = ["Deadline", "Exam", "Interview", "Internship", "Task", "Event"];
export const SPLITS = ["Push", "Pull", "Legs", "Rest"];
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export const dateKey = (at = Date.now()) => dateFormat.format(at);
const noon = (date) => new Date(date + "T12:00:00Z");
export function addDays(date, step) {
  const value = noon(date);
  value.setUTCDate(value.getUTCDate() + step);
  return value.toISOString().slice(0, 10);
}
export const weekday = (date) => (noon(date).getUTCDay() + 6) % 7;
export const weekOf = (date) => addDays(date, -weekday(date));
export const weekDates = (date) => Array.from({ length: 7 }, (_, i) => addDays(weekOf(date), i));
export const labelDate = (date, options = { weekday: "long", month: "long", day: "numeric" }) =>
  noon(date).toLocaleDateString("en-IN", { timeZone: ZONE, ...options });
export const toMinute = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
export const fromMinute = (minutes) => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
export function clock(minutes) {
  const hours = Math.floor(minutes / 60) % 24;
  return (hours % 12 || 12) + ":" + String(minutes % 60).padStart(2, "0") + (hours < 12 ? " AM" : " PM");
}
export function formatTime(seconds) {
  const minute = Math.floor(seconds / 60);
  return minute ? (minute >= 60 ? Math.floor(minute / 60) + "h " : "") + (minute % 60 || minute < 60 ? minute % 60 + "m" : "") : seconds > 0 ? "<1m" : "0m";
}
export const percentage = (done, total) => total ? Math.round(100 * done / total) : 0;
export const emptyDay = () => ({ rest: false, notes: "" });
export const emptyGym = () => ({ split: "Push", done: false, notes: "", exercises: [] });

export function initial() {
  const rotation = ["stack", "design", "stack", "design", "stack", "stack", "design"];
  const blocks = rotation.flatMap((subject, day) => [
    { key: "rest", subject: "break", title: "Rest", start: 1050, minutes: 30 },
    { key: "dsa", subject: "dsa", title: "DSA", start: 1080, minutes: 60 },
    { key: "gym", subject: "gym", title: "Gym", start: 1140, minutes: 120 },
    { key: "dinner", subject: "break", title: "Dinner", start: 1260, minutes: 30 },
    { key: "rotation", subject, title: SUBJECTS[subject], start: 1290, minutes: 60 },
    { key: "cs", subject: "cs", title: "CS Fundamentals", start: 1350, minutes: 30 },
  ].map(block => ({ ...block, day })));
  return { versions: [{ effective: START, revision: 1, blocks }], missions: [], days: {}, gym: {}, logs: [], events: [], overrides: [] };
}
export function versionFor(data, date) {
  return data.versions.reduce((best, version) => version.effective <= date && (!best || version.effective > best.effective || (version.effective === best.effective && version.revision > best.revision)) ? version : best, null);
}
export function plan(data, date) {
  const version = versionFor(data, date);
  if (!version) return [];
  const overrides = data.overrides.filter(item => item.date === date);
  return applyPlannerPlan(data,date,version.blocks.filter(item => item.day === weekday(date)).map(item => {
    const override = overrides.find(entry => entry.key === item.key);
    return override ? { ...item, start: override.start, minutes: override.minutes } : item;
  }));
}
export const missionId = (date, key) => date + "/" + key;
export function timeline(data, date) {
  const current = plan(data, date);
  const saved = data.missions.filter(row => row.date === date);
  const tracked = current.filter(item => item.subject !== "break").map(item => {
    const existing = saved.find(row => row.key === item.key);
    return existing?.locked || existing?.done ? { ...item,...existing,optional:item.optional } : { ...item, date, id: missionId(date, item.key), locked: false, done: false };
  });
  const retained = saved.filter(row => (row.locked || row.done) && !tracked.some(item => item.key === row.key))
    .map(row=>({...row,optional:row.key.startsWith('catch-')}));
  return [...current.filter(item => item.subject === "break"), ...tracked, ...retained].sort((a, b) => a.start - b.start);
}
export function dayMetrics(data, date) {
  const day = data.days[date] ?? emptyDay();
  const gym = data.gym[date] ?? emptyGym();
  const rows = timeline(data, date);
  const study = rows.filter(row => STUDY.includes(row.subject) && !day.rest);
  const applicable = rows.filter(row => row.subject === "gym" ? gym.split !== "Rest" : STUDY.includes(row.subject) && !day.rest);
  const actual = data.logs.filter(log => log.date === date).reduce((sum, log) => sum + log.seconds, 0);
  return {
    day, rows, applicable, study, actual,
    done: applicable.filter(row => row.subject === "gym" ? gym.done : row.done).length,
    studyDone: study.filter(row => row.done).length,
    planned: study.reduce((sum, row) => sum + row.minutes * 60, 0),
  };
}
export function metrics(data, date, today) {
  const dates = weekDates(date);
  const rows = dates.map(date => ({ date, ...dayMetrics(data, date) }));
  const subjects = STUDY.map(subject => ({
    subject,
    planned: rows.reduce((sum, row) => sum + row.study.filter(item => item.subject === subject).reduce((n, item) => n + item.minutes * 60, 0), 0),
    actual: data.logs.filter(log => log.subject === subject && dates.includes(log.date)).reduce((sum, log) => sum + log.seconds, 0),
  }));
  const past = rows.filter(row => row.date < today);
  const required = past.flatMap(row=>row.study.filter(item=>!item.optional));
  const total = required.length;
  const complete = required.filter(item=>item.done).length;
  return {
    dates, rows, subjects, consistency: total ? percentage(complete, total) : null, missed: total - complete,
    planned: rows.reduce((sum, row) => sum + row.planned, 0), actual: rows.reduce((sum, row) => sum + row.actual, 0),
  };
}
export function streaks(data, today) {
  let current = 0;
  let longest = 0;
  for (let date = START; date <= today; date = addDays(date, 1)) {
    const study = dayMetrics(data,date).study.filter(row=>!row.optional);
    if (!study.length) continue;
    if (study.every(row=>row.done)) {
      current += 1;
      longest = Math.max(longest, current);
    } else if (date < today) current = 0;
  }
  return { current, longest };
}
export const overlaps = (a, b) => a.start < b.start + b.minutes && b.start < a.start + a.minutes;
export function collisions(blocks) {
  return blocks.flatMap((one, i) => blocks.slice(i + 1)
    .filter(two => (one.day === two.day || one.day == null || two.day == null) && overlaps(one, two))
    .map(two => [one, two]));
}
export function validateSchedule(blocks) {
  if (!Array.isArray(blocks) || blocks.length > 140) throw Error("Use up to 140 weekly blocks.");
  const ids = new Set();
  for (const row of blocks) {
    if (!Number.isInteger(row.day) || row.day < 0 || row.day > 6 || !/^[a-z0-9-]{1,50}$/.test(row.key) ||
      !["break", ...Object.keys(SUBJECTS)].includes(row.subject) || !row.title.trim() || row.title.length > 80 ||
      !Number.isInteger(row.start) || row.start < 0 || !Number.isInteger(row.minutes) ||
      row.minutes < 1 || row.start + row.minutes > 1440 || ids.has(row.day + "/" + row.key)) {
      throw Error("Each block needs a unique ID, title and valid time within its day.");
    }
    ids.add(row.day + "/" + row.key);
  }
  for (let day = 0; day < 7; day += 1) {
    if (!["dsa", "cs"].every(subject => blocks.some(row => row.day === day && row.subject === subject))) {
      throw Error(DAYS[day] + " needs a DSA block and a CS Fundamentals block.");
    }
  }
  const clash = collisions(blocks)[0];
  if (clash) throw Error(DAYS[clash[0].day] + ": " + clash[0].title + " overlaps " + clash[1].title + ".");
}
export function timerSeconds(timer, now = Date.now()) {
  return Math.max(0, timer.remaining - (timer.started ? Math.floor((now - timer.started) / 1000) : 0));
}
export function collectTimer(timer, now = Date.now()) {
  if (!timer.started || timer.phase === "break") return [];
  const end = Math.min(now, timer.started + timer.remaining * 1000);
  let cursor = timer.started;
  const segments = [];
  while (cursor < end) {
    const date = dateKey(cursor);
    const midnight = Date.parse(addDays(date, 1) + "T00:00:00+05:30");
    const through = Math.min(end, midnight);
    const seconds = Math.floor((through - timer.started) / 1000) - Math.floor((cursor - timer.started) / 1000);
    if (seconds) segments.push({ date, seconds });
    cursor = through;
  }
  return segments;
}

