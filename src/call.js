import {publicAge} from './introAge.js'
const CALL_LIMIT_MS = 29 * 60 * 1000 // Allow margin before the 30-minute TURN credential expires.
const CONNECTION_TIMEOUT_MS = 32000
const GATHER_TIMEOUT_MS = 6000
const DISCONNECT_GRACE_MS = 8000

async function relay(supabase, match_id, signal) {
  const { data, error } = await supabase.auth.getSession()
  if (signal.aborted) return
  if (error || !data?.session?.access_token) throw Error('Sign in again to start a call.')
  const r = await fetch('/api/turn', {
    method: 'POST', signal, redirect: 'error', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ match_id })
  })
  if (!r.ok) throw Error('Video relay unavailable.')
  const { iceServers } = await r.json()
  if (!Array.isArray(iceServers) || !iceServers.length) throw Error('Video relay unavailable.')
  return { iceServers, iceTransportPolicy: 'relay' }
}

// Pass a single, bounded media description to the native WebRTC parser.
// Refuse empty, host or server-reflexive candidates on either side.
function checked(description, type) {
  const sdp = description?.sdp
  if (description?.type !== type || typeof sdp !== 'string' || sdp.length > 65536 ||
      !sdp.startsWith('v=0') || sdp.includes('\0')) throw Error('Invalid media description.')
  const lines = sdp.split(/[\r\n]+/)
  const candidates = lines.filter(line => /^\s*a\s*=\s*candidate\s*:/i.test(line))
  const media = lines.filter(line => /^m=/i.test(line))
  if (!candidates.length || candidates.length > 64 ||
      !candidates.every(line => /^a=candidate:\S+ [12] (?:udp|tcp) \d+ [0-9a-f:.]+ \d+ typ relay(?: |$)/i.test(line)) ||
      (media.length !== 2 && !(media.length === 3 &&
        media.some(line => /^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel$/.test(line)))) || !media.some(line => line.startsWith('m=audio ')) ||
      !media.some(line => line.startsWith('m=video '))) throw Error('Invalid relay description.')
  // Never forward a local related address even if a browser supplies one.
  return { type, sdp: sdp.replace(/ raddr \S+ rport \d+/gi, ' raddr 0.0.0.0 rport 0') }
}

// One description per participant. Allow a short window after the first relay
// candidate to gather alternate transports without blocking on slow interfaces.
function gather(pc, signal) {
  if (pc.iceGatheringState === 'complete' || signal.aborted) return
  return new Promise(resolve => {
    const deadline = setTimeout(done, GATHER_TIMEOUT_MS)
    let grace
    function done() {
      clearTimeout(deadline)
      clearTimeout(grace)
      pc.onicegatheringstatechange = pc.onicecandidate = null
      signal.removeEventListener('abort', done)
      resolve()
    }
    function candidate() {
      if (pc.iceGatheringState === 'complete') done()
      else if (!grace && / typ relay\b/i.test(pc.localDescription?.sdp)) grace = setTimeout(done, 450)
    }
    signal.addEventListener('abort', done, { once: true })
    pc.onicecandidate = pc.onicegatheringstatechange = candidate
    candidate()
  })
}

export async function connect(s, stream, initiator, send, onTrack, fail, { supabase, onConnected }) {
  if (s.closed) return
  const controller = new AbortController()
  const { signal } = controller
  const inactive = () => signal.aborted || s.closed
  let pc, disconnect, callLimit, received = false, connected = false
  const deadline = setTimeout(() => end('Connection timed out. Try again.'), CONNECTION_TIMEOUT_MS)
  function cancel() {
    if (signal.aborted) return
    clearTimeout(deadline)
    clearTimeout(callLimit)
    clearTimeout(disconnect)
    controller.abort()
    if (!pc) return
    pc.ontrack = pc.onconnectionstatechange = pc.oniceconnectionstatechange = null
    pc.close()
  }
  s.cancel = cancel
  function end(message) {
    if (inactive()) return
    cancel()
    fail(message)
  }
  function stateChange() {
    if (inactive()) return
    const state = pc.connectionState || pc.iceConnectionState
    if (state === 'failed' || state === 'closed') return end('Connection lost. Try again.')
    if (state === 'disconnected' || pc.iceConnectionState === 'disconnected') {
      disconnect ??= setTimeout(() => end('Connection lost. Try again.'), DISCONNECT_GRACE_MS)
    } else if (state === 'connected' || state === 'completed') {
      clearTimeout(deadline)
      clearTimeout(disconnect)
      disconnect = undefined
      if (!connected) {
        connected = true
        onConnected?.()
      }
    }
  }
  async function publish() {
    await pc.setLocalDescription()
    if (inactive()) return
    await gather(pc, signal)
    if (!inactive()) await send(checked(pc.localDescription, initiator ? 'offer' : 'answer'))
  }
  try {
    const config = await relay(supabase, s.id, signal)
    if (inactive()) return
    callLimit = setTimeout(() => end('The 29-minute call limit was reached.'), CALL_LIMIT_MS)
    pc = s.pc = new RTCPeerConnection(config)
    for (const track of stream.getTracks()) pc.addTrack(track, stream)
    pc.ontrack = event => {
      if (inactive()) return
      if (!event.streams[0]) return end('The remote stream is unavailable.')
      onTrack(event.streams[0])
    }
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = stateChange
    if (s.games && pc.createDataChannel) {
      const channel = pc.createDataChannel('veyro-games', { negotiated: true, id: 8 })
      let introduced = false
      channel.onopen = () => {
        if (inactive()) return
        const age = publicAge(s.introAge)
        if (age) channel.send('intro:' + age)
        s.games.attach(text => channel.send(text))
      }
      channel.onmessage = ({data}) => {
        if (inactive()) return
        if (typeof data === 'string' && data.startsWith('intro:')) {
          const age = data.length <= 9 && publicAge(data.slice(6))
          if (age && !introduced) s.onAge?.(age)
          introduced = true
        } else s.games.receive(data)
      }
      channel.onclose = channel.onerror = s.games.offline
    }
    if (initiator) await publish()
  } catch {
    return end('Could not start a relayed call. Check your network or try again.')
  }
  return async description => {
    if (inactive() || received) return
    received = true
    try {
      await pc.setRemoteDescription(checked(description, initiator ? 'answer' : 'offer'))
      if (!inactive() && !initiator) await publish()
    } catch {
      end('Could not connect video. Please retry.')
    }
  }
}
