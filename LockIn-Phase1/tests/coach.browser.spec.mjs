import {test,expect} from '@playwright/test';
import {initial} from '../public/lockin/domain.mjs';
import {markdownReply} from './fixtures/coach-markdown.mjs';

const id='11111111-1111-4111-8111-111111111111';
async function wireWorkspace(page) {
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
}

test('AI Coach mobile chat streams, reloads history, handles limits and manages conversations',async({page})=>{
  await page.setViewportSize({width:360,height:850});
  let thread=null,messages=[],requests=0;
  await wireWorkspace(page);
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

for(const width of [1440,360]) {
  test('coach safely renders Markdown before stream completion and after reload at '+width+' px',async({page})=>{
    await page.setViewportSize({width,height:900});
    await wireWorkspace(page);
    let saved=[],trapRequests=0;
    await page.route('**/coach-markdown-trap',route=>{trapRequests++;return route.abort();});
    await page.route('**/api/ai',route=>{
      const {action}=route.request().postDataJSON();
      if(action==='list') return route.fulfill({json:{conversations:[{id,title:'Format check'}]}});
      if(action==='messages') return route.fulfill({json:{messages:saved}});
      return route.fulfill({status:400,json:{error:'Unexpected test request'}});
    });
    await page.addInitScript(()=>{
      const fetchOriginal=window.fetch.bind(window);
      window.fetch=(url,options)=>{
        if(url!=='/api/ai' || JSON.parse(options.body).action!=='send') return fetchOriginal(url,options);
        const encode=new TextEncoder();
        const body=new ReadableStream({start(controller){
          const push=event=>controller.enqueue(encode.encode(JSON.stringify(event)+'\n'));
          window.pushCoachMarkdown=content=>push({type:'delta',content});
          window.finishCoachMarkdown=()=>{push({type:'done'});controller.close();};
        }});
        return Promise.resolve(new Response(body,{headers:{'Content-Type':'application/x-ndjson'}}));
      };
    });
    await page.goto('/#coach');
    await expect(page.getByRole('heading',{name:'Format check'})).toBeVisible();
    await page.getByRole('textbox',{name:'Message',exact:true}).fill('Give me a formatted study plan');
    await page.getByRole('button',{name:'Send message'}).click();
    await page.waitForFunction(()=>typeof window.pushCoachMarkdown==='function');
    const split=markdownReply.indexOf('Priority')+3;
    await page.evaluate(part=>window.pushCoachMarkdown(part),markdownReply.slice(0,split));
    await expect(page.locator('[data-coach-stream]').getByRole('heading',{name:'Study plan'})).toBeVisible();
    await page.evaluate(part=>window.pushCoachMarkdown(part),markdownReply.slice(split));

    async function checkMarkup(markup){
      await expect(markup.getByRole('heading',{name:'Study plan',level:3})).toBeVisible();
      await expect(markup.locator('strong')).toHaveText('Priority');
      await expect(markup.locator('em')).toHaveText('practice');
      await expect(markup.locator('ol > li')).toHaveCount(2);
      await expect(markup.locator('ul > li')).toHaveCount(2);
      await expect(markup.getByRole('columnheader',{name:'Subject'})).toBeVisible();
      await expect(markup.getByRole('region',{name:'Markdown table'})).toHaveAttribute('tabindex','0');
      await expect(markup.getByRole('cell',{name:'25 min'})).toBeVisible();
      await expect(markup.locator('p code').first()).toHaveText('a < b');
      await expect(markup.locator('pre code .hljs-keyword')).toHaveText('const');
      await expect(markup.locator('pre code')).toHaveText('const value = "<tag>";');
      await expect(markup.locator('p').filter({hasText:'First line'}).locator('br')).toHaveCount(1);
      await expect(markup.getByText('Escaped *literal* and', {exact:false})).toBeVisible();
      await expect(markup.getByRole('link',{name:'safe',exact:true})).toHaveAttribute('href','https://example.test/guide');
      await expect(markup.getByRole('link',{name:'unsafe',exact:true})).toHaveCount(0);
      await expect(markup.locator('script,img,[onerror],a[href^="javascript:"]')).toHaveCount(0);
      expect(await page.evaluate(()=>!!window.coachXss)).toBe(false);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }

    const live=page.locator('[data-coach-stream]');
    await checkMarkup(live);
    const streamed=await live.innerHTML();
    saved=[
      {position:1,role:'user',status:'complete',content:'Give me a formatted study plan'},
      {position:2,role:'assistant',status:'complete',content:markdownReply},
    ];
    await page.evaluate(()=>window.finishCoachMarkdown());
    await expect(live).toHaveCount(0);
    const complete=page.locator('.coach-markdown');
    expect(await complete.innerHTML()).toBe(streamed);
    await page.reload();
    await checkMarkup(complete);
    expect(await complete.innerHTML()).toBe(streamed);
    expect(trapRequests).toBe(0);
  });
}
