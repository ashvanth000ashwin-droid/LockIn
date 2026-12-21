import { test,expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
test('authenticated production learning UI persists, revisions advance and Phase 1 stays unchanged',async({page,context,baseURL})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const id=randomUUID();
  const post=async action=>{
    const result=await context.request.post('/api/lockin',{headers:{origin:baseURL},data:action});
    expect(result.status()).toBe(200);return result.json();
  };
  const login=await post({action:'login',email:process.env.LOCKIN_TEST_EMAIL_A,password:process.env.LOCKIN_TEST_PASSWORD_A});
  expect(login.signedIn).toBe(true);
  const phaseOne=await post({action:'load'});
  const baseline=await post({action:'learning_load'});
  const title='Browser fixture '+id;
  try{
    await page.goto('/#dsa');
    await expect(page.getByRole('heading',{name:'DSA tracker',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Log problem',exact:true}).click();
    await page.getByLabel('Problem title').fill(title);
    await page.getByLabel('Status',{exact:true}).selectOption('completed');
    await page.getByLabel('Confidence rating').selectOption('4');
    await page.getByLabel('Approach notes').fill('Persist this browser fixture');
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    await page.getByLabel('Next revision (optional)').fill(today);
    await page.getByRole('button',{name:'Save learning progress'}).click();
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByText('Persist this browser fixture',{exact:true})).toBeVisible();
    await page.locator('nav').getByRole('button',{name:'Revision Center',exact:true}).click();
    const card=page.locator('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
    await card.getByRole('button',{name:'Again in 1 day',exact:true}).click();
    await expect(page.getByText('Revision recorded. Record actual study time with your existing log or timer.')).toBeVisible();
    const saved=(await post({action:'learning_load'})).items.find(row=>row.title===title);
    expect(saved.review_stage).toBe(0);expect(saved.next_review>today).toBe(true);
    await page.locator('nav').getByRole('button',{name:'Today',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Learning and revisions',exact:true})).toBeVisible();
    expect(await post({action:'load'})).toEqual(phaseOne);
    expect(errors).toEqual([]);
  }finally{
    const data=await post({action:'learning_load'});
    for(const row of data.items.filter(row=>row.title===title && !baseline.items.some(old=>old.id===row.id))){
      await post({action:'learning_delete_item',id:row.id,expected:row.revision});
    }
    expect(await post({action:'learning_load'})).toEqual(baseline);
    await post({action:'logout'});
  }
});
