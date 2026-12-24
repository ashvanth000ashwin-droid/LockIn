import {
  START, SUBJECTS, STUDY, addDays, collectTimer, dateKey, dayMetrics, emptyGym,
  initial, timeline, timerSeconds, toMinute, validateSchedule, overlaps,
} from "./domain.mjs";
import { cloud, preview } from "./adapter.mjs";
import { blockers, conflictSuggestions, emptyPlanner } from './planner.mjs';
import { plannerModal, previewPlanner, weeklyConflicts } from './planner-views.mjs';
import { learningView } from './learning-views.mjs';
import { createCoach } from './coach.mjs';
import { analyticsView,backupView } from './report-views.mjs';
import { emptyReview,heatRange,reportRange,validateReview } from './reports.mjs';
import { BACKUP_LIMIT,decodeBackup,encodeBackup } from './backup.mjs';
import { weekOf } from './domain.mjs';
import { catalogItems, emptyLearning, topicGroups, validateLearningItem, validateResource } from './learning.mjs';
import {
  authView, calendarView, e, focusView, gymView, icon, modalMarkup, scheduleDraft,
  nowMinute, scheduleView, shell, timerProgress, timerText, todayView, weeklyView,
} from "./views.mjs";

const root = document.getElementById("app");
const isPreview = root.dataset.preview === "true";
const configured = root.dataset.configured === "true";
const invoke = isPreview ? preview : cloud;
const user = root.dataset.user;
const timerKey = "lockin.timer.v1:" + (user || "preview");
const themeKey = "lockin.theme.v1";
const timerDefault = (subject = "dsa", minutes = 25, breakMinutes = 5) => ({
  subject, minutes, breakMinutes, key: null, date: null, id: null, phase: "work",
  started: null, remaining: minutes * 60, pieces: [], pending: false,
});
function readTimer() {
  try { return JSON.parse(localStorage.getItem(timerKey)) ?? timerDefault(); }
  catch { return timerDefault(); }
}
function readTheme() {
  try { return localStorage.getItem(themeKey) ?? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"); }
  catch { return "dark"; }
}
const currentDate = () => dateKey();
const defaultDate = () => currentDate() < START ? START : currentDate();
const coach = createCoach({render,preview:isPreview,isActive:()=>state.page==='coach'});
const views = { today: todayView, timetable: scheduleView, calendar: calendarView, weekly: weeklyView, focus: focusView, gym: gymView,
  dsa: learningView, cs: learningView, design: learningView, stack: learningView, revisions: learningView, resources: learningView,
  analytics:analyticsView,backups:backupView,coach:coach.view };
const hashPage = () => Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : "today";
const state = {
  preview: isPreview, page: hashPage(), today: currentDate(), date: defaultDate(),
  data: initial(), draft: null, workoutDraft: null, timer: readTimer(),
  theme: readTheme(), notice: "", error: false, menu: false, ready: false,
  learningFilter: { query: '', subject: 'all', status: 'all' }, learningError: '',
  analytics:{date:defaultDate(),period:'week',result:null,error:''},backupDraft:null,
};
let busy = false;
let dialog = null;
let modal = null;
let settling = false;
let nextSync = 0;

function render() {
  document.documentElement.dataset.theme = state.theme;
  if (!isPreview && !user) { root.innerHTML = authView(configured); return; }
  if (!state.ready) {
    root.innerHTML = state.error
      ? '<main class="auth-wrap"><section class="panel auth-card"><h1>Couldn’t load LockIn</h1><p role="alert">'+e(state.notice)+'</p><button class="btn primary" data-action="retry">Retry</button> <button class="btn" data-action="logout">Sign out</button></section></main>'
      : '<div class="boot" role="status">Loading LockIn…</div>';
    return;
  }
  const old = document.activeElement;
  const focusId = old instanceof HTMLElement && root.contains(old) ? [old.dataset.action,old.dataset.key,old.dataset.control] : null;
  root.innerHTML = shell(state, views[state.page](state));
  if (focusId?.some(Boolean)) {
    const match = [...root.querySelectorAll("[data-action],[data-control]")].find(el =>
      el.dataset.action === focusId[0] && el.dataset.key === focusId[1] && el.dataset.control === focusId[2]);
    match?.focus({ preventScroll: true });
  }
}
function setNotice(text = "", error = false) { state.notice = text; state.error = error; }
function persistTimer() {
  try { localStorage.setItem(timerKey, JSON.stringify(state.timer)); }
  catch { setNotice("Local storage is unavailable. Keep this tab open during your timer.",true); }
}
async function load(date = state.date) {
  const value = await invoke("load",{ date });
  state.date = date;
  state.today = currentDate();
  state.data = value;
  try { state.data.planner = await invoke('planner_load'); state.plannerError = false; }
  catch { state.data.planner = emptyPlanner(); state.plannerError = true; }
  try { state.data.learning = await invoke('learning_load'); state.learningError = ''; }
  catch { state.data.learning = emptyLearning(); state.learningError = 'Check the connection and try again.'; }
  if (!state.draft) state.draft = scheduleDraft(state);
  if (!state.workoutDraft) state.workoutDraft = structuredClone(value.gym[date] ?? emptyGym());
}
async function init() {
  if (!isPreview && !user) { render(); return; }
  try { await load(); state.ready = true; }
  catch (error) { setNotice(error.message,true); }
  render();
  if (state.ready && state.page==='analytics') void refreshAnalytics();
  if (state.ready && state.page==='coach') void coach.enter();
  updateTimer();
}
async function run(action, { modalError = false } = {}) {
  if (busy) return;
  busy = true;
  try { setNotice(); await action(); render(); }
  catch (error) {
    if (modalError && dialog) dialogError(error.message);
    else { setNotice(error.message,true); render(); }
  } finally { busy = false; }
}
async function save(action, args, note, options = {}) {
  await run(async () => {
    await invoke(action, args);
    if (options.close) closeModal();
    await load();
    setNotice(note);
  }, { modalError: !!options.close });
}
function setPage(page) {
  if (!Object.hasOwn(views,page)) return;
  if (page === "timetable" && state.page !== page) state.draft = scheduleDraft(state);
  if (page === "gym" && state.page !== page) state.workoutDraft = structuredClone(state.data.gym[state.date] ?? emptyGym());
  state.page = page;
  state.learningFilter = { query: '', subject: 'all', status: 'all' };
  state.menu = false;
  history.replaceState(null,"","#"+page);
  render();
  if(page==='analytics') void refreshAnalytics();
  if(page==='coach') void coach.enter();
}
async function loadAnalytics() {
  const config=state.analytics;
  const {date,period}=config;
  const selected=reportRange(date,period);
  const week=reportRange(date,'week');
  const heat=heatRange(date);
  const [start]=[selected.start,week.start,heat.start].sort();
  const end=[selected.end,week.end,heat.end].sort().at(-1);
  try { config.result=await invoke('reporting_load',{start,end,week:weekOf(date)});config.error=''; }
  catch(error) {config.result=null;config.error=error.message;throw error;}
}
async function refreshAnalytics() {
  if(busy) return;
  await run(async()=>{await load();await loadAnalytics();});
}
async function jump(date, page) {
  if (!date || date < "2000-01-02" || date > "2100-12-30") return;
  await run(async () => {
    await load(date);
    state.workoutDraft = structuredClone(state.data.gym[date] ?? emptyGym());
    if (page) setPage(page);
  });
}
function openModal(kind, meta = {}) {
  closeModal();
  modal = { kind, ...meta };
  const [title, contents] = ['planner','catch-up'].includes(kind) ? plannerModal(state,modal) : modalMarkup(kind,state,meta);
  dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label",title);
  dialog.innerHTML = '<header><h2>'+e(title)+'</h2><button type="button" class="icon-button" aria-label="Close dialog" data-action="modal-close">'+icon("close")+'</button></header><p class="dialog-error" role="alert"></p>'+contents;
  dialog.addEventListener("close",closeModal,{ once:true });
  document.body.append(dialog);
  dialog.showModal();
}
// Errors sit at the top of the dialog; scroll there so a long form never hides them.
function dialogError(text) {
  const target = dialog?.querySelector(".dialog-error");
  if (!target) return;
  target.textContent = text;
  dialog.scrollTo({ top: 0 });
}
function closeModal() { dialog?.remove(); dialog = null; modal = null; }

function findLearning(key) {
  return state.data.learning.items.find(row => row.id === key) ?? ['cs', 'design', 'stack'].flatMap(subject => catalogItems(state.data.learning, subject)).find(row => row.topic_key === key);
}
function learningPayload(row) {
  return { ...row, id: row.id ?? crypto.randomUUID(), expected: row.revision ?? 0 };
}

function clipTimer() {
  const timer = state.timer;
  const now = Date.now();
  for (const part of collectTimer(timer,now)) {
    const saved = timer.pieces.find(item => item.date === part.date);
    if (saved) saved.seconds += part.seconds;
    else timer.pieces.push(part);
  }
  timer.remaining = timerSeconds(timer,now);
  timer.started = null;
  persistTimer();
}
async function finishTimer(autoBreak = false) {
  const timer = state.timer;
  if (!timer.id || settling) return;
  if (!timer.pending) {
    clipTimer();
    if (timer.phase === "break" || !timer.pieces.length) {
      state.timer = resetTimer(timer);
      persistTimer(); render(); return;
    }
    timer.pending = true;
    timer.autoBreak = autoBreak;
    persistTimer();
  }
  settling = true;
  try {
    await invoke("planner_focus",{
      id:timer.id,date:timer.date,subject:timer.subject,source:"focus",entries:timer.pieces,
      mission_date:timer.key ? timer.date : null,mission_key:timer.key,note:timer.topic??'',
    });
    let next = resetTimer(timer);
    if (timer.autoBreak) {
      next.completed++;
      const long=next.completed%next.cycle===0;
      next = { ...next, phase:"break", long, id:crypto.randomUUID(), started:Date.now(), remaining:(long?next.longBreak:next.breakMinutes)*60 };
    }
    const shared=readTimer();
    if (shared.id!==timer.id) { state.timer=shared; return; }
    state.timer = next;
    persistTimer();
    setNotice("Focus time saved.");
    await load();
  } catch (error) { nextSync=Date.now()+15000; setNotice(error.message,true); }
  finally { settling = false; render(); }
}
function resetTimer(timer) {
  return {...timerDefault(timer.subject,timer.minutes,timer.breakMinutes),longBreak:timer.longBreak??15,
    cycle:timer.cycle??4,completed:timer.completed??0,topic:timer.topic??''};
}
function updateTimer() {
  if (!state.ready) return;
  const timer = state.timer;
  if (timer.pending && navigator.onLine && Date.now()>=nextSync) void finishTimer();
  if (timer.id && timer.started && timerSeconds(timer) === 0) void finishTimer(timer.phase === "work");
  const display = document.getElementById("timer-display");
  if (display) display.textContent = timerText(timer);
  const ring = document.querySelector("[data-timer-ring]");
  if (ring) ring.style.setProperty("--p", timerProgress(timer).toFixed(4));
  const marker = document.querySelector("[data-now-marker]");
  if (marker) {
    const from = Number(marker.dataset.from), to = Number(marker.dataset.to), minute = nowMinute();
    marker.style.left = (100 * Math.max(0, Math.min(1, (minute - from) / (to - from)))).toFixed(3) + "%";
  }
}
function copyWeeklyValue(element) {
  const row = state.draft?.blocks.find(item => item.day === state.draft.day && item.key === element.closest("[data-row]")?.dataset.row);
  if (!row) return;
  const name = element.dataset.block;
  row[name] = name === "start" ? toMinute(element.value) : name === "minutes" ? Number(element.value) : element.value;
  if (name === "subject") {
    row.title = SUBJECTS[element.value] ?? "Break";
    render();
  }
}

document.addEventListener("click", event => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  event.preventDefault();
  const { action, key } = control.dataset;
  const { data, date, timer } = state;
  if (action==='skip-main') document.getElementById('workspace')?.focus();
  if (action === "nav") setPage(key);
  if (action==='backup-export') void run(async()=>{
    const backup=await invoke('backup_export');
    const contents=encodeBackup(backup,key);
    const file=new Blob([contents],{type:key==='csv'?'text/csv;charset=utf-8':'application/json'});
    const url=URL.createObjectURL(file);
    const link=document.createElement('a');
    link.href=url;
    link.download='lockin-backup-'+currentDate()+'.'+key;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice('Workspace backup prepared.');
  });
  if (action === 'planner-open' || action === 'planner-edit-exam') {
    const existing=data.planner.plans.find(row=>action==='planner-edit-exam'?row.mode==='exam' && row.key===key:row.mode==='recovery' && row.date===date && key==='recovery');
    const mode=existing?.mode??key;
    let settings=existing?.settings;
    if (mode==='exam' && settings?.date<state.today) {
      const historical=data.planner.plans.filter(row=>row.key===existing.key && row.date<state.today);
      const planned=historical.flatMap(row=>row.rows).filter(row=>row.key==='exam-'+existing.key).reduce((sum,row)=>sum+row.minutes,0);
      settings={...settings,date:state.today,effort:Math.max(1,settings.effort-planned)};
    }
    openModal('planner',{mode,date:date<state.today?defaultDate():date,key:existing?.key??crypto.randomUUID(),settings});
  }
  if (action === 'planner-apply' && modal?.plans) void save('planner_plans',{mode:modal.mode,key:modal.key,plans:modal.plans},'Schedule preview applied.',{close:true});
  if (action.startsWith('planner-clear') && confirm('Remove these future schedule adjustments?')) {
    const mode=action==='planner-clear-exam'?'exam':action==='planner-clear-move'?'move':'recovery';
    void save('planner_clear',{mode,key,date},'Schedule adjustments removed.');
  }
  if (action === 'planner-suggest') {
    const rows=timeline(data,date);
    const conflict=conflictSuggestions(rows,blockers(data,date)).find(item=>item.row.key===key && item.suggestion);
    if (conflict) openModal('override',{row:{...conflict.row,...conflict.suggestion}});
  }
  if (action === 'planner-catch') {
    const [sourceDate]=key.split('/');
    const source=timeline(data,sourceDate).find(row=>row.id===key);
    if (source) openModal('catch-up',{source,date:date>=state.today?date:defaultDate()});
  }
  if (action === 'learning-retry') void run(async () => { await load(); if (state.learningError) throw Error(state.learningError); });
  if (action === 'learning-new') openModal('learning-item', { item: { subject: 'dsa', kind: 'problem', title: '', group_name: 'Arrays & hashing', difficulty: 'Easy', status: 'not-started', confidence: 0, minutes: 15, notes: '', url: '', next_review: null, revision: 0 } });
  if (action === 'topic-new') openModal('learning-item', { item: { subject: key, kind: 'custom', topic_key: null, title: '', group_name: topicGroups(key)[0], difficulty: null, status: 'completed', confidence: 0, minutes: 15, notes: '', url: '', next_review: null, revision: 0 } });
  if (action === 'learning-edit') openModal('learning-item', { item: findLearning(key) });
  if (action === 'resource-new') openModal('learning-resource');
  if (action === 'resource-edit') openModal('learning-resource', { resource: data.learning.resources.find(row => row.id === key) });
  if (action === 'learning-review' || action === 'learning-again') {
    const row = findLearning(key);
    if (row) void save('learning_review', { id: row.id, expected: row.revision, again: action === 'learning-again' }, 'Revision recorded. Record actual study time with your existing log or timer.');
  }
  if (action === 'learning-delete' && confirm('Delete this entry, or reset this roadmap topic, along with its revision progress?')) {
    const row = findLearning(key);
    void save('learning_delete_item', { id: row.id, expected: row.revision }, 'Learning progress removed.', { close: true });
  }
  if (action === 'resource-delete' && confirm('Delete this resource?')) {
    const row = data.learning.resources.find(row => row.id === key);
    void save('learning_delete_resource', { id: row.id, expected: row.revision }, 'Resource deleted.', { close: true });
  }
  if (action === "menu") { state.menu = !state.menu; render(); }
  if (action === "theme") {
    state.theme = state.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(themeKey,state.theme); } catch {}
    render();
  }
  if (action === "day-offset") void jump(addDays(date,Number(key)));
  if (action === "open-day") void jump(key,"today");
  if (action === "retry") { setNotice(); render(); void init(); }
  if (action === "logout") void run(async () => { await invoke("logout"); location.assign("/"); });
  if (action === "schedule-day") { state.draft.day = Number(key); render(); }
  if (action === 'schedule-preview') { state.schedulePreview=true; render(); }
  if (action === "reset-draft") {
    if (!state.draft.effective) { setNotice("Choose an effective date first.",true); render(); return; }
    state.draft = scheduleDraft(state,state.draft.effective); render();
  }
  if (action === "add-block") {
    const draft = state.draft;
    const end = Math.max(0,...draft.blocks.filter(row=>row.day===draft.day).map(row=>row.start+row.minutes));
    draft.blocks.push({ day:draft.day,key:crypto.randomUUID(),title:"New block",subject:"break",start:end <= 1410 ? end : 0,minutes:30 });
    render();
  }
  if (action === "remove-block") { state.draft.blocks = state.draft.blocks.filter(row => row.day !== state.draft.day || row.key !== key); render(); }
  if (action === "log") openModal("log");
  if (action === "log-block") openModal("log",{mission:timeline(data,date).find(row=>row.key===key)});
  if (action === "log-edit") openModal("log",{log:data.logs.find(row=>row.date===date && row.id===key)});
  if (action === "log-delete" && confirm("Delete this study entry?")) void save("delete_log",{date,id:key},"Study entry deleted.",{close:true});
  if (action==='focus-edit' || action==='focus-delete') {
    const [logDate,id]=key.split('/');
    if (action==='focus-edit') openModal('focus-edit',{log:data.logs.find(row=>row.id===id && row.date===logDate)});
    else if (confirm('Delete this focus entry?')) void save('delete_log',{date:logDate,id},'Focus entry deleted.');
  }
  if (action === "focus-block") {
    if (timer.id) { setNotice("Finish or stop the current timer first."); setPage("focus"); return; }
    const row = timeline(data,date).find(item=>item.key===key);
    state.timer = { ...resetTimer(timer),subject:row.subject,minutes:Math.min(25,row.minutes),key,date };
    persistTimer(); setPage("focus");
  }
  if (action === "override") openModal("override",{row:timeline(data,date).find(row=>row.key===key)});
  if (action === "override-reset") void save(state.plannerError?"override":"planner_adjust",{date,key,reset:true},"Block restored.",{close:true});
  if (action === "event") {
    const item = data.events.find(row=>row.id===key);
    openModal("event",{date:item?.date ?? date,event:item});
  }
  if (action === "event-date") openModal("event",{date:key});
  if (action === "event-delete" && confirm("Delete this event?")) void save(state.plannerError?"delete_event":"planner_delete_event",{date,id:key},"Event deleted.",{close:true});
  if (action === "modal-close") closeModal();
  if (action === "exercise-add") { state.workoutDraft.exercises.push({name:"",sets:3,reps:""}); render(); }
  if (action === "exercise-remove") { state.workoutDraft.exercises.splice(Number(key),1); render(); }
  if (action === "timer-unlink") { state.timer = resetTimer(timer); persistTimer(); render(); }
  if (action === "timer-pause") { clipTimer(); render(); }
  if (action === "timer-resume") { timer.started=Date.now(); persistTimer(); render(); }
  if (action === "timer-retry") void finishTimer();
  if (action === "timer-stop") {
    if (timer.phase === "break") void finishTimer();
    else {
      clipTimer();
      if (timer.pieces.length && confirm("Save the focus time you’ve completed?")) void finishTimer();
      else if (!timer.pieces.length || confirm("Discard this focus session?")) {
        state.timer=resetTimer(timer); persistTimer(); render();
      } else render();
    }
  }
});
document.addEventListener("input",event=>{
  const element=event.target;
  if (element.closest('[data-form="planner-preview"]') && modal?.plans) {
    modal.plans=null;
    element.closest('form').querySelector('[data-plan-diff]').textContent='Preview the updated settings before applying.';
  }
  if (element.dataset.block && element.dataset.block!=="subject") copyWeeklyValue(element);
  if (element.dataset.control==="effective") state.draft.effective=element.value;
  if (element.dataset.control==="gym-notes") state.workoutDraft.notes=element.value;
  if (element.dataset.exField) {
    const row=state.workoutDraft.exercises[Number(element.closest("[data-exercise]").dataset.exercise)];
    row[element.dataset.exField]=element.dataset.exField==="sets" ? Number(element.value) : element.value;
  }
});
document.addEventListener("change",event=>{
  const element=event.target;
  if (element.dataset.block==="subject") copyWeeklyValue(element);
  if (element.dataset.control==="day" && element.validity.valid) void jump(element.value);
  if (element.dataset.control==="mission") void save("mission",{date:state.date,key:element.dataset.key,done:element.checked},element.checked ? "Mission completed." : "Mission reopened.");
  if (element.dataset.control==="gym-split") {
    state.workoutDraft.split=element.value;
    if (element.value==="Rest") state.workoutDraft.done=false;
    render();
  }
  if (element.dataset.control==="gym-done") state.workoutDraft.done=element.checked;
  if (element.dataset.control === 'learning-check') {
    const row = findLearning(element.dataset.key);
    void save('learning_item', { ...learningPayload(row), status: element.checked ? 'completed' : 'in-progress' }, 'Topic progress saved.');
  }
});

