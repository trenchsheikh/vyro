import test from 'node:test'
import assert from 'node:assert/strict'
import { connect } from '../src/call.js'

function description(type, candidate = 'relay') {
  return { type, sdp: [
    'v=0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'm=video 9 UDP/TLS/RTP/SAVPF 96',
    'a=candidate:1 1 udp 1677734911 192.0.2.3 55432 typ ' + candidate + ' raddr 192.0.2.5 rport 5000', ''
  ].join('\r\n') }
}
function harness(opts = {}) {
  const sent = [], errors = [], streams = [], states = []
  const s = { id: 'match' }
  const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } }
  globalThis.fetch = opts.fetch || (async () => Response.json({ iceServers: [{ urls: ['turn:turn.cloudflare.com:3478'] }] }))
  globalThis.RTCPeerConnection = class {
    constructor(config) { this.config = config; this.iceGatheringState = opts.gather || 'complete' }
    addTrack() {}
    close() { this.closed = true }
    async setLocalDescription() {
      this.localDescription = description(this.remoteDescription ? 'answer' : 'offer', opts.candidate)
    }
    async setRemoteDescription(data) { this.remoteDescription = data }
    state(value) { this.connectionState = value; this.onconnectionstatechange?.() }
  }
  const start = initiator => connect(s, { getTracks: () => [] }, initiator, x => sent.push(x),
    x => streams.push(x), x => errors.push(x), { supabase, onConnected: () => states.push('connected') })
  return { s, sent, errors, streams, states, start }
}
test('caller and callee negotiate relay media exactly once and release callbacks', async () => {
  for (const caller of [true, false]) {
    const { s, sent, errors, streams, states, start } = harness()
    const receive = await start(caller)
    assert.equal(s.pc.config.iceTransportPolicy, 'relay')
    assert.equal(sent.length, caller ? 1 : 0)
    const remote = description(caller ? 'answer' : 'offer')
    await Promise.all([receive(remote), receive(remote)])
    assert.equal(sent.length, 1)
    assert.equal(sent[0].type, caller ? 'offer' : 'answer')
    assert.doesNotMatch(sent[0].sdp, /192\.0\.2\.5/)
    s.pc.ontrack({ streams: ['stream'] })
    assert.deepEqual(streams, ['stream'])
    s.pc.state('connected')
    s.pc.state('disconnected')
    s.pc.state('connected')
    assert.deepEqual(states, ['connected'])
    s.cancel()
    s.cancel()
    assert.equal(s.pc.closed, true)
    assert.equal(s.pc.ontrack, null)
    assert.deepEqual(errors, [])
  }
})
test('reject host, mixed, malformed, empty and wrong-role signaling', async () => {
  for (const data of [description('offer', 'host'), description('answer'), { type: 'offer', sdp: '' },
    { ...description('offer'), sdp: description('offer').sdp + 'a=candidate:1 1 udp 1 192.0.2.1 1 typ srflx\r\n' }]) {
    const { s, sent, errors, start } = harness()
    await (await start(false))(data)
    assert.equal(s.pc.closed, true)
    assert.equal(s.pc.remoteDescription, undefined)
    assert.equal(sent.length, 0)
    assert.equal(errors.length, 1)
  }
  const { s, sent, errors, start } = harness({ candidate: 'host' })
  await start(true)
  assert.equal(s.pc.closed, true)
  assert.equal(sent.length, 0)
  assert.equal(errors.length, 1)
})
test('no direct fallback on failed relay, and cancelling a pending grant prevents late connection', async () => {
  const denied = harness({ fetch: async () => new Response('', { status: 403 }) })
  await denied.start(true)
  assert.equal(denied.s.pc, undefined)
  assert.equal(denied.errors.length, 1)
  const ready = Promise.withResolvers()
  const h = harness({ fetch: (_, { signal }) => {
    ready.resolve()
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('cancel'))))
  } })
  const pending = h.start(true)
  await ready.promise
  h.s.cancel()
  await pending
  assert.equal(h.s.pc, undefined)
  assert.deepEqual(h.errors, [])
})
test('disconnect, timeout and call cap close the session once', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [phases, ms] of [[[], 32000], [['connected', 'disconnected'], 8000],
                             [['connected'], 29*60000], [['failed'], 0]]) {
    const { s, errors, start } = harness()
    await start(true)
    for (const phase of phases) s.pc.state(phase)
    t.mock.timers.tick(ms)
    assert.equal(s.pc.closed, true)
    t.mock.timers.tick(3600000)
    assert.equal(errors.length, 1)
  }
})
