import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

// Run against the explicitly authorized disposable project only. Never print credentials or sessions.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
assert.equal(url, 'https://cgogafqgbrzrywcccykx.supabase.co', 'Expected LockIn-test project')
assert.ok(key, 'Missing publishable key')
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const anon = client()
const anonymous = await anon.rpc('lockin_action', { action: 'load', payload: {} })
assert.ok(anonymous.error, 'Anonymous RPC must be denied')
console.log('PASS anonymous RPC denied')
const tables = ['profiles', 'schedule_versions', 'schedule_blocks', 'days', 'overrides', 'missions', 'logs', 'workouts', 'exercises', 'events']
for (const table of tables) {
  const result = await anon.from(`lockin_${table}`).select('*').limit(1)
  assert.ok(result.error || result.data.length === 0, `Anonymous access: ${table}`)
}
console.log('PASS anonymous access denied across all 10 tables')
for (const suffix of ['A', 'B']) {
  for (const field of ['EMAIL', 'PASSWORD']) {
    assert.ok(process.env[`LOCKIN_TEST_${field}_${suffix}`], `Missing LOCKIN_TEST_${field}_${suffix}; use two confirmed disposable accounts in .env.test.local`)
  }
}
const a = client(), b = client()
const sessions = []
const events = []
let checks = 2
async function check(label, fn) { await fn(); checks++; console.log(`PASS ${label}`) }
async function rpc(c, action, payload = {}) {
  const result = await c.rpc('lockin_action', { action, payload })
  assert.ifError(result.error && new Error(`${action}: ${result.error.code}`))
  return result.data
}
try {
  for (const [c, suffix] of [[a, 'A'], [b, 'B']]) {
    const result = await c.auth.signInWithPassword({ email: process.env[`LOCKIN_TEST_EMAIL_${suffix}`], password: process.env[`LOCKIN_TEST_PASSWORD_${suffix}`] })
    assert.ifError(result.error && new Error(`Account ${suffix} login failed: ${result.error.code}`))
    sessions.push(result.data.user.id)
    await check(`account ${suffix} authenticated and refresh token works`, async () => {
      const refreshed = await c.auth.refreshSession()
      assert.ifError(refreshed.error)
      const verified = await c.auth.getUser()
      assert.ifError(verified.error)
      assert.equal(verified.data.user.id, result.data.user.id)
    })
  }
  assert.notEqual(sessions[0], sessions[1], 'Two distinct accounts required')
  for (const [c, suffix] of [[a, 'A'], [b, 'B']]) {
    await check(`account ${suffix} loads an idempotent workspace`, async () => {
      const first = await rpc(c, 'load')
      const second = await rpc(c, 'load')
      assert.ok(first.versions.length >= 1)
      assert.deepEqual(second.versions, first.versions)
      assert.ok(Array.isArray(second.logs))
    })
    const id = randomUUID()
    events.push([c, id])
    await rpc(c, 'event', { id, date: '2026-12-23', title: 'LockIn integration fixture', kind: 'Task' })
  }
  for (const [c, own, foreign, suffix] of [[a, sessions[0], sessions[1], 'A'], [b, sessions[1], sessions[0], 'B']]) {
    await check(`account ${suffix} sees no foreign rows across all 10 tables`, async () => {
      for (const table of tables) {
        const result = await c.from(`lockin_${table}`).select('*').eq('owner', foreign)
        assert.ifError(result.error)
        assert.equal(result.data.length, 0, `Foreign read: ${table}`)
      }
      const profile = await c.from('lockin_profiles').select('owner')
      assert.ifError(profile.error)
      assert.deepEqual(profile.data, [{ owner: own }])
    })
    await check(`account ${suffix} direct writes denied across all 10 tables`, async () => {
      for (const table of tables) {
        const result = await c.from(`lockin_${table}`).delete().eq('owner', own)
        assert.ok(result.error, `Direct delete unexpectedly allowed: ${table}`)
        assert.equal(result.error.code, '42501')
      }
      const insert = await c.from('lockin_events').insert({ owner: own, id: randomUUID(), date: '2026-12-23', title: 'Denied fixture', kind: 'Task' })
      assert.equal(insert.error?.code, '42501')
      const update = await c.from('lockin_events').update({ title: 'Denied change' }).eq('owner', own)
      assert.equal(update.error?.code, '42501')
    })
  }
  await check('foreign RPC update and delete cannot alter another account event', async () => {
    const id = events[0][1]
    await rpc(b, 'delete_event', { id })
    await rpc(b, 'event', { id, owner: sessions[0], date: '2026-12-23', title: 'Other owner fixture', kind: 'Task' })
    events.push([b, id])
    const original = await a.from('lockin_events').select('title').eq('id', id).single()
    assert.ifError(original.error)
    assert.equal(original.data.title, 'LockIn integration fixture')
    const other = await b.from('lockin_events').select('owner').eq('id', id).single()
    assert.ifError(other.error)
    assert.equal(other.data.owner, sessions[1])
  })
  await check('unsupported RPC action rejected', async () => {
    const result = await a.rpc('lockin_action', { action: 'unsupported', payload: {} })
    assert.ok(result.error)
  })
  const appOrigin = process.env.LOCKIN_TEST_APP_ORIGIN || 'http://127.0.0.1:3001'
  assert.ok(['http://127.0.0.1:3001', 'http://localhost:3001'].includes(appOrigin), 'Use the local production test server')
  for (const suffix of ['A', 'B']) {
    await check(`production app account ${suffix} cookie login, load, reload and logout`, async () => {
      const post = (body, cookie = '') => fetch(`${appOrigin}/api/lockin`, {
        method: 'POST', headers: { origin: appOrigin, 'content-type': 'application/json', cookie }, body: JSON.stringify(body),
      })
      const login = await post({ action: 'login', email: process.env[`LOCKIN_TEST_EMAIL_${suffix}`], password: process.env[`LOCKIN_TEST_PASSWORD_${suffix}`] })
      assert.equal(login.status, 200)
      assert.equal((await login.json()).signedIn, true)
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      assert.ok(cookie, 'Login must issue session cookies')
      const load = await post({ action: 'load' }, cookie)
      assert.equal(load.status, 200)
      assert.ok((await load.json()).versions.length >= 1)
      const page = await fetch(appOrigin, { headers: { cookie } })
      assert.equal(page.status, 200)
      assert.ok((await page.text()).includes(`data-user="${sessions[suffix === 'A' ? 0 : 1]}"`))
      const logout = await post({ action: 'logout' }, cookie)
      assert.equal(logout.status, 200)
      assert.ok(logout.headers.getSetCookie().some(value => /Max-Age=0/i.test(value)), 'Logout must clear session cookies')
      const unauthenticated = await post({ action: 'load' })
      assert.equal(unauthenticated.status, 401)
    })
  }
} finally {
  for (const [c, id] of events) await rpc(c, 'delete_event', { id })
  for (const c of [a, b]) {
    const result = await c.auth.signOut({ scope: 'local' })
    assert.ifError(result.error)
    const user = await c.auth.getUser()
    assert.equal(user.data.user, null)
  }
  console.log('PASS fixture events removed and both clients signed out')
}
console.log(`Completed ${checks + 1} integration checks. Disposable account profiles and default schedules are retained.`)
