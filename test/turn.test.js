import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/turn.js'

const match_id = 'aaf9eeda-4251-4094-90d1-1d8e36206503'
const authorization = 'Bearer test.jwt.value'
const headers = { authorization, 'content-type': 'application/json' }
const request = { method: 'POST', headers, body: { match_id } }
const server = { urls: ['turns:turn.cloudflare.com:443?transport=tcp'], username: 'name', credential: 'tmp' }
Object.assign(process.env, {
  TURN_KEY_ID: 'key', TURN_KEY_API_TOKEN: 'secret', VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'pk'
})
async function run(req, ...responses) {
  const calls = []
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), ...opts })
    const result = responses.shift()
    if (result instanceof Error) throw result
    return result
  }
  const res = {
    headers: {}, code: 200, calls,
    setHeader(k, v) { this.headers[k] = v },
    status(code) { this.code = code; return this },
    end() {}, json(value) { this.value = value }
  }
  await handler(req, res)
  assert.match(res.headers['Cache-Control'], /no-store/)
  return res
}
test('TURN rejects malformed, cross-site and unauthorized requests before making an upstream call', async () => {
  for (const [change, status] of [
    [{ method: 'GET' }, 405],
    [{ headers: {} }, 401],
    [{ headers: { ...headers, authorization: 'Bearer bad' } }, 401],
    [{ headers: { ...headers, 'sec-fetch-site': 'cross-site' } }, 403],
    [{ headers: { authorization } }, 415],
    [{ headers: { ...headers, 'content-length': '5000' } }, 413],
    [{ body: { match_id: null } }, 400],
    [{ body: { match_id, ttl: 86400 } }, 400]
  ]) {
    const res = await run({ ...request, ...change })
    assert.equal(res.code, status)
    assert.equal(res.calls.length, 0)
  }
})
test('TURN fails closed on missing credentials, authorization failure, timeout or untrusted upstream response', async () => {
  const token = process.env.TURN_KEY_API_TOKEN
  delete process.env.TURN_KEY_API_TOKEN
  assert.equal((await run(request)).code, 503)
  process.env.TURN_KEY_API_TOKEN = token
  for (const [response, status] of [
    [Response.json({ ok: 'true' }), 403], [Response.json({ ok: true }, { status: 401 }), 403],
    [new Response('', { status: 429 }), 429], [new DOMException('secret', 'TimeoutError'), 504]
  ]) {
    const res = await run(request, response)
    assert.equal(res.code, status)
    assert.equal(res.calls.length, 1)
    assert.equal(res.value, undefined)
  }
  for (const bad of [new Error('secret'), new Response('bad'), Response.json({ iceServers: [
    { ...server, urls: ['turn:other.example:443'] }
  ] })]) {
    const res = await run(request, Response.json({ ok: true }), bad)
    assert.equal(res.code, 502)
    assert.equal(res.value, undefined)
  }
})
test('TURN forwards authorization only to the RPC and returns only scoped Cloudflare relay endpoints', async () => {
  const res = await run(request, Response.json({ ok: true }), Response.json({ iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    { ...server, urls: [...server.urls, 'turn:other.example:80'], ignored: 'secret' }
  ] }))
  assert.equal(res.code, 200)
  assert.deepEqual(res.value, { iceServers: [server] })
  const [auth, grant] = res.calls
  assert.equal(auth.headers.authorization, authorization)
  assert.equal(auth.url, 'https://test.supabase.co/rest/v1/rpc/vyro')
  assert.deepEqual(JSON.parse(auth.body), { action: 'relay', payload: { match_id } })
  assert.equal(grant.headers.Authorization, 'Bearer secret')
  assert.equal(grant.url, 'https://rtc.live.cloudflare.com/v1/turn/keys/key/credentials/generate-ice-servers')
  assert.deepEqual(JSON.parse(grant.body), { ttl: 1800 })
  for (const call of res.calls) {
    assert.equal(call.redirect, 'error')
    assert.ok(call.signal instanceof AbortSignal)
  }
})
