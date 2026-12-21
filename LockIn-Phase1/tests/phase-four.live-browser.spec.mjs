import { test,expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { decodeBackup } from '../public/lockin/backup.mjs';

test('signed-in analytics loads and a downloaded account backup can be previewed safely',async({page,context,baseURL})=>{
  const post=(action,payload={})=>context.request.post('/api/lockin',{headers:{origin:baseURL},data:{action,...payload}});
  const login=await post('login',{email:process.env.LOCKIN_TEST_EMAIL_A,password:process.env.LOCKIN_TEST_PASSWORD_A});
  expect(login.status()).toBe(200);
  expect((await login.json()).signedIn).toBe(true);
  try {
    await page.goto('/#analytics');
    await expect(page.getByRole('heading',{name:'Study activity'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Weekly targets and review'})).toBeVisible();
    await page.locator('nav').getByRole('button',{name:'Backups',exact:true}).click();
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Download CSV',exact:true}).click();
    const download=await pending;
    const buffer=await readFile(await download.path());
    const decoded=decodeBackup(buffer.toString(),'csv');
    expect(decoded.scope).toBe('account');
    await page.getByLabel('Backup file').setInputFiles({name:'live.csv',mimeType:'text/csv',buffer});
    await page.getByRole('button',{name:'Validate and preview'}).click();
    await expect(page.getByRole('heading',{name:'Restore preview'})).toBeVisible();
    await expect(page.getByRole('row',{name:'profiles 1 0'})).toBeVisible();
    const after=await post('backup_export');
    expect(after.status()).toBe(200);
    expect(isDeepStrictEqual((await after.json()).rows,{...decoded.rows})).toBe(true);
  } finally {
    expect((await post('logout')).status()).toBe(200);
  }
});
