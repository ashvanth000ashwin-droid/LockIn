import { addDays, clock, fromMinute, STUDY, SUBJECTS, timeline } from './domain.mjs';
import { blockers, conflictSuggestions, futureDate, gaps, proposeDay } from './planner.mjs';
import { button, e } from './views.mjs';

export function weeklyConflicts(data,draft) {
  if (!draft.effective) return [];
  const next = {...data,versions:[...data.versions,{effective:draft.effective,revision:draft.expected+1,blocks:draft.blocks}]};
  return Array.from({length:7},(_,index)=>addDays(draft.effective,index)).flatMap(date=>{
    const rows=timeline(next,date).filter(row=>!data.days[date]?.rest || !STUDY.includes(row.subject));
    return conflictSuggestions(rows,blockers(data,date)).map(conflict=>({...conflict,date}));
  });
}

export function schedulePanel(state) {
  const {data,date,today}=state;
  if (state.plannerError) return '<p class="message">Schedule tools are temporarily unavailable.</p>';
  const editable=futureDate(date,today);
  const plans=data.planner?.plans ?? [];
  const recovery=plans.find(row=>row.date===date && row.mode==='recovery');
  const exams=[...new Map(plans.filter(row=>row.mode==='exam' && row.date>=today).map(row=>[row.key,row])).values()];
  const conflicts=conflictSuggestions(timeline(data,date),blockers(data,date));
  const past=[...new Set([...(date<today?[date]:[]),...Array.from({length:7},(_,i)=>addDays(today,-i-1))])];
  const missed=past.flatMap(day=>
    data.days[day]?.rest ? [] : timeline(data,day).filter(row=>STUDY.includes(row.subject) && !row.done && !row.optional));
  return '<section class="panel learning-panel"><h2>Schedule tools</h2><div class="learning-actions">'+
    button(recovery?'Edit recovery day':'Plan recovery day','planner-open',{key:'recovery',disabled:!editable})+
    button('Plan exam preparation','planner-open',{key:'exam'})+
    (recovery?button('Restore standard capacity','planner-clear',{key:'recovery',disabled:!editable}):'')+'</div>'+
    exams.map(row=>'<div class="learning-actions"><strong>'+e(row.settings.title)+'</strong><span>Exam '+e(row.settings.examDate)+
      ' · Priority '+e(row.settings.rank)+(row.settings.topics?' · '+e(row.settings.topics):'')+'</span>'+
      button('Edit exam plan','planner-edit-exam',{key:row.key})+button('Disable future exam blocks','planner-clear-exam',{key:row.key})+'</div>').join('')+
    '<h3>Schedule conflicts</h3>'+(conflicts.length?conflicts.map(({row,other,minutes,suggestion})=>
      '<div class="learning-card"><p>'+e(row.title)+' overlaps '+e(other.title)+' by '+minutes+' min.</p>'+
      (suggestion && editable && !row.locked && !row.done?'<p>Suggested '+e(clock(suggestion.start))+' · '+suggestion.minutes+' min</p>'+
      button('Review suggested change','planner-suggest',{key:row.key}):'')+'</div>').join(''):'<p class="muted">No conflicts on this day.</p>')+
    '<h3>Missed study sessions</h3><p class="muted">Showing the last seven days and the selected past day. A catch-up keeps its original history.</p>'+
    missed.map(row=>{
      const move=data.planner?.moves.find(item=>item.source_date===row.date && item.source_key===row.key);
      return '<div class="learning-card"><strong>'+e(row.title)+' · '+e(row.date)+'</strong><div class="learning-actions">'+
        (move?'Catch-up on '+e(move.date)+(move.date>=today?button('Cancel catch-up','planner-clear-move',{key:move.key}):''):
          button('Reschedule '+row.title,'planner-catch',{key:row.id}))+'</div></div>';
    }).join('')+(missed.length?'':'<p class="muted">No missed study sessions in the last seven days.</p>')+'</section>';
}

