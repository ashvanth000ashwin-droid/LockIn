import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFile} from 'node:fs/promises';

const nav=(page,name)=>page.locator('nav').getByRole('button',{name,exact:true}).click();
test.beforeEach(async({page})=>{
  await page.clock.install({time:new Date('2026-12-23T16:00:00Z')});
});

test('analytics uses saved minutes and preserves weekly notes and targets',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Log time for DSA',exact:true}).click();
  await page.getByLabel('Minutes',{exact:true}).fill('35');
  await page.getByRole('button',{name:'Save time',exact:true}).click();
  await expect(page.getByText('DSA · 35m',{exact:true})).toBeVisible();
  await nav(page,'Analytics');
  await expect(page.getByText('35m recorded · 5h planned · 100% of recorded time',{exact:true})).toBeVisible();
  await expect(page.getByText('2026-12-23 · 35m recorded · 2h 30m planned',{exact:true})).toBeVisible();
  await page.getByLabel('DSA weekly target (minutes)',{exact:true}).fill('30');
  await page.getByLabel('Weekly reflection').fill('Thirty-five minutes of timed practice.');
  await page.getByLabel('Next week’s goals').fill('Repeat graphs.');
  await page.getByRole('button',{name:'Save weekly review'}).click();
  await expect(page.getByText('35m recorded · Target met')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Weekly reflection')).toHaveValue('Thirty-five minutes of timed practice.');
  await page.getByLabel('Period',{exact:true}).selectOption('month');
  await page.getByRole('button',{name:'Show report'}).click();
  await expect(page.getByText('2026-12-01 to 2026-12-31',{exact:true})).toBeVisible();
  await expect(page.getByText('35m recorded · 9h planned · 100% of recorded time',{exact:true})).toBeVisible();
});

test('JSON and CSV round trip through backup preview and explicit restore',async({page})=>{
  await page.goto('/');
  await page.getByRole('button',{name:'Log time for DSA',exact:true}).click();
  await page.getByLabel('Minutes',{exact:true}).fill('20');
  await page.getByRole('button',{name:'Save time',exact:true}).click();
  await nav(page,'Backups');
  const files={};
  for(const format of ['JSON','CSV']) {
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download '+format}).click();
    const download=await pending;
    files[format]={name:download.suggestedFilename(),mimeType:format==='CSV'?'text/csv':'application/json',buffer:await readFile(await download.path())};
  }
  await nav(page,'Today');
  await page.getByRole('button',{name:'Edit study log'}).click();
  page.once('dialog',prompt=>prompt.accept());
  await page.getByRole('button',{name:'Delete entry'}).click();
  await expect(page.getByText('No study time logged for this date.')).toBeVisible();
  await nav(page,'Backups');
  for(const format of ['JSON','CSV']) {
    await page.getByLabel('Backup file').setInputFiles(files[format]);
    await page.getByRole('button',{name:'Validate and preview'}).click();
    await expect(page.getByRole('heading',{name:'Restore preview'})).toBeVisible();
    await page.getByLabel('Type RESTORE to confirm').fill('RESTORE');
    await page.getByRole('button',{name:'Restore backup'}).click();
    await expect(page.getByText('Workspace restored.')).toBeVisible();
  }
  await nav(page,'Today');
  await expect(page.getByText('DSA · 20m',{exact:true})).toHaveCount(1);
});

test('mobile and desktop reports and backups pass keyboard, overflow and accessibility checks',async({page})=>{
  for(const width of [360,390,1440]){
    await page.setViewportSize({width,height:850});
    await page.goto('/#analytics');
    await expect(page.getByRole('heading',{name:'Study activity'})).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(width<500) await page.getByRole('button',{name:'Open navigation'}).click();
    await nav(page,'Backups');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(width===390) {
      await page.getByRole('button',{name:'Open navigation'}).click();
      await page.getByRole('button',{name:'Light theme',exact:true}).click();
      await page.keyboard.press('Escape');
      await expect(page.locator('html')).toHaveAttribute('data-theme','light');
      const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(violations.map(row=>row.id)).toEqual([]);
    }
    if(width===1440) {
      await nav(page,'Analytics');
      const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(violations.map(row=>row.id)).toEqual([]);
    }
  }
});

test('all workspace pages have bounded mobile layouts and pass automated accessibility rules',async({page})=>{
  await page.setViewportSize({width:360,height:850});
  const pages=['today','timetable','calendar','weekly','focus','gym','dsa','cs','design','stack','revisions','resources','analytics','coach','backups'];
  for(const route of pages) {
    await page.goto('/#'+route);
    await expect(page.getByRole('heading',{level:1})).toBeVisible();
    if(route==='analytics') await expect(page.getByRole('heading',{name:'Study activity'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route).toBe(true);
    const {violations}=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(violations.map(row=>({rule:row.id,targets:row.nodes.map(node=>node.target)})),route).toEqual([]);
  }
});
