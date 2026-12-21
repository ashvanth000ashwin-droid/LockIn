import {test,expect} from '@playwright/test';
import {initial} from '../public/lockin/domain.mjs';

test('AI Coach mobile chat streams, reloads history, handles limits and manages conversations',async({page})=>{
  await page.setViewportSize({width:360,height:850});
  let thread=null,messages=[],requests=0;
  const id='11111111-1111-4111-8111-111111111111';
  await page.route(url=>url.pathname==='/',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('data-preview="true"','data-configured="true" data-user="'+id+'"');
    await route.fulfill({response,body});
  });
  await page.route('**/api/lockin',route=>{
    const {action}=route.request().postDataJSON();
    const data={load:initial(),planner_load:{plans:[],moves:[],events:[]},learning_load:{items:[],resources:[]}};
    return route.fulfill({json:data[action]??{}});
  });
  await page.route('**/api/ai',async route=>{
    const body=route.request().postDataJSON();
    if(body.action==='list') return route.fulfill({json:{conversations:thread?[thread]:[]}});
    if(body.action==='create') {thread={id,title:'New chat'};return route.fulfill({json:{id}});}
    if(body.action==='messages') return route.fulfill({json:{messages}});
    if(body.action==='rename') {thread.title=body.title;return route.fulfill({json:{ok:true}});}
    if(body.action==='delete') {thread=null;messages=[];return route.fulfill({json:{ok:true}});}
    if(body.action==='send') {
      requests++;
      if(requests===2) {
        expect(body.personalize).toBe(true);
        return route.fulfill({status:429,headers:{'Retry-After':'60'},json:{error:'AI Coach is rate limited.'}});
      }
      expect(body.personalize).toBe(false);
      const answer='**BFS** uses a queue.\n```js\nconst queue = [];\n```';
      messages=[{position:1,role:'user',status:'complete',content:body.content},{position:2,role:'assistant',status:'complete',content:answer}];
      return route.fulfill({contentType:'application/x-ndjson',body:[
        JSON.stringify({type:'delta',content:answer.slice(0,12)}),
        JSON.stringify({type:'delta',content:answer.slice(12)}),
        JSON.stringify({type:'done'}),''
      ].join('\n')});
    }
    return route.fulfill({status:400,json:{error:'Unexpected action'}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Open navigation',exact:true}).click();
  await page.locator('nav').getByRole('button',{name:'AI Coach',exact:true}).click();
  await expect(page.getByRole('heading',{name:'AI Coach',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'New chat',exact:true}).click();
  await page.getByLabel('Message',{exact:true}).fill('Explain BFS');
  await page.getByRole('button',{name:'Send message'}).click();
  await expect(page.locator('.coach-message strong').filter({hasText:'BFS'})).toBeVisible();
  await expect(page.locator('pre code')).toHaveText('const queue = [];');
  await page.reload();
  await expect(page.locator('pre code')).toHaveText('const queue = [];');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Rename',exact:true}).click();
  await page.getByLabel('Chat name').fill('Graph practice');
  await page.getByRole('button',{name:'Save name'}).click();
  await expect(page.getByRole('heading',{name:'Graph practice'})).toBeVisible();
  await page.getByLabel('Include my study summary with replies').check();
  await page.getByLabel('Message',{exact:true}).fill('Plan a revision');
  await page.getByRole('button',{name:'Send message'}).click();
  await expect(page.getByRole('status').filter({hasText:'Try again in about 60 seconds'})).toBeVisible();
  await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Plan a revision');
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Delete',exact:true}).click();
  await expect(page.getByRole('heading',{name:'New chat'})).toBeVisible();
});
