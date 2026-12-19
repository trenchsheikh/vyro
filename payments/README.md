# Tournament payments

This is a custodial integration. The service controls a separate Solana keypair and tracks liabilities per player in Postgres. It is not a trustless program. Keep the signer separate from the treasury. Do not use a personal wallet. The operator must reconcile on-chain balances and restrict access to the service keys.

## Deployed components

The Veyro project has the private receipt tables, settlement procedures and conditional worker cron installed. The three SQL files here are snapshots of those migrations, in order base.sql, settlement.sql, worker.sql. Do not run them again. The worker URL is pinned to the Veyro project. The cup-settlement Edge Function uses edge/index.js and edge/chain.mjs. It authenticates through getUser or a short-lived, single-use internal worker ticket. The client cannot invoke the database payment functions. The moderator queue also requires MFA and excludes participants.

Run npm ci, node payments/check.mjs and node payments/chain-check.mjs. The database suite uses a small in-memory schema and synthetic accounts. The signing suite uses ephemeral keys and a mock RPC. Neither submits transfers. Keep the Deno copy of chain.mjs aligned with the Node copy, with npm specifiers for Deno.

## Configuration and validation

- Default state is off. Configure only on a separate test deployment first. Use Supabase function secrets for CUP_CLUSTER=devnet, CUP_ESCROW_PUBLIC, CUP_TREASURY, CUP_RPC_URL and CUP_SIGNER. The signer is the base58 encoded full 64-byte dedicated keypair, loaded via a secure secret manager. Never put it in chat, client code, logs or Git. Project function secrets are shared with other functions in the same project. Isolate custody and obtain an independent review before using valuable funds.
- Fund the test custodian with Devnet SOL for fees and account rent. Provision its associated account for the Circle Devnet mint. Players need SOL for fees and either SOL or USDC in their associated account. The operator pays the outbound transaction fees and associated account rent. The refund returns the original token amount, excluding player network fees.
- Add only approved, expiring test accounts to vyro_private.cup_access with their UUID, cluster and expiry. Enable CUP_ACCEPT_ENTRIES=yes only for controlled testing. The page checks access per user. Each currency has its own lobby. The first finalised payment starts a ten-minute wait. Participants must stay on the page. The confirmed final seat locks the bracket. No player cancellation after lock. No champion triggers a refund for all players.
- Verify deposit and cancellation in Phantom, recovery after page closure, last-seat concurrency, missing funds, an underfilled lobby timeout, disconnections, locked matches, reviewed payouts and account reconciliation before production. Check every signature in the explorer. No automatic token buyback is executed.
- Stopping entry means removing CUP_ACCEPT_ENTRIES. Leave the RPC, network, treasury, custody and signer in place until obligations are settled. Do not change networks or rotate a signer while there are pending jobs. Keep network deployments isolated.
- Mainnet also checks CUP_RELEASE_REVIEWED=yes. Do not enable until the custody design, eligible markets, age and identity checks, fee disclosures, fairness, disputes, AML controls and emergency procedures have been reviewed. The access table is an allowlist, not an identity or location verification service.

## Operations

A signed transaction is persisted before broadcast. A retry only sends the exact same bytes. The internal worker runs every ten seconds while work exists. Failed or ambiguous transactions require manual reconciliation in the moderator queue. Check the signature using a trusted historical RPC before any corrective action. Never replace an ambiguous payment based on an RPC timeout. Payout approval is a separate action from approving a report. The winner is paid first to the original paying address. The treasury share waits for the winner’s finalised transaction. The service cannot guarantee an instant credit or a fixed USD value for SOL after quoting.
