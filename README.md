# Veyro

One-to-one video and text chat. The default deployment is a two-window preview. Production matching requires a dedicated Supabase project and a server-only Cloudflare TURN key. New databases start paused.

## Development

Use Node 24. Run `npm ci`, `npm run dev` and open `#chat`. Without Supabase, the preview uses two windows on the same origin, clones the first camera and mutes playback. It cannot connect strangers.

Run `npm run verify` for database, endpoint, client, build and three-session tests. Run `npm run test:browser` against a local unconfigured dev server on port 5173 for the camera preview. See [QA coverage and private acceptance checklist](qa/README.md). Vite alone does not serve Vercel functions.

## Deployment order

1. Create a new, empty Veyro project in its own Supabase organisation. Do not run these initial schema files over an existing database. Set the site URL and exact redirect allowlist to the production origin with trailing slash. For provider registration allow new Auth users only after applying the guest identity migration. Email registrations still require an invitation. Enable email confirmation, password policy, Auth rate limits, production SMTP, authenticator MFA, and disable public Realtime channels. Use the operator invitation procedure in SAFETY.md before creating email accounts.
2. Enable Supabase Cron first. Apply all SQL migrations in filename order. If either fails, keep the frontend in preview and access closed. Verify that the private schema is not exposed, that the authenticated public RPC is available, and that cleanup runs successfully. Run the read-only checks in `supabase/preflight.sql`. See [SAFETY.md](SAFETY.md) for explicit operator approval, escalation and shutdown.
3. Create a dedicated Cloudflare Realtime TURN key. Configure usage alerts and an abuse response owner. In the Vercel production environment set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for accounts. Set both TURN_KEY_ID and TURN_KEY_API_TOKEN together for calls. Without that pair hosted builds keep matching paused. Mark TURN credentials sensitive. Never prefix relay secrets with VITE_. Keep preview environments separate. Use the standard hosted Supabase origin. A fresh build is required after changing frontend settings.
4. Keep VITE_ALLOW_SIGNUP=false. For CAPTCHA-protected login, configure the Turnstile site for the deployment hostname, put the secret in Supabase Auth and the public site key in VITE_TURNSTILE_SITE_KEY, then verify sign-in before inviting testers. Enabling public signup requires separate review and a server-side Auth configuration change. Email registration remains invitation-only.
5. Redeploy. Confirm that an unsigned POST to /api/turn returns 401, an unapproved account cannot queue, a verified account sees matching paused, and a moderator without a second factor cannot see case data. Apply request and bandwidth budgets at the edge. Test recovery and revocation procedures. Staff the private test window and run the acceptance checklist before any expansion.

## Operation

- Supabase assigns a pair transactionally. Clients subscribe to private, user-specific wakeups without message content. The authenticated RPC reads state. A polling fallback covers dropped notifications. Each search uses its own UUID. Expired searches and abandoned calls stop matching after 20 and 25 seconds respectively.
- Media runs over WebRTC with relay-only ICE. Each credential lasts 30 minutes and the client stops calls at 29 minutes. Revoking access prevents fresh grants but cannot instantly revoke issued credentials. There is no server-side media inspection or recording.
- Use moderator MFA. Guests can match after self-declaring 18+. Registered accounts still require operator approval. Blocks are scoped to identities and may be evaded by creating another guest session. Human staffing, age checks, data rights, support, final policies and review of retention settings are operator responsibilities. Premium billing is disabled.
- For an incident pause matching using SAFETY.md. If relay credentials are compromised, rotate them at the provider and in Vercel, then redeploy. Keep database access paused during rollback. Do not roll back to a build that points to a different database or lacks the safety gate. Avoid logging tokens, media, SDP, chat contents or personal identifiers.

The landmark artwork and globe logo are supplied Veyro brand assets.