document.addEventListener("submit",event=>{
  const kind=event.target.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const values=new FormData(event.target);
  const value=name=>String(values.get(name)??"").trim();
  const { date,data,draft,timer }=state;
  const meta=modal;
  if(kind==='analytics-range') {
    if(busy) return;
    state.analytics={date:value('date'),period:value('period'),result:null,error:''};
    void run(loadAnalytics);
  }
  if(kind==='analytics-heat') {
    state.analytics.heatDate=value('heatDate');
    render();
  }
  if(kind==='weekly-review') void run(async()=>{
    const week=weekOf(state.analytics.date);
    const review=state.analytics.result?.review??emptyReview(week);
    const args={week,expected:review.revision,targets:Object.fromEntries(STUDY.map(subject=>[subject,Number(value(subject))])),
      reflection:value('reflection'),next_goals:value('next_goals')};
    validateReview(args);
    await invoke('reporting_review',args);
    await loadAnalytics();
    setNotice('Weekly review saved.');
  });
  if(kind==='backup-preview') void run(async()=>{
    state.backupDraft=null;
    const file=values.get('file');
    if(!file?.name || file.size>BACKUP_LIMIT) throw Error('Choose a JSON or CSV backup within 3.5 MB.');
    const mode=value('mode');
    const backup=decodeBackup(await file.text(),file.name.toLowerCase().endsWith('.csv')?'csv':'json');
    if(!state.preview && backup.owner!==user) throw Error('Choose a backup from this account.');
    const result=await invoke('backup_preview',{backup,mode});
    state.backupDraft={name:file.name,backup,mode,preview:result};
    setNotice('Backup validated. Review the changes before restoring.');
  });
  if(kind==='backup-restore' && state.backupDraft) void run(async()=>{
    const {backup,mode}=state.backupDraft;
    if(state.timer.id) throw Error('Finish or stop the active focus timer before restoring.');
    await invoke('backup_restore',{backup,mode,confirmation:value('confirmation')});
    state.backupDraft=null;
    state.draft=null;
    state.workoutDraft=null;
    state.analytics.result=null;
    await load();
    setNotice('Workspace restored.');
  });
  if (kind==='focus-edit') void save('planner_focus_edit',{id:meta.log.id,date:meta.log.date,seconds:Number(value('seconds')),note:value('note')},'Focus entry updated.',{close:true});
  if (kind==='planner-preview') {
    const settings=Object.fromEntries(['title','reason','date','end','examDate','subject','topics'].map(name=>[name,value(name)]));
    for (const name of ['budget','dsa','cs','effort','reserve','rank']) settings[name]=Number(value(name));
    for (const name of ['from','to']) settings[name]=toMinute(value(name));
    const diff=event.target.querySelector('[data-plan-diff]');
    try {
      const result=previewPlanner(state,meta,settings);
      meta.plans=result.plans;
      diff.innerHTML=result.html;
    } catch(error) { meta.plans=null; diff.textContent=error.message; }
  }
  if (kind==='catch-up') {
    const target=value('date');
    const candidate={start:toMinute(value('start')),minutes:Number(value('minutes'))};
    if (candidate.start+candidate.minutes>1440 || [...timeline(data,target),...blockers(data,target)].some(row=>overlaps(row,candidate))) {
      dialogError('Choose an open slot within the same date.');
      return;
    }
    void save('planner_move',{date:target,source_date:meta.source.date,source_key:meta.source.key,...candidate},'Catch-up scheduled.',{close:true});
  }
  if (kind === 'learning-filter') {
    state.learningFilter = { query: value('query'), subject: value('subject') || 'all', status: value('status') || 'all' };
    render();
  }
  if (kind === 'learning-item') void run(async () => {
    const row = meta.item;
    const args = { ...learningPayload(row), status: value('status'), confidence: Number(value('confidence')), notes: value('notes'), next_review: value('next_review') || null, minutes: Number(value('minutes')) };
    if (row.kind === 'problem') Object.assign(args, { title: value('title'), group_name: value('group_name'), difficulty: value('difficulty'), url: value('url') });
    if (row.kind === 'custom') Object.assign(args, { title: value('title'), group_name: value('group_name'), url: value('url') });
    validateLearningItem(args);
    await invoke('learning_item', args); closeModal(); await load(); setNotice('Learning progress saved.');
  }, { modalError: true });
  if (kind === 'learning-resource') void run(async () => {
    const row = meta.resource;
    const args = { id: row?.id ?? crypto.randomUUID(), expected: row?.revision ?? 0, title: value('title'), subject: value('subject'), url: value('url'), notes: value('notes') };
    validateResource(args);
    await invoke('learning_resource', args); closeModal(); await load(); setNotice('Resource saved.');
  }, { modalError: true });
  if (kind==="auth") {
    const status=document.getElementById("auth-status");
    if (busy) return;
    busy=true;
    status.textContent="Contacting Supabase…";
    void invoke(event.submitter.value,{email:value("email"),password:String(values.get("password")??"")}).then(result=>{
      if (result.signedIn) location.assign("/");
      else status.textContent="Check your email for the confirmation link.";
    }).catch(error=>{status.textContent=error.message;}).finally(()=>{busy=false;});
  }
  if (kind==="schedule") void run(async()=>{
    validateSchedule(draft.blocks);
    await load();
    if (weeklyConflicts(state.data,draft).length && !values.has('keep_conflicts')) {
      state.schedulePreview=true;
      throw Error('Review the dated conflicts before saving this timetable.');
    }
    await invoke("schedule",{date,effective:value("effective"),expected:draft.expected,blocks:draft.blocks});
    await load();
    state.draft=scheduleDraft(state,value("effective"));
    state.schedulePreview=false;
    setNotice("Timetable saved from "+value("effective")+".");
  });
  if (kind==="day") {
    const toggle=event.target.elements.rest;
    void save("day",{date,notes:value("notes"),rest:toggle.disabled ? !!data.days[date]?.rest : toggle.checked},"Daily notes saved.");
  }
  if (kind==="workout") void run(async()=>{
    if (state.workoutDraft.exercises.some(row=>!row.name.trim() || !row.reps.trim() || !Number.isInteger(row.sets) || row.sets<1 || row.sets>99)) throw Error("Every exercise needs a name, sets and reps.");
    await invoke("workout",{date,...state.workoutDraft});
    await load();
    state.workoutDraft=structuredClone(state.data.gym[date] ?? emptyGym());
    setNotice("Workout saved.");
  });
  if (kind==="log") void save("log",{
    date,id:meta.log?.id ?? crypto.randomUUID(),subject:meta.mission?.subject ?? (meta.log?.mission_key ? meta.log.subject : value("subject")),
    source:"manual",entries:[{date,seconds:Number(value("minutes"))*60}],note:value("note"),
    mission_key:meta.mission?.key ?? meta.log?.mission_key ?? null,
    mission_date:meta.mission ? date : meta.log?.mission_date ?? null,
  },"Study time saved.",{close:true});
  if (kind==="override") {
    const start=toMinute(value("start"));
    const minutes=Number(value("minutes"));
    const candidate={start,minutes};
    const clash=timeline(data,date).find(row=>row.key!==meta.row.key && overlaps(row,candidate));
    const eventClash=blockers(data,date).find(row=>overlaps(row,candidate));
    if (clash || start+minutes>1440 || (eventClash && !values.has('allow_conflict'))) { dialogError(clash || eventClash ? "This time overlaps "+(clash??eventClash).title+"." : "The block must end on the same date."); return; }
    void save(state.plannerError?"override":"planner_adjust",{date,key:meta.row.key,start,minutes,allow_conflict:values.has('allow_conflict')},"Day’s block updated.",{close:true});
  }
  if (kind==="event") {
    const start=value("start") ? toMinute(value("start")) : null;
    const minutes=start===null ? null : Number(value("minutes"));
    if (start!==null && (!minutes || minutes>1440 || (state.plannerError && start+minutes>1440))) { dialogError("Enter a valid duration."); return; }
    void save(state.plannerError?"event":"planner_event",{id:meta.event?.id??crypto.randomUUID(),date:value("date"),title:value("title"),kind:value("kind"),
      start,minutes,blocking:values.has('blocking'),notes:value("notes"),done:values.has("done")},"Event saved.",{close:true});
  }
  if (kind==="timer-start") void run(async()=>{
    const start=async()=>{
    if (currentDate()<START || timer.id) return;
    const shared=readTimer();
    if (shared.id) { state.timer=shared; throw Error('A focus session is already active in another tab.'); }
    if (timer.key) await invoke("lock",{date:timer.date,key:timer.key});
    const next={...resetTimer(timer),subject:timer.key ? timer.subject : value("subject"),minutes:Number(value("minutes")),
      breakMinutes:Number(value("breakMinutes")),longBreak:Number(value('longBreak')),cycle:Number(value('cycle')),topic:value('topic')};
    next.remaining=next.minutes*60;
    state.timer={...next,id:crypto.randomUUID(),date:timer.key ? timer.date : currentDate(),key:timer.key,started:Date.now()};
    persistTimer();
    };
    if (navigator.locks) await navigator.locks.request(timerKey,start);
    else await start();
  });
});
addEventListener("hashchange",()=>setPage(hashPage()));
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && state.menu && !dialog) {
    state.menu=false;
    render();
    root.querySelector('[data-action="menu"]')?.focus();
  }
});
addEventListener('online',()=>{nextSync=0;updateTimer();});
addEventListener("storage",event=>{
  if (event.key===timerKey && !settling) { state.timer=readTimer(); if (state.page==="focus") render(); }
});
setInterval(()=>{
  if (state.today!==currentDate() && !busy && state.ready) void jump(state.date===state.today ? currentDate() : state.date);
  updateTimer();
},500);
coach.install();
void init();

