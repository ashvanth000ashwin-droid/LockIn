import {
  START, DAYS, SUBJECTS, STUDY, EVENT_TYPES, SPLITS, addDays, clock, dateKey, dayMetrics,
  emptyGym, formatTime, fromMinute, labelDate, metrics, percentage, plan, streaks,
  timerSeconds, versionFor, weekDates, weekday, overlaps,
} from "./domain.mjs";
import { todayLearning, learningModal } from './learning-views.mjs';
import { schedulePanel, weeklyConflicts } from './planner-views.mjs';
import { blockers } from './planner.mjs';

export const e = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const paths = {
  today:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18m-12 0v12"/>',
  timetable:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-12 4h2m3 0h2m-7 3h2"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  weekly:'<path d="M3 3v18h18M8 16v-4m5 4V8m5 8V4"/>',
  focus:'<circle cx="12" cy="13" r="8"/><path d="M10 2h4m-2 7v4l2.5 1.5m3-9 1.5-1.5"/>',
  gym:'<path d="M6 6v12m12-12v12m-15-9v6m18-6v6m-15-3h12"/>',
  prev:'<path d="m14 18-6-6 6-6"/>', next:'<path d="m10 6 6 6-6 6"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', play:'<path d="m8 5 12 7-12 7z"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12m0-12L6 18"/>',
  moon:'<path d="M20 14a8 8 0 0 1-10-10 8 8 0 1 0 10 10Z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  book:'<path d="M12 5v16M3 4h3c3 0 5 1 6 3 1-2 3-3 6-3h3v15h-3c-3 0-5 0-6 2-1-2-3-2-6-2H3Z"/>',
  cup:'<path d="M3 8h13v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6Zm13 1h3a2 2 0 0 1 0 4h-3M5 3v2m4-2v2m4-2v2"/>',
  check:'<path d="m5 12 4 4L19 6"/>', edit:'<path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>',
  leave:'<path d="M10 17l5-5-5-5m5 5H3m12-8h5v16h-5"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  analytics:'<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/>',
  dsa:'<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M7 8.3 10.8 16m6.2-7.7L13.2 16M8.5 6h7"/>',
  cs:'<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 20h8m-4-4v4M8 9l2 2-2 2m5 0h3"/>',
  design:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14M17.5 14v-4a3 3 0 0 0-3-3H10"/>',
  stack:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  revisions:'<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/><path d="M12 8v4l3 2"/>',
  resources:'<path d="M5 4h10l4 4v12H5Z"/><path d="M15 4v4h4M9 13h6m-6 3h4"/>',
  coach:'<path d="M4 5h16v11H9l-5 4Z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/>',
  backups:'<path d="M12 4v11m-4-4 4 4 4-4M4 17v3h16v-3"/>',
};
export const icon = (name, size = 18) => '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] ?? paths.today)+'</svg>';
const subjectIcon = { dsa: "dsa", cs: "cs", stack: "stack", design: "design", gym: "gym", break: "cup" };
const navGroups = [["Plan",["today","timetable","calendar"]],["Track",["weekly","focus","analytics","gym"]],["Learn",["dsa","cs","design","stack","revisions","resources"]],["Assist",["coach","backups"]]];
const nav = [["today","Today"],["timetable","Timetable"],["calendar","Calendar"],["weekly","Weekly progress"],["focus","Focus timer"],["analytics","Analytics"],["gym","Gym tracker"],["dsa","DSA tracker"],["cs","CS Fundamentals"],["design","System Design"],["stack","Full Stack"],["revisions","Revision Center"],["resources","Resource Vault"],["coach","AI Coach"],["backups","Backups"]];
export const button = (text, action, opt = {}) => '<button type="button" class="btn '+(opt.class ?? '')+'" data-action="'+action+'" '+(opt.key ? 'data-key="'+e(opt.key)+'" ' : '')+(opt.disabled ? 'disabled ' : '')+'>'+(opt.icon ? icon(opt.icon,16) : '')+e(text)+'</button>';
const tiny = (name, label, action, key) => '<button type="button" class="icon-button" aria-label="'+e(label)+'" title="'+e(label)+'" data-action="'+action+'"'+(key ? ' data-key="'+e(key)+'"' : '')+'>'+icon(name,16)+'</button>';
const submit = caption => '<button class="btn primary" type="submit">'+e(caption)+'</button>';
const field = (caption, control) => '<label class="field"><span>'+e(caption)+'</span>'+control.replace('<select ', '<select aria-label="'+e(caption)+'" ')+'</label>';
const input = (name, value = "", attrs = "") => '<input name="'+name+'" value="'+e(value)+'" '+attrs+'>';
const textarea = (name, value, placeholder = "") => '<textarea name="'+name+'" maxlength="4000" placeholder="'+e(placeholder)+'">'+e(value)+'</textarea>';
const option = (key, name, selected) => '<option value="'+e(key)+'"'+(key === selected ? ' selected' : '')+'>'+e(name)+'</option>';
const select = (name, choices, selected, attrs = "") => '<select name="'+name+'" '+attrs+'>'+choices.map(([key,name]) => option(key,name,selected)).join("")+'</select>';
const subjects = (keys) => keys.map(key => [key,SUBJECTS[key] ?? "Break"]);
const form = (type, body, caption, extra = "") => '<form data-form="'+type+'">'+body+'<div class="form-actions">'+extra+submit(caption)+'</div></form>';
const heading = (title, subtitle, actions = "") => '<header class="section-heading"><div><h1>'+e(title)+'</h1><p>'+e(subtitle)+'</p></div>'+actions+'</header>';
const panel = (title, sub, contents, extra = "") => '<section class="panel"><header class="panel-title"><div><h2>'+e(title)+'</h2>'+(sub ? '<p>'+e(sub)+'</p>' : '')+'</div>'+extra+'</header>'+contents+'</section>';
const empty = text => '<p class="empty">'+e(text)+'</p>';
const normalDate = date => labelDate(date, { weekday: "short", day: "numeric", month: "short" });
const badge = (subject, style = "") => '<span class="subject-icon '+e(subject)+' '+style+'">'+icon(subjectIcon[subject],17)+'</span>';
const dot = subject => '<i class="subject-dot '+e(subject)+'"></i>';
const message = (text, style = "") => '<div class="message '+style+'" role="status">'+e(text)+'</div>';

