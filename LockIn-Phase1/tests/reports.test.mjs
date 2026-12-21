import test from 'node:test';
import assert from 'node:assert/strict';
import { activity,heatLevel,heatRange,reportRange } from '../public/lockin/reports.mjs';
import { initial } from '../public/lockin/domain.mjs';
import { decodeBackup,encodeBackup,previewBackup,previewRestore } from '../public/lockin/backup.mjs';

test('month end, week boundaries and leap days are exact',()=>{
  assert.deepEqual(reportRange('2028-02-29','month'),{start:'2028-02-01',end:'2028-02-29'});
  assert.deepEqual(reportRange('2027-01-01','week'),{start:'2026-12-28',end:'2027-01-03'});
  assert.deepEqual(heatRange('2026-12-23'),{start:'2025-12-22',end:'2026-12-27'});
});

test('analytics reconciles logged seconds by subject and date independently of planned time',()=>{
  const data=initial();
  data.logs=[
    {date:'2026-12-23',subject:'dsa',seconds:1799,source:'manual'},
    {date:'2026-12-23',subject:'cs',seconds:31,source:'focus'},
    {date:'2026-12-24',subject:'cs',seconds:29,source:'focus'},
    {date:'2026-12-24',subject:'gym',seconds:3600},
    {date:'2027-01-01',subject:'dsa',seconds:3600}
  ];
  data.days['2026-12-24']={rest:true,notes:''};
  const report=activity(data,'2026-12-23','2026-12-25','2026-12-25');
  assert.equal(report.actual,1859);
  assert.equal(report.planned,18000);
  assert.equal(report.subjects.dsa.actual,1799);
  assert.equal(report.subjects.cs.actual,60);
  assert.equal(report.due,3);
  assert.equal(report.missed,3);
  assert.deepEqual(report.days.map(row=>heatLevel(row.actual)),[2,1,0]);
});

test('JSON and CSV restore the same workspace and reject malformed input',()=>{
  const data=initial();
  data.days['2026-12-23']={notes:'Graph, said "hello".\r\nNext line',rest:false};
  data.logs=[{date:'2026-12-23',subject:'dsa',seconds:124}];
  const backup=previewBackup(data);
  for(const format of ['json','csv']) {
    const decoded=decodeBackup(encodeBackup(backup,format),format);
    assert.deepEqual({...decoded,rows:{...decoded.rows}},backup);
    assert.deepEqual(previewRestore(decoded).days,data.days);
  }
  assert.throws(()=>decodeBackup('section,record\n"metadata","open','csv'),/Unclosed/);
  const invalid=structuredClone(backup);
  invalid.rows.logs[0].value[0].seconds=-10;
  assert.throws(()=>previewRestore(invalid),/Invalid/);
});
