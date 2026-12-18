// Run in an isolated test environment with an optional disposable dependency:
// tmp=$(mktemp -d); npm i --prefix "$tmp" --ignore-scripts node-turn@0.0.6
// NODE_PATH="$tmp/node_modules" node qa/relay.mjs
// Only the credential and session responses are synthetic. Chrome exchanges
// actual audio/video RTP through a temporary, authenticated loopback relay.
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { randomUUID, randomInt } from 'node:crypto'
import { chromium } from 'playwright-core'
import bin from '@sparticuz/chromium'
import assert from 'node:assert/strict'

const Turn = createRequire(import.meta.url)('node-turn')
const port = randomInt(20000, 30000)
const password = randomUUID()
const server = new Turn({
  listeningIps: ['127.0.0.1'], relayIps: ['127.0.0.1'], listeningPort: port,
  authMech: 'long-term', credentials: { veyro: password }, debugLevel: 'OFF'
})
const code = await readFile(new URL('../src/call.js', import.meta.url), 'utf8')
let browser
let passed = false
try {
  server.start()
  browser = await chromium.launch({ executablePath: await bin.executablePath(), args: [
    ...bin.args, '--allow-loopback-in-peer-connection',
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'
  ] })
  const page = await browser.newPage()
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost') return route.abort()
    if (url.pathname === '/call.js') return route.fulfill({ contentType: 'text/javascript', body: code })
    if (url.pathname === '/api/turn') return route.fulfill({ json: { iceServers: [{
      urls: ['turn:127.0.0.1:' + port + '?transport=udp'], username: 'veyro', credential: password
    }] } })
    return route.fulfill({ contentType: 'text/html', body: '<body></body>' })
  })
  await page.goto('http://localhost/')
  const stats = await page.evaluate(async () => {
    const { connect } = await import('/call.js')
    const sessions = [{ id: 'loopback' }, { id: 'loopback' }]
    const streams = []
    const errors = []
    const signals = []
    const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: 'fixture' } } }) } }
    try {
      const apply = await Promise.all(sessions.map(async (s, i) => {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
        streams.push(stream)
        return connect(s, stream, i === 0, d => { signals[i] = d }, media => { s.media = media },
          reason => errors.push(reason), { supabase, onConnected: () => { s.connected = true } })
      }))
      if (errors.length) throw Error(errors.join(', '))
      await apply[1](signals[0])
      await apply[0](signals[1])
      let current
      for (let n = 0; n < 65; n++) {
        await new Promise(resolve => setTimeout(resolve, 200))
        if (errors.length) throw Error(errors.join(', '))
        current = await Promise.all(sessions.map(async s => {
          const report = await s.pc.getStats()
          const rows = [...report.values()]
          const pair = report.get(rows.find(r => r.type === 'transport')?.selectedCandidatePairId)
          const inbound = rows.filter(r => r.type === 'inbound-rtp')
          return {
            connected: !!s.connected, tracks: s.media?.getTracks().length,
            local: report.get(pair?.localCandidateId)?.candidateType,
            remote: report.get(pair?.remoteCandidateId)?.candidateType,
            audioPackets: inbound.find(r => r.kind === 'audio')?.packetsReceived,
            frames: inbound.find(r => r.kind === 'video')?.framesDecoded
          }
        }))
        if (current.every(c => c.connected && c.frames > 1 && c.audioPackets > 1)) break
      }
      return current
    } finally {
      for (const s of sessions) s.cancel?.()
      for (const stream of streams) stream.getTracks().forEach(t => t.stop())
    }
  })
  console.log('Local TURN sessions', stats)
  for (const peer of stats) {
    assert.equal(peer.connected, true)
    assert.equal(peer.tracks, 2)
    assert.equal(peer.local, 'relay')
    assert.equal(peer.remote, 'relay')
    assert.ok(peer.frames > 1 && peer.audioPackets > 1)
  }
  passed = true
} catch (error) {
  console.error(error)
} finally {
  await browser?.close()
  server.stop()
}
// node-turn leaves timers alive until allocation expiry after stop().
// This standalone test owns its process and all relay sockets.
process.exit(passed ? 0 : 1)