export function shell(state, contents) {
  const title = nav.find(item => item[0] === state.page)?.[1] ?? "Today";
  return '<a class="skip-link" href="#workspace" data-action="skip-main">Skip to content</a><div class="shell"><aside class="sidebar '+(state.menu ? "open" : "")+'" aria-label="Main navigation"><a href="#today" class="brand" data-action="nav" data-key="today"><img src="/lockin/icon.svg" height="36" width="36" alt=""><span><b>LockIn</b><small>Placement planner</small></span></a><nav>'+navGroups.map(([group, keys]) => '<div class="nav-group"><p class="nav-label">'+e(group)+'</p>'+keys.map(key => {
    const caption = nav.find(item => item[0] === key)[1];
    return '<button class="nav-button '+(key === state.page ? "active" : "")+'" '+(key === state.page ? 'aria-current="page" ' : '')+'data-action="nav" data-key="'+key+'">'+icon(key,18)+e(caption)+'</button>';
  }).join("")+'</div>').join("")+
    '</nav><div class="sidebar-footer"><span class="connection"><i></i>'+ (state.preview ? "Browser-only preview" : "Supabase account")+'</span>'+
    button(state.theme === "light" ? "Dark theme" : "Light theme","theme",{icon:state.theme === "light" ? "moon" : "sun"})+
    (state.preview ? "" : button("Sign out","logout",{icon:"leave"}))+'</div></aside>'+
    '<main id="workspace" tabindex="-1"><div class="topbar"><div>'+tiny("menu","Open navigation","menu")+'<span>LockIn</span><b>/</b><strong>'+e(title)+'</strong></div><span class="timezone">India Standard Time</span></div>'+
    '<div class="content page-'+e(state.page)+'">'+(state.notice ? message(state.notice, state.error ? "error" : "success") : "")+contents+'</div></main></div>';
}
export function authView(configured) {
  const failed = new URL(location.href).searchParams.has("auth");
  return '<main class="auth-wrap"><section class="panel auth-card"><img src="/lockin/icon.svg" width="52" height="52" alt=""><h1>LockIn</h1><p>Plan your placement prep around college and gym.</p>'+
    (configured ? '<form data-form="auth">'+field("Email",input("email","","type=email required autocomplete=email maxlength=254"))+
      field("Password",input("password","","type=password required autocomplete=current-password maxlength=256"))+
      '<div class="form-actions"><button class="btn" type="submit" value="signup">Create account</button><button class="btn primary" type="submit" value="login">Sign in</button></div><p class="muted" id="auth-status" role="status">'+(failed ? "The confirmation link could not be accepted. Sign in or request a new link." : "")+'</p></form>' :
      message("Set the Supabase URL and publishable key in .env.local, then restart Next.js."))+'</section></main>';
}
function dayPicker(date) {
  return '<div class="date-rail">'+tiny("prev","Previous day","day-offset","-1")+field("Selected date",input("date",date,'type=date min=2000-01-02 max=2100-12-30 data-control=day'))+tiny("next","Next day","day-offset","1")+'</div>';
}
function weekPicker(date) {
  return '<div class="date-rail">'+tiny("prev","Previous week","day-offset","-7")+'<span>'+e(normalDate(weekDates(date)[0]))+' – '+e(normalDate(weekDates(date)[6]))+'</span>'+tiny("next","Next week","day-offset","7")+'</div>';
}
const todayActive = state => state.date >= START && state.date <= state.today;
const minuteFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const nowMinute = (at = Date.now()) => { const [h, m] = minuteFormat.format(at).split(":").map(Number); return h * 60 + m; };
const liveRow = (rows, minute) => rows.find(row => row.start <= minute && minute < row.start + row.minutes);
const span = rows => rows.length ? [Math.min(...rows.map(row => row.start)), Math.max(...rows.map(row => row.start + row.minutes))] : [0, 0];
export const nowPosition = (rows, minute) => { const [from, to] = span(rows); return to > from ? Math.max(0, Math.min(100, 100 * (minute - from) / (to - from))) : 0; };
const rowDone = (state, row) => row.subject === "gym" ? !!state.data.gym[state.date]?.done : !!row.done;
let introPending = true;
function timeline(state, day) {
  if (!day.rows.length) return "";
  const [from, to] = span(day.rows);
  const live = state.date === state.today;
  const minute = nowMinute();
  const pct = value => (100 * (value - from) / (to - from)).toFixed(3) + "%";
  const intro = introPending; introPending = false;
  return '<div class="tonight'+(intro ? " intro" : "")+'" aria-hidden="true"><div class="tonight-track">'+day.rows.map((row, index) =>
    '<i class="'+e(row.subject)+(rowDone(state,row) ? " done" : "")+'" style="--i:'+index+';left:'+pct(row.start)+';width:'+pct(from + row.minutes)+'" title="'+e(row.title)+'"></i>').join("")+
    (live && minute >= from && minute <= to ? '<b class="tonight-now" data-now-marker data-from="'+from+'" data-to="'+to+'" style="left:'+nowPosition(day.rows,minute).toFixed(3)+'%"></b>' : "")+
    '</div><div class="tonight-scale"><span>'+e(clock(from))+'</span><span>'+e(clock(to))+'</span></div></div>';
}
function hero(state, day, upcoming) {
  if (upcoming) return ["First routine on 23 December", "Your routine starts Wednesday.", "Preview your evening timetable and make it fit before college reopens."];
  const minute = nowMinute();
  if (state.date === state.today) {
    const current = liveRow(day.rows, minute);
    if (current) return ["Now until "+clock(current.start + current.minutes), current.title, current.subject === "break" ? "Take the break. The next block is lined up." : formatTime((current.start + current.minutes - minute) * 60)+" left in this block."];
    const next = day.rows.filter(row => row.start > minute).sort((a,b) => a.start - b.start)[0];
    if (next) return ["Next at "+clock(next.start), next.title, "Starts in "+formatTime((next.start - minute) * 60)+". Runs for "+formatTime(next.minutes * 60)+"."];
    return ["Tonight’s routine", "That’s the routine for today.", day.done+" of "+day.applicable.length+" missions complete. Add a note before you sleep."];
  }
  const study = day.rows.filter(row => STUDY.includes(row.subject)).reduce((sum,row) => sum + row.minutes, 0);
  return [labelDate(state.date,{weekday:"long",day:"numeric",month:"short"}), day.rows.length+" blocks on this day", formatTime(study * 60)+" of study planned."];
}
function agendaRows(state, day) {
  if (!day.rows.length) return empty("Your routine starts on Wednesday, 23 December.");
  const events = blockers(state.data,state.date);
  return '<div class="agenda">'+day.rows.map(row => {
    const study = STUDY.includes(row.subject);
    const off = row.subject === "gym" ? state.data.gym[state.date]?.split === "Rest" : study && day.day.rest;
    const done = row.subject === "gym" ? state.data.gym[state.date]?.done : row.done;
    const clash = events.find(event => overlaps(row,event));
    const actions = study && todayActive(state) && !off ?
      tiny("play","Focus on "+row.title,"focus-block",row.key)+tiny("plus","Log time for "+row.title,"log-block",row.key) :
      row.subject === "gym" ? tiny("gym","Open gym tracker","nav","gym") : "";
    const now = state.date === state.today && row === liveRow(day.rows, nowMinute());
    return '<div class="agenda-row '+e(row.subject)+(done ? " completed" : "")+(now ? " now" : "")+'"><div class="agenda-time"><strong>'+e(clock(row.start))+'</strong><small>'+e(clock(row.start+row.minutes))+'</small></div>'+badge(row.subject)+
      '<div class="agenda-name"><strong>'+e(row.title)+'</strong><small>'+(now ? '<b class="now-tag">Now</b>' : "")+(off ? "Rest day" : row.subject === "break" ? "Break" : row.subject === "gym" ? "Training" : "Study mission")+
      (clash ? ' · <span class="warn">Overlaps '+e(clash.title)+'</span>' : "")+'</small></div><span class="agenda-duration">'+e(formatTime(row.minutes * 60))+'</span>'+
      '<div class="row-actions">'+actions+(state.date >= state.today && !row.locked ? tiny("edit","Change "+row.title+" for this day","override",row.key) : "")+
      (study && todayActive(state) && !off ? '<input class="check" type="checkbox" data-control="mission" data-key="'+e(row.key)+'" aria-label="Complete '+e(row.title)+'"'+(done ? " checked" : "")+'>' : "")+'</div></div>';
  }).join("")+'</div>';
}
function stat(caption, value, foot, glyph, meter = "") {
  return '<section class="stat"><div><span>'+e(caption)+'</span>'+icon(glyph,17)+'</div><strong>'+e(value)+'</strong>'+meter+'<small>'+e(foot)+'</small></section>';
}
const meter = ratio => '<span class="meter" aria-hidden="true"><i style="width:'+Math.round(100 * Math.min(1, Math.max(0, ratio || 0)))+'%"></i></span>';
function segments(state, rows) {
  return rows.length ? '<span class="meter segs" aria-hidden="true">'+rows.map(row => '<i class="'+(rowDone(state,row) ? "on" : "")+'"></i>').join("")+'</span>' : meter(0);
}
function eventList(events, editable = true) {
  if (!events.length) return empty("No commitments here.");
  return '<ul class="data-list">'+events.map(item => '<li><div><strong>'+e(item.title)+'</strong><small>'+e(item.kind)+' · '+e(item.start === null ? "All day" : clock(item.start))+(item.done ? " · Done" : "")+'</small></div>'+
    (editable ? tiny("edit","Edit "+item.title,"event",item.id) : "")+'</li>').join("")+'</ul>';
}
export function todayView(state) {
  const { data, date, today } = state;
  const upcoming = today < START;
  const day = dayMetrics(data,date);
  const week = metrics(data,date,today);
  const streak = streaks(data,today);
  const pending = data.events.filter(row => row.date === date && !row.done);
  const first = data.logs.filter(row => row.date === date);
  return heading("Today", labelDate(date,{weekday:"long",day:"numeric",month:"long",year:"numeric"}), dayPicker(date))+
    (([kicker, title, line]) => '<section class="today-banner"><div class="today-banner-top"><div><div class="eyebrow"><i></i>'+e(kicker)+'</div><h2>'+e(title)+'</h2><p>'+e(line)+'</p></div>'+
    button(upcoming ? "Edit timetable" : "Start focus", "nav",{class:"primary", icon:upcoming ? "edit" : "play", key:upcoming ? "timetable" : "focus"})+'</div>'+timeline(state,day)+'</section>')(hero(state,day,upcoming))+
    '<div class="stats">'+stat("Day completion",day.day.rest ? "Rest day" : percentage(day.done,day.applicable.length)+"%",day.done+" of "+day.applicable.length+" missions complete","check",day.day.rest ? meter(0) : segments(state,day.applicable))+
    stat("Weekly study",formatTime(week.actual),formatTime(week.planned)+" planned this week","focus",meter(week.actual / (week.planned || 1)))+
    stat("Study streak",streak.current+" days","Best streak · "+streak.longest+" days","weekly",meter(streak.current / (streak.longest || 1)))+'</div>'+
    '<div class="columns"><div class="main-column">'+panel("Daily timetable", "Time blocks and study missions", agendaRows(state,day),button("Timetable","nav",{key:"timetable",icon:"arrow"}))+schedulePanel(state)+
    panel("Study log",null,first.length ? '<ul class="data-list">'+first.map(log => '<li><div><strong>'+e(SUBJECTS[log.subject])+' · '+e(formatTime(log.seconds))+'</strong><small>'+ e(log.source === "focus" ? "Focus session" : (log.note || "Manual entry"))+'</small></div>'+ (log.source === "manual" ? tiny("edit","Edit study log","log-edit",log.id) : tiny("close","Delete focus log","log-delete",log.id))+'</li>').join("")+'</ul>' : empty("No study time logged for this date."),button("Log minutes","log",{icon:"plus",disabled:!todayActive(state)}))+'</div><div class="side-column">'+
    panel("Weekly study by subject", "Actual time / planned time", subjectProgress(week), tiny("arrow","Open weekly progress","nav","weekly"))+
    panel("Commitments", null, eventList(pending), tiny("plus","Add commitment","event"))+
    panel("Daily notes",null, date < START ? empty("Notes open with your first study day.") : form("day",field("Reflection",textarea("notes",day.day.notes,"What did you learn?"))+
      '<label class="check-label"><input class="check" type="checkbox" name="rest" '+(day.day.rest ? "checked " : "")+(date < today || day.study.some(row => row.locked) ? "disabled " : "")+'> Study rest day</label>',"Save notes"))+'</div></div>'+todayLearning(state);
}
function subjectProgress(week) {
  return '<div class="subject-progress">'+week.subjects.map(row =>
    '<div><header><span>'+dot(row.subject)+e(SUBJECTS[row.subject])+'</span><small>'+e(formatTime(row.actual))+' / '+e(formatTime(row.planned))+'</small></header><div class="bar '+row.subject+'" role="progressbar" aria-label="'+e(SUBJECTS[row.subject])+'" aria-valuenow="'+Math.min(100,percentage(row.actual,row.planned))+'"><i style="width:'+Math.min(100,percentage(row.actual,row.planned))+'%"></i></div></div>').join("")+'</div>';
}
export function weeklyView(state) {
  const week = metrics(state.data,state.date,state.today);
  return heading("Weekly progress","Your Kolkata study week, Monday through Sunday.",weekPicker(state.date))+
    '<div class="stats">'+stat("Planned study",formatTime(week.planned),"Effective study timetable","timetable")+stat("Actual study",formatTime(week.actual),"Manual entries and focus time","focus")+
    stat("Consistency",week.consistency === null ? "—" : week.consistency+"%",week.missed+" missed required missions","weekly")+'</div><div class="columns">'+
    panel("Daily breakdown","Planned and actual study time",'<div class="week-table" role="table" aria-label="Daily study totals"><div class="week-head" role="row"><span role="columnheader">Day</span><span role="columnheader">Planned</span><span role="columnheader">Actual</span><span role="columnheader">Study completion</span></div>'+
    week.rows.map(row => '<div role="row"><span role="cell">'+button(normalDate(row.date),"open-day",{key:row.date,class:"linkish"})+'</span><span role="cell">'+e(formatTime(row.planned))+'</span><span role="cell">'+e(formatTime(row.actual))+'</span><span role="cell">'+(row.day.rest ? "Rest" : row.study.length ? row.studyDone+" / "+row.study.length : "—")+'</span></div>').join("")+'</div>')+
    panel("Subject breakdown","Actual time / planned time",subjectProgress(week))+'</div>';
}
export function scheduleView(state) {
  const { draft } = state;
  const conflicts=state.schedulePreview?weeklyConflicts(state.data,draft):[];
  const preview=state.schedulePreview?
    '<div class="learning-card"><strong>First seven days from the effective date</strong>'+
    (conflicts.length?conflicts.map(({date,row,other,minutes})=>'<p>'+e(date)+' · '+e(row.title)+' overlaps '+e(other.title)+' by '+minutes+' min.</p>').join('')+
    '<label class="check-label"><input type="checkbox" name="keep_conflicts"> Save with these conflicts unresolved</label>':'<p>No overlaps detected.</p>')+'</div>':'';
  const items = draft.blocks.filter(item => item.day === draft.day).sort((a,b) => a.start-b.start);
  const weekdays = '<div class="days" aria-label="Weekday">'+DAYS.map((day,index) => '<button type="button" class="day-tab '+(index === draft.day ? "selected" : "")+'" aria-pressed="'+(index === draft.day)+'" data-action="schedule-day" data-key="'+index+'">'+day.slice(0,3)+'</button>').join("")+'</div>';
  return heading("Weekly timetable","Edit your recurring week. Logged and completed missions keep their original slots.")+
    '<div class="columns settings"><div>'+panel("Recurring blocks",DAYS[draft.day],weekdays+
    '<div class="schedule-editor">'+items.map(item => '<div class="editor-row" data-row="'+e(item.key)+'">'+
      field("Activity",select("subject",subjects(["break",...Object.keys(SUBJECTS)]),item.subject,'data-block="subject"'))+
      field("Label",input("title",item.title,'required maxlength=80 data-block="title"'))+
      field("Start",input("start",fromMinute(item.start),'type=time required data-block="start"'))+
      field("Minutes",input("minutes",item.minutes,'type=number min=1 max=1440 required data-block="minutes"'))+
      tiny("close","Remove "+item.title,"remove-block",item.key)+'</div>').join("")+'</div><div class="panel-footer">'+button("Add block","add-block",{icon:"plus"})+'</div>')+
    '</div>'+panel("Apply timetable",null,form("schedule",field("Effective date",input("effective",draft.effective,'type=date required max=2100-12-31 min="'+e(state.today > START ? state.today : START)+'" data-control="effective"'))+
    '<div class="schedule-summary">'+DAYS.map((label,index) => {
      const total = draft.blocks.filter(row => row.day === index && STUDY.includes(row.subject)).reduce((sum,row) => sum + row.minutes*60,0);
      return '<div><span>'+label+'</span><strong>'+e(formatTime(total))+'</strong></div>';
    }).join("")+'</div><p class="muted">This version applies from the effective date until the next saved version.</p>'+preview,"Save timetable",button("Load date’s plan","reset-draft")+button("Preview conflicts","schedule-preview")))+'</div>';
}
export function calendarView(state) {
  return heading("Calendar","College deadlines, exams, interviews and tasks.",button("Add event","event",{icon:"plus",class:"primary"}))+
    '<div class="calendar-nav">'+weekPicker(state.date)+'</div>'+panel("Week agenda",null,'<div class="calendar-grid">'+weekDates(state.date).map(date =>
      '<section><header><strong>'+e(normalDate(date))+'</strong>'+tiny("plus","Add event on "+normalDate(date),"event-date",date)+'</header>'+
      eventList(state.data.events.filter(row => row.date === date))+'<div class="calendar-missions">'+plan(state.data,date).filter(row => row.subject !== "break").map(row => '<span>'+dot(row.subject)+e(clock(row.start))+' · '+e(row.title)+'</span>').join("")+'</div>'+
      button("Open day","open-day",{key:date,class:"linkish"})+'</section>').join("")+'</div>');
}
export function gymView(state) {
  const workout = state.workoutDraft;
  const writable = state.date <= state.today;
  return heading("Gym tracker",labelDate(state.date),dayPicker(state.date))+
    '<div class="columns">'+panel("Training log",writable ? "Track your training split and session notes." : "Workout logging opens on this date.",
     form("workout",field("Training split",select("split",SPLITS.map(split=>[split,split]),workout.split,'data-control="gym-split"'))+
     '<label class="check-label"><input class="check" type="checkbox" name="done" data-control="gym-done"'+(workout.done?" checked":"")+(workout.split==="Rest"?" disabled":"")+'> Workout completed</label>'+
     field("Workout notes",'<textarea name="notes" maxlength="4000" data-control="gym-notes" placeholder="How did the workout go?">'+e(workout.notes)+'</textarea>'),
     "Save workout").replace('type="submit"',writable?'type="submit"':'type="submit" disabled'))+
    panel("Exercises","Add sets and reps for this workout.",
      (workout.exercises.length ? '<div class="exercise-list">'+workout.exercises.map((row,index) => '<div data-exercise="'+index+'">'+
      field("Exercise",input("exercise",row.name,'maxlength=100 data-ex-field="name"'))+
      field("Sets",input("sets",row.sets,'type=number min=1 max=99 data-ex-field="sets"'))+
      field("Reps",input("reps",row.reps,'maxlength=30 data-ex-field="reps"'))+tiny("close","Remove exercise","exercise-remove",String(index))+'</div>').join("")+'</div>' : empty("No exercises added."))+
      '<div class="panel-footer">'+button("Add exercise","exercise-add",{icon:"plus",disabled:!writable || workout.exercises.length>=50})+'</div>')+'</div>';
}
export const timerText = (timer) => {
  const seconds = timerSeconds(timer);
  return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
};
export function timerProgress(timer) {
  if (!timer.id) return 0;
  const total = 60 * (timer.phase === "break" ? (timer.long ? timer.longBreak ?? 15 : timer.breakMinutes) : timer.minutes);
  return total ? Math.max(0, Math.min(1, 1 - timerSeconds(timer) / total)) : 0;
}
export function focusView(state) {
  const { timer } = state;
  const available = state.today >= START;
  const ready = !timer.id;
  const controls = ready ? (available ? form("timer-start",'<div class="inline-fields">'+field("Subject",select("subject",subjects(STUDY),timer.subject,timer.key ? "disabled" : ""))+
    field("Focus minutes",input("minutes",timer.minutes,'type=number min=1 max=180 required'))+
    field("Break minutes",input("breakMinutes",timer.breakMinutes,'type=number min=1 max=60 required'))+
    field("Long break minutes",input("longBreak",timer.longBreak??15,'type=number min=1 max=120 required'))+
    field("Long break after sessions",input("cycle",timer.cycle??4,'type=number min=1 max=20 required'))+
    field("Topic (optional)",input("topic",timer.topic,'maxlength=160'))+'</div>',"Start focus",timer.key ? button("Use any subject","timer-unlink") : "") : empty("Focus logging opens on 23 December.")) :
    '<div class="form-actions center">'+(timer.pending ? button("Retry saving","timer-retry",{class:"primary"}) :
      (timer.started ? button("Pause","timer-pause",{class:"primary"}) : button("Resume","timer-resume",{class:"primary"}))+
      button(timer.phase === "break" ? "Skip break" : "Stop","timer-stop"))+'</div>';
  return heading("Focus timer","Log each focus segment to a subject.")+
    '<section class="panel focus-panel"><div class="focus-display'+(timer.phase === "break" ? " resting" : "")+(timer.started ? " running" : "")+'"><span>'+e(timer.pending ? "Session waiting to sync" : timer.phase === "break" ? (timer.long ? "Long break" : "Break") : timer.key ? SUBJECTS[timer.subject] + " mission" : "Focus session")+'</span><div class="focus-ring" data-timer-ring style="--p:'+timerProgress(timer).toFixed(4)+'"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="100"/><circle class="fill" cx="50" cy="50" r="46" pathLength="100"/></svg><strong id="timer-display">'+e(timerText(timer))+'</strong></div><small>'+e(timer.phase === "break" ? "Break minutes are excluded from study totals." : "Focus minutes are logged when a segment finishes.")+'</small></div>'+controls+'</section>'+
    panel("Focus history","Sessions in the selected week",state.data.logs.filter(row=>row.source==='focus').map(row=>
      '<div class="learning-card"><p>'+e(row.date)+' · '+e(SUBJECTS[row.subject])+' · '+e(formatTime(row.seconds))+' · '+e(row.note)+'</p>'+
      button('Edit focus entry','focus-edit',{key:row.date+'/'+row.id,disabled:state.plannerError})+' '+
      button('Delete focus entry','focus-delete',{key:row.date+'/'+row.id})+'</div>').join('') || empty("No focus sessions logged."));
}
export function modalMarkup(type, state, meta = {}) {
  if (type === 'learning-item' || type === 'learning-resource') return learningModal(type, state, meta);
  const date = meta.date ?? state.date;
  if (type==='focus-edit') return ['Edit focus entry',form('focus-edit',
    field('Seconds',input('seconds',meta.log.seconds,'type=number min=1 max=86400 required'))+
    field('Notes',input('note',meta.log.note,'maxlength=500')),'Save focus entry')];
  if (type === "log") {
    const row = meta.log;
    const subject = meta.mission?.subject ?? row?.subject ?? STUDY[0];
    return ["Log study time",form("log",field("Subject",select("subject",subjects(STUDY),subject,meta.mission || row?.mission_key ? "disabled" : ""))+
      field("Minutes",input("minutes",row ? Math.round(row.seconds/60) : 30,'type=number min=1 max=1440 required'))+
      field("Notes",input("note",row?.note ?? "",'maxlength=500 placeholder="Optional"')),"Save time",
      row ? button("Delete entry","log-delete",{key:row.id,class:"danger"}) : "")];
  }
  if (type === "override") {
    const row = meta.row;
    return ["Edit this day’s block",form("override",field("Start time",input("start",fromMinute(row.start),'type=time required'))+
      field("Minutes",input("minutes",row.minutes,'type=number min=1 max=1440 required'))+
      (!state.plannerError?'<label class="check-label"><input type="checkbox" name="allow_conflict"> Keep this time even if a commitment overlaps</label>':''),"Save this date",
      state.data.overrides.some(item => item.key === row.key && item.date === date) ? button("Restore timetable","override-reset",{key:row.key}) : "")];
  }
  const event = meta.event;
  const eventMeta=state.data.planner?.events.find(row=>row.id===event?.id);
  return [event ? "Edit event" : "Add calendar event",form("event",field("Title",input("title",event?.title ?? "",'required maxlength=100'))+
    '<div class="inline-fields">'+field("Type",select("kind",EVENT_TYPES.map(value=>[value,value]),event?.kind ?? "Task"))+
    field("Date",input("date",date,'type=date required min=2000-01-01 max=2100-12-31'))+
    field("Start time (optional)",input("start",event?.start == null ? "" : fromMinute(event.start),'type=time'))+
    field("Minutes if timed",input("minutes",eventMeta?.minutes ?? event?.minutes ?? 30,'type=number min=1 max=1440'))+'</div>'+
    (!state.plannerError?'<label class="check-label"><input type="checkbox" name="blocking" '+(eventMeta?.blocking===false?'':'checked')+'> Blocks study and gym time</label>':'')+
    field("Notes",textarea("notes",event?.notes ?? ""))+
    '<label class="check-label"><input type="checkbox" class="check" name="done"'+(event?.done ? " checked" : "")+'> Completed</label>',"Save event",
    event ? button("Delete event","event-delete",{key:event.id,class:"danger"}) : "")];
}
export function scheduleDraft(state, date = state.date) {
  const effective = date < state.today ? state.today : date < START ? START : date;
  return { effective, day: weekday(date), blocks: structuredClone(versionFor(state.data,effective)?.blocks ?? []),
    expected: Math.max(...state.data.versions.map(version=>version.revision)) };
}

