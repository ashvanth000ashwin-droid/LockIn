import { formatTime, labelDate, STUDY, SUBJECTS, weekOf } from './domain.mjs';
import { learningProgress,dueRevisions } from './learning.mjs';
import { activity,emptyReview,heatLevel,heatRange,reportRange } from './reports.mjs';
import { button,e } from './views.mjs';

const section=(title,contents)=>'<section class="panel learning-panel"><h2>'+e(title)+'</h2>'+contents+'</section>';
const time=seconds=>e(formatTime(seconds));
const field=(label,control)=>'<label class="field"><span>'+e(label)+'</span>'+control+'</label>';
const amount=(name,value)=>'<input name="'+e(name)+'" type="number" min="0" max="10080" value="'+e(value??0)+'" required>';

export function analyticsView(state) {
  const {analytics,data,today}=state;
  const {period,date,result}=analytics;
  const range=reportRange(date,period);
  const heading='<header class="section-heading"><div><h1>Analytics</h1><p>Study plans, recorded time and weekly reviews.</p></div></header>';
  const filters='<form class="learning-filters" data-form="analytics-range">'+field('Period','<select name="period" aria-label="Period"><option value="week">Weekly</option><option value="month" '+(period==='month'?'selected':'')+'>Monthly</option></select>')+
    field('Report date','<input type="date" name="date" value="'+e(date)+'" min="2000-01-01" max="2100-12-30" required>')+
    '<button class="btn primary">Show report</button></form>';
  if(!result) return heading+filters+'<p role="status">'+(analytics.error?e(analytics.error):'Loading study data…')+'</p>';
  const reportData={...data,logs:result.logs};
  const report=activity(reportData,range.start,range.end,today);
  const week=weekOf(date);
  const review=result.review??emptyReview(week);
  const weeklyRange=reportRange(date,'week');
  const weekly=period==='week'?report:activity(reportData,weeklyRange.start,weeklyRange.end,today);
  const heat=heatRange(date);
  const heatDays=activity(reportData,heat.start,heat.end,today).days;
  const selected=heatDays.find(row=>row.date===analytics.heatDate)??heatDays.find(row=>row.date===date);
  const summary='<p>'+e(range.start)+' to '+e(range.end)+'</p><dl class="report-stats"><div><dt>Planned</dt><dd>'+time(report.planned)+'</dd></div><div><dt>Recorded</dt><dd>'+time(report.actual)+'</dd></div><div><dt>Consistency</dt><dd>'+
    (report.due?Math.round(100*report.completed/report.due)+'%':'No sessions due')+'</dd></div><div><dt>Missed sessions</dt><dd>'+report.missed+'</dd></div></dl>';
  const max=Math.max(1,...Object.values(report.subjects).flatMap(row=>[row.planned,row.actual]));
  const subjectRows=STUDY.map(subject=>{
    const row=report.subjects[subject],progress=learningProgress(data.learning,subject);
    const share=report.actual?Math.round(100*row.actual/report.actual):0;
    return '<article class="learning-card"><h3>'+e(SUBJECTS[subject])+'</h3><p>'+time(row.actual)+' recorded · '+time(row.planned)+' planned · '+share+'% of recorded time</p>'+
      '<div class="time-compare" aria-hidden="true"><i style="width:'+100*row.planned/max+'%"></i><i style="width:'+100*row.actual/max+'%"></i></div>'+
      '<p>'+row.completed+' missions completed in period · '+progress.completed+' of '+progress.total+' learning items complete overall</p></article>';
  }).join('');
  const grid='<div class="heat-scroll" tabindex="0" role="region" aria-label="Study activity by week. Scroll horizontally to view all 53 weeks."><div class="heat-grid" aria-hidden="true" title="Each square is one Kolkata day">'+
    heatDays.map(row=>'<span class="heat-cell" data-level="'+heatLevel(row.actual)+'" data-date="'+row.date+'" title="'+e(row.date+' · '+formatTime(row.actual))+'"></span>').join('')+'</div></div>'+
    '<p class="heat-legend">None · Under 30 min · 30–59 min · 1–2 h · 2 h or more</p>'+
    '<form class="learning-filters" data-form="analytics-heat">'+field('Inspect activity date','<input type="date" required name="heatDate" min="'+heat.start+'" max="'+heat.end+'" value="'+e(selected?.date??date)+'">')+
    '<button class="btn">Show day</button></form><p role="status">'+e(selected?.date)+' · '+time(selected?.actual??0)+' recorded · '+time(selected?.planned??0)+' planned</p>';
  const list='<details><summary>Daily activity table</summary><div class="report-table"><table><caption>Daily planned and recorded study time</caption><thead><tr><th scope="col">Date</th><th scope="col">Planned</th><th scope="col">Recorded</th></tr></thead><tbody>'+
    report.days.map(row=>'<tr><th scope="row">'+e(labelDate(row.date,{weekday:'short',month:'short',day:'numeric'}))+'</th><td>'+time(row.planned)+'</td><td>'+time(row.actual)+'</td></tr>').join('')+'</tbody></table></div></details>';
  const due=dueRevisions(data.learning,today);
  const reviewForm='<p>Week of '+e(week)+' · '+weekly.completed+' of '+weekly.due+' required sessions complete on closed days · '+due.length+' revisions currently due</p>'+
    '<form data-form="weekly-review"><div class="learning-grid">'+STUDY.map(subject=>{
      const actual=weekly.subjects[subject].actual;
      const target=review.targets[subject]??0;
      return '<div>'+field(SUBJECTS[subject]+' weekly target (minutes)',amount(subject,target))+
        '<p>'+time(actual)+' recorded'+(target?(actual>=target*60?' · Target met':' · Below target'):'')+'</p></div>';
    }).join('')+'</div>'+field('Weekly reflection','<textarea maxlength="4000" name="reflection">'+e(review.reflection)+'</textarea>')+
    field('Next week’s goals','<textarea maxlength="4000" name="next_goals">'+e(review.next_goals)+'</textarea>')+
    '<button class="btn primary">Save weekly review</button></form>';
  return heading+filters+section('Planned and actual',summary+list)+section('Subject distribution','<div class="learning-grid">'+subjectRows+'</div>')+
    section('Study activity',grid)+section('Weekly targets and review',reviewForm);
}

