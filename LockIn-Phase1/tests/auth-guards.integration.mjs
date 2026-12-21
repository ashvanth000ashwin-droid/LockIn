import assert from 'node:assert/strict'
const origin = 'http://127.0.0.1:3001'
const page = await fetch(origin)
assert.equal(page.status, 200)
assert.ok((await page.text()).includes('data-configured="true"'))
console.log('PASS production page configured')
for (const [sentOrigin, status] of [[origin, 401], ['http://invalid.test', 403]]) {
  const result = await fetch(`${origin}/api/lockin`, {
    method: 'POST', headers: { origin: sentOrigin, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'load' }),
  })
  assert.equal(result.status, status)
  console.log(`PASS API guard ${status}`)
}
const confirmation = await fetch(`${origin}/auth/confirm?token_hash=invalid&type=email`, { redirect: 'manual' })
assert.equal(confirmation.status, 307)
assert.ok(confirmation.headers.get('location').includes('confirmation_failed'))
console.log('PASS invalid email confirmation rejected')
