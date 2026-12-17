# Veyro — Meet beyond borders.

One-to-one video and text chat with React, Vite and Supabase Auth/Postgres.

## Run locally

```sh
npm ci
cp .env.example .env.local
npm run dev
npm test
npm run build
```

Without Supabase settings, open #chat, select a country, enable the camera and microphone and choose Preview in two tabs. Create a second profile in the new tab. The two windows share local camera streams and mute playback to prevent feedback. This preview does not test TURN.

## Backend setup

1. Create a separate Supabase project in a dedicated Veyro organization, ideally London (`eu-west-2`).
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
7. Test two verified adult accounts on separate devices. Check profile visibility, messages in both directions, Next, End, block, report and timeout.

## Architecture and safety

- Authenticated RPC is the sole browser-facing access path. Private tables, RLS, no direct grants, server-derived user IDs and premium/admin authorization.
- A transactional queue pairs compatible available users. Both preferences must match. Queue heartbeat expires after 20 seconds; an abandoned match expires after 25 seconds. Recent matches are avoided for 5 minutes.
- Text messages are stored in Postgres. Opportunistic cleanup removes messages older than 15 minutes during queue activity. Schedule regular cleanup before launch.
- A global transaction lock prevents double assignment; deliberately simple for a low-traffic MVP. For growth move to dedicated/partitioned matchmaking, push-based private messaging, scheduled cleanup and observability. Do not deploy at 1,000+ concurrency without load testing.
- Reports also block the other participant and end the match. Moderators can investigate report metadata, suspend or reinstate on appeal. No automatic content detection or human coverage included.
- Country data is self-reported, not geolocation or nationality verification.
- Age assurance, CAPTCHA and robust abuse/IP/device controls must be implemented and independently reviewed before public launch. Profile photos, live profile discovery, reactions and follow/friends are deferred.
- Runtime opportunistic cleanup removes stale queue entries and short-lived messages and rate counters. Before production, schedule a restricted server-side cleanup job (e.g., pg_cron), approve retention timelines for profile/match/report/appeal records, and implement data-rights/deletion/support operations.

## Premium (owner chooses price and provider)

Free worldwide matching remains free. Server-side location entitlements are checked at every queue join and poll. Premium UI intentionally shows "Coming soon" and has no checkout until the owner selects a monthly price and payment processor. Set `VITE_PREMIUM_PRICE` once confirmed. Implement provider-hosted checkout and billing portal; verified, idempotent server-only webhook events should update `vyro_private.entitlements` with provider ID and paid-through time. Never grant premium based on a browser redirect or client assertion. Add cancellation, renewal notice, refund/consumer terms and account billing management.

## Deployment on Vercel or another HTTPS static host

Import the GitHub repository, framework Vite, build command `npm run build`, output folder `dist`; enter environment variables in host project settings, not in this public repo. Use hash navigation so routes work without rewrite rules. Configure the production domain in Supabase auth. Test Safari iOS, Android Chrome, desktop Chrome/Firefox and weak networks with two real devices.

## Verification

Run npm test for PGlite and matching tests. Run npm run test:browser against the local dev server to check mobile layouts and two-tab chat.

## Launch checklist

- Owner approval: Supabase organization, domain/hosting, subscription provider and monthly price.
- Age verification, email delivery, CAPTCHA, abuse protection, privacy/data retention, account deletion, moderator staffing and escalation.
- UK legal/safety/privacy and subscription review; finalize operator identity and policies. The included legal pages are drafts, not approved legal guidance.
- Private verified adult beta, real-device QA, load testing, observability and incident response before public release.

The homepage uses a full-resolution WebP copy of the approved global landmark artwork.

## Video deployment

Apply the bundled initial schema to a fresh Veyro database. The new match columns and signal and relay RPC actions are required. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY on Vercel. Add Cloudflare Realtime TURN_KEY_ID and TURN_KEY_API_TOKEN as server-only environment variables. Redeploy. Never prefix TURN secrets with VITE_.

The client requires a relay for matched calls. The Vercel /api/turn function verifies the user's match via Supabase before issuing time-limited credentials. Calls fail closed without the relay. Keep a usage budget on the provider. Test two verified accounts across Wi-Fi and cellular including audio playback, denial, disconnects, Next, End and reporting. Two-tab playback is a separate local demo.
