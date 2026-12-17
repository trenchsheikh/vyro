# VYRO — Meet beyond borders.

Original purple/black social-discovery MVP based on the supplied VYRO brand reference and video-chat product brief. React + Vite, Supabase Auth/Postgres, browser WebRTC. No proprietary Azar branding or assets.

## Run locally

```sh
npm ci
cp .env.example .env.local
npm run dev
npm test
npm run build
```

The marketing site and local camera preview work without a backend. An unconfigured backend never pretends to have online users or accepts payments. Use HTTPS (or localhost) for media permission.

## Backend setup

1. Create a separate Supabase project in the approved organization, ideally London (`eu-west-2`).
2. Apply the SQL migration in `supabase/migrations` to the new project (SQL editor or Supabase CLI linked to that project). **Never apply it to an existing unrelated database.**
3. Copy the project's API URL and publishable key into `.env.local`:
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`. These are public browser settings; do not use the secret or service-role key.
4. Enable email/password signup and email verification. Set the deployed site URL/redirect URLs in Supabase Auth, configure production SMTP and CAPTCHA, and make sure both users sign in and save a profile.
5. Keep public live matching disabled until adults are verified. For a private test with an already verified consenting adult, a trusted database operator can mark that **specific** account as verified:
   ```sql
   update vyro_private.profiles
   set age_verified_at = now()
   where user_id = 'VERIFIED-TEST-ACCOUNT-UUID';
   ```
   This is a controlled beta mechanism, not production age assurance. Never mark all users verified, and never give browser access to these tables.
6. Grant moderation rights to a specific trusted operator (after they create a Supabase account):
   ```sql
   insert into vyro_private.admins(user_id) values ('TRUSTED-MODERATOR-UUID');
   ```
   The admin dashboard is only available to those accounts. Review open reports and appeals, suspend or reinstate users. The API independently enforces roles.
7. Two verified adult test accounts, separate browsers/devices: Start video chat → consent → Start matching. Check video/audio, Next, End, block/report, timeout, and location preferences. The queue excludes recent matches and blocked pairs. STUN-only connections may fail across restricted networks without TURN.

## Architecture and safety

- Authenticated RPC is the sole browser-facing access path. Private tables, RLS, no direct grants, server-derived user IDs and premium/admin authorization.
- A transactional queue pairs compatible available users. Both preferences must match. Queue heartbeat expires after 20 seconds; an abandoned match expires after 25 seconds. Recent matches are avoided for 5 minutes.
- Signalling: small, authenticated offer/answer/ICE messages polled every 1.25 s. WebRTC media is exchanged peer-to-peer (or via TURN after configured). No calls are recorded by the app. Signalling is not video/audio storage.
- A global transaction lock prevents double assignment; deliberately simple for a low-traffic MVP. For growth move to dedicated/partitioned matchmaking, push-based private signalling, scheduled cleanup and observability. Do not deploy at 1,000+ concurrency without load testing.
- Reports also block the other participant and end the match. Moderators can investigate report metadata, suspend or reinstate on appeal. No automatic content detection or human coverage included.
- Country data is self-reported, not geolocation or nationality verification. Country list covers the initial launch regions; broaden it if needed.
- Age assurance, CAPTCHA and robust abuse/IP/device controls must be implemented and independently reviewed before public launch. Profile photos, live profile discovery, messaging/reactions and follow/friends are deferred.
- Runtime opportunistic cleanup removes stale queue entries and short-lived signalling and rate counters. Before production, schedule a restricted server-side cleanup job (e.g., pg_cron), approve retention timelines for profile/match/report/appeal records, and implement data-rights/deletion/support operations.

## TURN (required for reliable real-world calls)

By default the app uses a public STUN server for basic connectivity. Configure a reputable TURN service or a managed coturn deployment. Add an HTTPS server-side endpoint that verifies the caller's Supabase JWT, checks account access, rate-limits token requests and returns short-lived credentials:
```json
{"iceServers":[{"urls":"stun:stun.example.com:3478"},{"urls":["turn:turn.example.com:3478","turns:turn.example.com:443"],"username":"expiring-user","credential":"expiring-secret"}]}
```
Set `VITE_ICE_SERVER_ENDPOINT` to that endpoint. Do not put long-lived relay credentials in Vite environment variables. The endpoint should permit only intended VYRO origins.

## Premium (owner chooses price and provider)

Free worldwide matching remains free. Server-side location entitlements are checked at every queue join and poll. Premium UI intentionally shows "Coming soon" and has no checkout until the owner selects a monthly price and payment processor. Set `VITE_PREMIUM_PRICE` once confirmed. Implement provider-hosted checkout and billing portal; verified, idempotent server-only webhook events should update `vyro_private.entitlements` with provider ID and paid-through time. Never grant premium based on a browser redirect or client assertion. Add cancellation, renewal notice, refund/consumer terms and account billing management.

## Deployment on Vercel or another HTTPS static host

Import the GitHub repository, framework Vite, build command `npm run build`, output folder `dist`; enter environment variables in host project settings, not in this public repo. Use hash navigation so routes work without rewrite rules. Configure the production domain in Supabase auth. Test Safari iOS, Android Chrome, desktop Chrome/Firefox and weak networks with two real devices.

## Traffic and cost planning

Relay egress depends on codec, quality, relay percentage, minutes, and provider. Example capacity model, **not a provider quote**: 300 kbps outbound video/audio per participant = approximately 0.135 GB/hour of relay egress per relayed participant. At 30% relayed and 100/1,000/10,000 concurrent participants, that is ~4.05/40.5/405 GB per busy hour (before overhead). Multiply by actual busy hours and provider price per GB. Load test database and TURN separately; add auth MAU, host, DB, moderation staffing and age-verification costs. Use provider calculators before committing budget.

## Verification

`npm test` runs SQL against local PGlite with a Supabase auth mock and validates age gates, premium, matching, signalling access, reports, suspensions, appeals and private-table access; it also tests matching helpers. Run `npm run test:browser` against a locally running dev server for UI/media smoke checks (headless Chromium with fake camera and microphone). Real two-device calls and hosted Supabase still need acceptance testing.

## Launch checklist

- Owner approval: Supabase organization, domain/hosting, subscription provider and monthly price.
- Production TURN, age verification, email delivery, CAPTCHA, abuse protection, privacy/data retention, account deletion, moderator staffing and escalation.
- UK legal/safety/privacy and subscription review; finalize operator identity and policies. The included legal pages are drafts, not approved legal guidance.
- Private verified adult beta, real-device QA, load testing, observability and incident response before public release.

The supplied branding image provides the illustrative landing-page portraits; confirm asset usage rights before public launch. These are marketing illustrations, not real-time users.
