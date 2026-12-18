// Keep the TURN key and all upstream responses server-side. Only the scoped,
// temporary ICE credentials may leave this endpoint.
const MATCH_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const TURN_URL = /^turns?:turn\.cloudflare\.com:(?:80|443|3478|5349)(?:\?transport=(?:udp|tcp))?$/i
const TTL_SECONDS = 30 * 60

function filterServers(data) {
  if (!Array.isArray(data?.iceServers)) return []
  const result = []
  for (const entry of data.iceServers) {
    const { urls, username, credential } = entry || {}
    if (typeof username !== 'string' || typeof credential !== 'string' || !username || !credential) continue
    const safe = [urls].flat().filter(url => typeof url === 'string' && TURN_URL.test(url))
    if (safe.length) result.push({ urls: safe, username, credential })
  }
  return result
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }
  const source = req.headers['sec-fetch-site']
  if (source && source !== 'same-origin') return res.status(403).end()
  const authorization = req.headers.authorization
  if (typeof authorization !== 'string' || authorization.length > 8192 ||
      !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return res.status(401).end()
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'])) return res.status(415).end()
  if (Number(req.headers['content-length']) > 1024) return res.status(413).end()

  const { TURN_KEY_ID, TURN_KEY_API_TOKEN, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env
  if (!TURN_KEY_ID || !TURN_KEY_API_TOKEN || !VITE_SUPABASE_URL?.startsWith('https://') ||
      !VITE_SUPABASE_PUBLISHABLE_KEY) return res.status(503).end()

  let match_id
  try {
    const body = req.body
    match_id = body?.match_id
    if (typeof match_id !== 'string' || !MATCH_ID.test(match_id) ||
        Object.keys(body).length !== 1) return res.status(400).end()
  } catch {
    return res.status(400).end()
  }
  try {
    // PostgREST validates the JWT. The RPC independently checks the principal,
    // their current match and the shared per-account and per-match budgets.
    const auth = await fetch(new URL('/rest/v1/rpc/vyro', VITE_SUPABASE_URL), {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { authorization, apikey: VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'relay', payload: { match_id } })
    })
    if (auth.status === 429) return res.status(429).end()
    if (auth.status >= 500) return res.status(503).end()
    if (!auth.ok || (await auth.json())?.ok !== true) return res.status(403).end()

    const result = await fetch(
      'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(TURN_KEY_ID) +
      '/credentials/generate-ice-servers', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4500),
        headers: { Authorization: 'Bearer ' + TURN_KEY_API_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: TTL_SECONDS })
      })
    if (!result.ok) return res.status(502).end()
    const iceServers = filterServers(await result.json())
    if (!iceServers.length) return res.status(502).end()
    return res.json({ iceServers })
  } catch (error) {
    return res.status(error?.name === 'TimeoutError' ? 504 : 502).end()
  }
}