export function backupView(state) {
  const draft=state.backupDraft;
  return '<header class="section-heading"><div><h1>Backups</h1><p>Save or restore a copy of this workspace.</p></div></header>'+
    section('Export workspace','<div class="learning-actions">'+button('Download JSON','backup-export',{key:'json'})+
      button('Download CSV','backup-export',{key:'csv'})+'</div>')+
    section('Preview an import','<form data-form="backup-preview">'+field('Backup file','<input type="file" name="file" accept=".json,.csv" required>')+
      field('Restore mode','<select name="mode" aria-label="Restore mode">'+(state.preview?'':'<option value="merge">Merge missing records</option>')+
        '<option value="replace">Replace workspace</option></select>')+
      '<p class="muted">Merge keeps existing records with matching IDs. Replace removes current workspace records before restoring the file.</p>'+
      '<button class="btn primary">Validate and preview</button></form>')+
    (draft?section('Restore preview','<p>'+e(draft.name)+' · '+e(draft.mode)+'</p><div class="report-table"><table><caption>Records in the backup and proposed writes</caption><thead><tr><th scope="col">Section</th><th scope="col">In file</th><th scope="col">Will write</th></tr></thead><tbody>'+
      Object.entries(draft.preview.sections).map(([key,count])=>'<tr><th scope="row">'+e(key.replaceAll('_',' '))+'</th><td>'+count.file+'</td><td>'+count.written+'</td></tr>').join('')+
      '</tbody></table></div><form data-form="backup-restore">'+(draft.mode==='replace'?field('Type RESTORE to confirm','<input name="confirmation" autocomplete="off" required pattern="RESTORE">'):'')+
      (draft.mode==='replace'?'<p>Download a current backup first if you may need to undo this restore.</p>':'')+
      '<button class="btn primary">Restore backup</button></form>'):'');
}
