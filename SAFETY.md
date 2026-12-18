# Veyro live operations

Apply all migrations in order to the dedicated Veyro database while traffic is disabled. Keep `vyro_private` off the Data API's exposed schema list. Use a trusted database operator with a named, audited login for these procedures. Replace each placeholder below. Never run this against another project.

## Before admitting anyone

- Assign trained moderators, an incident lead and a monitored support channel. Test the report, block, removal, appeal and escalation paths. Staff the whole test window.
- Require email confirmation and authenticator app MFA on Supabase. Confirm redirects, outbound email, rate limits and CAPTCHA. Restrict project dashboard access to designated operators.
- Verify that scheduled cleanup works. Enable Supabase Cron before the safety migration to register the job. Otherwise schedule this as the database owner after enabling Cron, or run the inner statement every minute via an external scheduler.

```sql
select cron.schedule('veyro-safety-cleanup','* * * * *','select vyro_private.safety_cleanup()');
select jobid, active, schedule from cron.job where jobname='veyro-safety-cleanup';
select status, end_time, return_message from cron.job_run_details
 where jobid in (select jobid from cron.job where jobname='veyro-safety-cleanup')
 order by start_time desc limit 5;
```

Set alerts for missing runs and failures. Cleanup removes expired queue entries and signalling data, messages older than 15 minutes, search identifiers after one day and expired rate counters. It deletes closed reports and appeals 90 days after review, ended matches after 48 hours unless a report still references them, and safety audit entries after 180 days. Unreviewed cases require follow-up. These are application defaults pending operator approval. Deleting an account can cascade to linked cases. Handle preservation requirements before deletion, and separately review account, backup and provider retention.

## Grant moderator access

**Never promote anyone before independently confirming their identity, account ownership and MFA enrollment.** The moderator first enrolls an authenticator app from their profile, verifies a code and signs back in. Confirm the factor and verified address with the intended moderator through a separate trusted channel. Never request a seed, password or current code.

Run this narrowly scoped grant. It requires a verified TOTP factor and confirmed email. Expect exactly one returned UUID for a new grant. Investigate any other result.

```sql
insert into vyro_private.admins(user_id)
select u.id from auth.users u
where u.id = '<moderator-uuid>'::uuid
  and u.email_confirmed_at is not null
  and exists (
    select 1 from auth.mfa_factors f
    where f.user_id = u.id and f.factor_type = 'totp' and f.status = 'verified'
  )
  and not exists (
    select 1 from vyro_private.profiles p where p.user_id = u.id and p.suspended
  )
on conflict do nothing returning user_id;
```

Moderation RPCs require an AAL2 access token. Revoke access before factor replacement or account recovery, or immediately on suspected compromise. Revoke the user's sessions in Supabase Auth too. An email change or loss of email confirmation automatically removes the role and any beta approval.

```sql
delete from vyro_private.admins where user_id='<moderator-uuid>'::uuid;
```

## Admit a registered adult tester

Verify identity, account ownership and age 18+ outside Veyro using an approved process. The operator checks a valid adult result, the tester's consent, and the exact Supabase user UUID and confirmed email. A checked box, claimed birthday or verified email alone is insufficient. Do not upload identification, birth dates or verification material into these tables. Use an opaque 6–80 character case reference with only letters, digits, underscores or hyphens.

```sql
select vyro_private.set_beta_access('<tester-uuid>'::uuid, true, 'review_12345');
```

Only after approving individual testers, verifying support coverage, confirming relay credentials, and arranging a supervised two-device test, start the controlled session.

```sql
select vyro_private.set_matching(true, 'beta_window_01');
```

The switch admits only operator-approved accounts. It does not enable open registration for live matching. The review process is manual. Public access still needs validated age assurance, moderation and abuse prevention.

## Escalation and emergency stop

For a suspected underage user or urgent safety issue, remove access promptly and notify the incident lead. Triage open reports, apply suspensions and review appeals through the moderator panel. Escalate material involving minors through the approved safeguarding procedure. Do not duplicate or forward media.

```sql
select vyro_private.set_beta_access('<tester-uuid>'::uuid, false, 'case_12345');
```

On a widespread incident or when staffing ends, pause all matching immediately.

```sql
select vyro_private.set_matching(false, 'incident_12345');
select enabled from vyro_private.live_control;
select count(*) from vyro_private.matches where ended_at is null;
select count(*) from vyro_private.queue;
```

Expect false and two zeroes. The pause ends database matches, removes queued entries and stops new relay authorizations. Reports, blocks, exits, appeals and moderator review remain accessible. It cannot directly tear down WebRTC connections on modified clients or revoke already-issued credentials. Check relay activity and contact the provider for incident containment if needed. Confirm active clients stop media. Review `vyro_private.safety_audit` and provider logs before reopening. The audit holds operator references and decision metadata. Database owners can modify it, so retain an independent restricted incident log.

## Email invitations

Each new email and password account requires a prior invitation in the database. Use a parameterised operator query with the intended email address. This only permits account creation. It does not approve age or enable matching. No invitation email is sent by this function.

```sql
select vyro_private.invite_tester('<confirmed-tester-email>', true);
```

Create the invited user's account through Supabase Auth with verified account ownership. The database consumes the single-use invitation on successful insertion. A failed or expired invitation requires a fresh operator check. To withdraw an unused invitation run the same function with false. The digest is retained for at most 48 hours of eligibility and expired rows are pruned on the next invitation decision. The address is also stored by Auth when an account is created. Continue to enforce CAPTCHA and rate limits. Do not share account passwords or give testers database access.

## Optional sign-in

Configure Google and X OAuth 2.0 in Supabase Auth. Register the exact project callback https://dochiswjetfphusmcork.supabase.co/auth/v1/callback with both providers. Set https://vyro-lyart.vercel.app/ as the Supabase Site URL and allow that exact redirect. Keep client secrets with Supabase. Enable anonymous sign-ins for server-backed guests after setting rate limits and bot protection. Check the provider buttons and test each callback on the real origin.

Without anonymous sign-ins, guest preview stores only a name in tab session storage. With anonymous sign-ins, Supabase creates a guest identity and persists its session on that browser until logout or expiry. Veyro submits the display name and adult declaration, never exact age. Guest and social registrations skip email invitations. Social accounts still need the registered tester approval above. With matching enabled, anonymous guests can enter the public queue using a name and adult declaration. The guest declaration never writes verified age or grants moderation. A guest may leave and create a new identity, so account blocks and bans cannot prevent every return. Do not describe participants as verified. Use the emergency pause if there is no coverage or abuse rises. On shared devices log out before handing over control. Review anonymous account retention and preserve outstanding reports before deleting accounts.
