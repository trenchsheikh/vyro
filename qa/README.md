# Veyro release checks

From the repository root on Linux with Node 24, install locked dependencies with `npm ci`. Then run:

```sh
npm test
npm run build
node qa/matching.mjs
```

The browser suite builds its own temp bundle, binds 127.0.0.1:5195 and tears it down. It uses the production UI, Supabase JS client, authenticated RPCs and all SQL migrations in disposable PGlite. Playwright substitutes Auth sessions, HTTP delivery to PostgREST, TURN credentials and peer connections. Chromium supplies fake camera and microphone tracks. WebSocket delivery is deliberately unavailable to exercise the polling fallback. Test credentials cannot sign in to a hosted project. The separate `npm run test:browser` preview smoke test requires a local dev server with Supabase **unset** and tests the same-device demo only.

The offline tests do not certify media delivery, relay privacy, concurrent database throughput, email authentication or Supabase Realtime policies. Require a private live acceptance test before public traffic.

## Private acceptance test

Use only independently reviewed adult testers and a dedicated Veyro deployment. Keep public admission closed. Record the deployment SHA, browser versions, network types, pass/fail, durations and incident IDs. Omit credentials, SDP, identifying images, recordings, IP addresses and message content.

- [ ] Check email confirmation and sign-in in two separate sessions, one on cellular and one on Wi-Fi. Verify an unapproved account cannot join. Verify matching starts paused and can be opened for approved testers only.
- [ ] Deny device permissions and retry. Cancel during a search and confirm the camera light goes out. Test mobile landscape, portrait and on-screen keyboard.
- [ ] Join on device A, then join on B. Check profile visibility and measure the time from the second join to matching and first decoded frame in each direction. With nobody available, the UI must wait. Check wakeups with Realtime enabled and fallback when disconnected.
- [ ] Observe moving remote video and intelligible bidirectional audio using headphones. In each browser's WebRTC diagnostics confirm the selected local and remote candidate types are relay, bytes received increase on both media tracks, and no direct connection fallback occurs during a controlled TURN outage.
- [ ] Verify mute, pause, resume, two-way text, End, Next with a third user, backgrounding, disconnect/reconnect and stale sessions. Check the previous pair cannot see each other's new conversation. Test crossing the scheduled call timeout.
- [ ] After Next, have both testers search again. Confirm they can reconnect immediately with a fresh call and empty message history.
- [ ] Use a labelled test incident to verify reporting after disconnect, immediate media cutoff on report, blocking after a fresh search and appearance in the MFA-protected moderation queue. Have a moderator test suspension and appeals with designated test accounts.
- [ ] Pause matching mid-call. Verify sessions close, users cannot rejoin, reports remain available, and scheduled cleanup executes. Leave matching paused until an operator signs off.
- [ ] Run an authorised private load test before increasing capacity. Monitor pairing latency, orphaned sessions, rate limits, database locks, TURN usage and moderation queue response time. Stop on privacy failures, broken eligibility checks, orphaned media, or unexpected billing.

## Local media path

For the optional Linux native relay pass, install the development-only relay in a temporary location outside the project. This server listens only on loopback, uses random temporary credentials and must never be deployed.

```sh
tmp=$(mktemp -d)
npm install --prefix "$tmp" --ignore-scripts node-turn@0.0.6
NODE_PATH="$tmp/node_modules" node qa/relay.mjs
NODE_PATH="$tmp/node_modules" node qa/matching.mjs --relay
```

The first test checks both WebRTC endpoints for received audio and decoded video. The second combines local TURN with the isolated accounts and SQL suite. Both use synthetic devices and local credentials. These checks do not use Cloudflare, a hosted Supabase account, or two physical networks.

For the full two-player game run use a local coturn binary with
`COTURN="$(command -v turnserver)" node qa/matching.mjs --relay`.
The test starts a loopback-only relay with temporary credentials, uses desktop
and phone-sized Chromium contexts and checks a declined invitation, all four
games, chat alongside chess and call teardown. The older node-turn fixture
can time out when Chromium refreshes its channel binding during longer calls.

## Tournament checks

Run `node qa/cups.mjs` for the disposable ten-player database suite. Run
`COTURN="$(command -v turnserver)" node qa/matching.mjs --relay --cup` for the
desktop/mobile video final with synthetic devices, local auth fixtures, PGlite
and a local adapter for the move validator. It plays a legal checkmate and checks
winner-only claim submission. Neither test creates production accounts or funds.

The cup-play Edge Function checks the bearer token against Auth before using
a server-only RPC. Deploy the shared src/rules.js alongside the function with
the chess.js import map. The hosted function handles its own authentication.
A successful browser move cannot set a winner or turn directly. Legal moves
do not rule out collusion, account farming or use of outside chess engines.

## Funding and review

No payments or cash wagers run in this release. Play credits have no cash value.
Only after confirming an external contribution, an operator can record it in
a private SQL session via vyro_private.fund_cup(lobby_uuid, usd_cents, receipt_id).
The receipt must be unique. The funded amount freezes when a bracket starts.
This records a receipt, it does not transfer money.

Keep claims private. Review the champion, game records and eligibility before
any manual payout. Wallet format checks do not establish wallet ownership.
The 24-hour target is conditional on review. No funds are automatically sent.
