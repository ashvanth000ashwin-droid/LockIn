import { STUDY,validateSchedule } from './domain.mjs';

export const BACKUP_LIMIT = 3_500_000;
export const TABLES = ['profiles','schedule_versions','schedule_blocks','days','overrides','missions','logs','workouts','exercises','events','learning_items','resources','planner','weekly_reviews'];
const PREVIEW_KEYS=['versions','missions','days','gym','logs','events','overrides','learning','planner','reviews'];
const quote=value=>'"'+String(value).replaceAll('"','""')+'"';

export function encodeBackup(backup,format) {
  if (format==='json') return JSON.stringify(backup,null,2);
  const {rows,...meta}=backup;
  const entries=[['metadata',JSON.stringify(meta)]];
  for (const [section,records] of Object.entries(rows)) {
    for (const record of records) entries.push([section,JSON.stringify(record)]);
  }
  return ['section,record',...entries.map(row=>row.map(quote).join(','))].join('\r\n');
}

function csvRows(source) {
  const rows=[];
  let row=[],value='',quoted=false,closed=false;
  for(let index=0;index<source.length;index++) {
    const char=source[index];
    if(quoted) {
      if(char==='"' && source[index+1]==='"') {value+='"';index++;}
      else if(char==='"') {quoted=false;closed=true;}
      else value+=char;
    } else if(char===',' || char==='\n' || char==='\r') {
      row.push(value);value='';closed=false;
      if(char!==',') {
        rows.push(row);row=[];
        if(char==='\r' && source[index+1]==='\n') index++;
      }
    } else if(char==='"' && !value && !closed) quoted=true;
    else if(!closed && char!=='"') value+=char;
    else throw Error('Invalid CSV quoting.');
  }
  if(quoted) throw Error('Unclosed CSV field.');
  if(row.length || value || closed) rows.push([...row,value]);
  return rows;
}

export function decodeBackup(text,format) {
  if(new TextEncoder().encode(text).length>BACKUP_LIMIT) throw Error('Backup exceeds the 3.5 MB upload limit.');
  const source=text.replace(/^\uFEFF/,'');
  let data;
  if(format==='json') data=JSON.parse(source);
  else {
    const [header,manifest,...records]=csvRows(source);
    if(header?.join(',')!=='section,record' || manifest?.length!==2 || manifest[0]!=='metadata') throw Error('Invalid LockIn CSV header.');
    const meta=JSON.parse(manifest[1]);
    const rows=Object.create(null);
    for(const key of meta.scope==='preview'?PREVIEW_KEYS:TABLES) rows[key]=[];
    for(const record of records) {
      if(record.length!==2 || !Object.hasOwn(rows,record[0])) throw Error('Unknown CSV section.');
      rows[record[0]].push(JSON.parse(record[1]));
    }
    data={...meta,rows};
  }
  validateEnvelope(data);
  return data;
}

export function validateEnvelope(data) {
  if(data?.format!=='lockin' || data.version!==1 || !['account','preview'].includes(data.scope) ||
     !data.rows || Array.isArray(data.rows)) throw Error('Unsupported LockIn backup.');
  const sections=data.scope==='account'?TABLES:PREVIEW_KEYS;
  if(Object.keys(data.rows).length!==sections.length || !sections.every(section=>Array.isArray(data.rows[section]) &&
     data.rows[section].every(row=>row && typeof row==='object' && !Array.isArray(row)))) throw Error('Backup sections are missing or invalid.');
  if(data.scope==='account' && (typeof data.owner!=='string' || data.rows.profiles.length!==1 ||
     sections.some(section=>data.rows[section].some(row=>row.owner!==data.owner)))) throw Error('Backup owner does not match.');
  if(data.scope==='preview' && PREVIEW_KEYS.some(key=>data.rows[key].length!==1 || !Object.hasOwn(data.rows[key][0],'value')))
    throw Error('Invalid browser backup sections.');
}

export function previewBackup(data) {
  return {format:'lockin',version:1,scope:'preview',rows:Object.fromEntries(PREVIEW_KEYS.map(key=>[key,[{value:data[key]??null}]]))};
}

export function previewRestore(backup) {
  validateEnvelope(backup);
  if(backup.scope!=='preview') throw Error('Choose a backup exported from browser preview.');
  const data=Object.fromEntries(PREVIEW_KEYS.map(key=>[key,backup.rows[key][0].value]));
  const object=value=>value && typeof value==='object' && !Array.isArray(value);
  const date=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  const slot=row=>object(row) && Number.isInteger(row.start) && row.start>=0 &&
    Number.isInteger(row.minutes) && row.minutes>0 && row.start+row.minutes<=1440;
  if(!['versions','missions','logs','events','overrides'].every(key=>Array.isArray(data[key])) ||
     !data.versions.length || !object(data.days) || !object(data.gym) ||
     !data.versions.every(row=>object(row) && Number.isInteger(row.revision) && row.revision>0 && date(row.effective) && Array.isArray(row.blocks)) ||
     !data.logs.every(row=>object(row) && date(row.date) && STUDY.includes(row.subject) && Number.isInteger(row.seconds) && row.seconds>0 && row.seconds<=86400) ||
     !data.missions.every(row=>slot(row) && date(row.date) && typeof row.key==='string' && typeof row.title==='string') ||
     !data.overrides.every(row=>slot(row) && date(row.date) && typeof row.key==='string') ||
     !data.events.every(row=>object(row) && date(row.date) && typeof row.title==='string' && (row.start==null || slot(row))) ||
     !Object.entries(data.days).every(([key,row])=>date(key) && object(row) && typeof row.rest==='boolean' && typeof row.notes==='string') ||
     !Object.entries(data.gym).every(([key,row])=>date(key) && object(row) && Array.isArray(row.exercises)) ||
     (data.learning!=null && (!Array.isArray(data.learning.items)||!Array.isArray(data.learning.resources))) ||
     (data.planner!=null && (!['plans','moves','events'].every(key=>Array.isArray(data.planner[key])) ||
       !data.planner.plans.every(row=>object(row) && date(row.date) && Array.isArray(row.rows) && row.rows.every(slot) &&
         Array.isArray(row.removed) && object(row.settings)) || !data.planner.moves.every(slot))) ||
     (data.reviews!=null && !object(data.reviews))) throw Error('Invalid browser backup records.');
  for(const version of data.versions) validateSchedule(version.blocks);
  if(new Set(data.versions.map(row=>row.revision)).size!==data.versions.length) throw Error('Backup contains duplicate schedule revisions.');
  return data;
}