const field=(label,name,value,attributes='')=>'<label class="field"><span>'+e(label)+'</span><input name="'+name+'" value="'+e(value??'')+'" '+attributes+'></label>';
const num=(label,name,value,min=1,max=1440)=>field(label,name,value,'type=number required min='+min+' max='+max);
const dateField=(label,name,value)=>field(label,name,value,'type=date required');
export function plannerModal(state,meta) {
  const selected=meta.settings??{};
  const recovery=meta.mode==='recovery';
  if (meta.kind==='catch-up') {
    const slot=gaps([...timeline(state.data,meta.date),...blockers(state.data,meta.date)],1050).find(row=>row.minutes>=meta.source.minutes);
    return ['Reschedule missed session','<form data-form="catch-up"><p>'+e(meta.source.title)+' · '+e(meta.source.date)+'</p>'+
      dateField('Catch-up date','date',meta.date)+field('Start time','start',fromMinute(slot?.start??1050),'type=time required')+
      num('Minutes','minutes',meta.source.minutes)+'<button class="btn primary">Schedule catch-up</button></form>'];
  }
  const subject='<label class="field"><span>Exam subject</span><select name="subject" aria-label="Exam subject">'+STUDY.map(key=>'<option value="'+key+'" '+(key===(selected.subject??'cs')?'selected':'')+'>'+e(SUBJECTS[key])+'</option>').join('')+'</select></label>';
  return [recovery?'Recovery day':'Exam preparation','<form data-form="planner-preview">'+
    (recovery?field('Reason (optional)','reason',selected.reason,'maxlength=200'):
      field('Exam title','title',selected.title,'required maxlength=60')+dateField('Exam date','examDate',selected.examDate??addDays(meta.date,7))+
      dateField('Preparation starts','date',selected.date??meta.date)+dateField('Preparation ends','end',selected.end??meta.date)+subject+
      field('Topics (optional)','topics',selected.topics,'maxlength=300')+num('Priority (1–5)','rank',selected.rank??3,1,5)+
      '<p class="muted">Priority 4–5 uses the earliest available slot after reserving DSA and CS time. Lower priorities prefer the original elective slot.</p>'+
      num('Total exam effort (minutes)','effort',selected.effort??120)+num('Daily exam reserve (minutes)','reserve',selected.reserve??45))+
    num('Study budget (minutes)','budget',selected.budget??(recovery?30:150))+
    num('DSA minimum (minutes)','dsa',selected.dsa??15)+num('CS Fundamentals minimum (minutes)','cs',selected.cs??15)+
    field('Available from','from',fromMinute(selected.from??1050),'type=time required')+
    field('Available until','to',fromMinute(selected.to??1439),'type=time required')+
    '<div class="form-actions"><button class="btn">Preview changes</button></div><div data-plan-diff></div></form>'];
}

export function previewPlanner(state,meta,settings) {
  const recovery=meta.mode==='recovery';
  const start=recovery?meta.date:settings.date;
  const end=recovery?start:settings.end;
  if (!futureDate(start,state.today) || !futureDate(end,state.today) || end<start || (!recovery && end>settings.examDate))
    throw Error('Choose a valid preparation range ending by the exam date.');
  if (settings.from>=settings.to) throw Error('The available interval must end after it starts.');
  if (!recovery && end>addDays(start,30)) throw Error('Choose up to 31 preparation dates.');
  if (!recovery && state.data.planner.plans.some(row=>row.mode==='exam' && row.key!==meta.key && row.date>=start && row.date<=end))
    throw Error('An existing exam plan overlaps this range. Edit or disable it first.');
  const data={...state.data,planner:{...state.data.planner,plans:state.data.planner.plans.filter(row=>
    !(row.mode===meta.mode && (recovery?row.date===start:row.key===meta.key)))}};
  const plans=[], summaries=[];
  let outstanding=settings.effort??0;
  for (let date=start;date<=end;date=addDays(date,1)) {
    if (data.days[date]?.rest) { summaries.push('<p>'+e(date)+' · Rest day</p>'); continue; }
    if (!recovery && data.planner.plans.some(row=>row.date===date && row.mode==='recovery')) {
      summaries.push('<p>'+e(date)+' · Existing recovery plan kept</p>');
      continue;
    }
    const rows=timeline(data,date);
    const examKey='exam-'+meta.key;
    const examMinutes=recovery?0:Math.min(outstanding,settings.reserve);
    const result=proposeDay(rows,blockers(data,date),{...settings,mode:meta.mode,examKey,examMinutes});
    outstanding-=result.examPlaced;
    plans.push({date,rows:result.rows,removed:result.removed,settings});
    const nextDate=addDays(date,1);
    const nextSlots=data.days[nextDate]?.rest?[]:gaps([...timeline(data,nextDate),...blockers(data,nextDate)],settings.from,settings.to);
    summaries.push('<div class="learning-card"><strong>'+e(date)+'</strong>'+
      result.rows.map(row=>{
        const old=rows.find(item=>item.key===row.key);
        return '<p>'+e(row.title)+' · '+(old?e(clock(old.start))+' / '+old.minutes+' min → ':'')+e(clock(row.start))+' / '+row.minutes+' min</p>';
      }).join('')+result.unplaced.map(row=>{
        const slot=nextSlots.find(slot=>slot.minutes>=row.minutes);
        return '<p class="warn">'+e(row.title)+' · '+row.minutes+' min unplaced'+
          (recovery && slot?' · Possible catch-up '+e(nextDate)+' at '+e(clock(slot.start)):'')+'</p>';
      }).join('')+
      (result.shortage.length?'<p class="warn">Daily minimums do not fit. Adjust time or budget, or select a study rest day from Today.</p>':'')+'</div>');
    if (result.shortage.length) plans.at(-1).shortage=true;
  }
  const valid=plans.length && !plans.some(row=>row.shortage);
  return {plans:valid?plans:null,html:summaries.join('')+
    (outstanding?'<p class="warn">'+outstanding+' min of exam preparation remain unplaced.</p>':'')+
    (valid?button('Apply preview','planner-apply'):'<p>Adjust the plan to enable applying it.</p>')};
}
