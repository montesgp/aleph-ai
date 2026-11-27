# Instagram resource flow — local simulation

Configure a video, keyword and resource, then simulate comment and direct-message events in a local console. **This version does not connect to Instagram or send real messages.**

## Quick path

1. Install Node.js 22 or newer. No packages, database or API keys are needed for the simulation.
2. On Windows, double-click `C:\shortcuts\run-aleph-ai-local.bat` (it calls the project-owned `tools/start-local.bat`), or run `npm start` and open `http://127.0.0.1:3000` on the same machine. The launcher checks Node 22+, waits for the local console, then opens the browser. Opening it again reuses the existing local process; close its app console to stop it.
3. Save a campaign with a video ID, keyword such as `security`, and resource URL. Simulate a matching comment on that video, then a matching DM using the campaign video ID. Read the simulated outbound messages on the right.
4. Run `npm test` to verify matching, ignored input, duplicates, failed-send retry, concurrency, invalid forms, HTML escaping and local request guards.

## Current behavior

| Incoming event | Result |
| --- | --- |
| Matching comment on configured video | Simulated reply inviting the person to request the resource by DM. No unsolicited DM. |
| Matching DM | Simulated resource delivery and occupation question. |
| Nonmatching text or comment on another video | Ignored. |
| Duplicate event ID of the same kind | Not sent twice within this process. |
| Rejected form | HTTP 400 or 403; campaign and outbound timeline remain unchanged. |

Only one campaign is held in memory. Configuration, history and deduplication disappear on restart. The UI listens on loopback and rejects foreign Host/Origin requests; **it has no user authentication and must not be publicly exposed or deployed to Railway as-is**. Resource links and simulated messages appear in the local UI. Do not enter secrets or personal contact data. Comment text deliberately does not claim that Instagram blocked links, because that claim has not been established.

## Path to live operation

The flow uses an injected outbound connector (`src/flow.mjs`); the local console injects a memory-only connector (`src/server.mjs`). Before enabling real traffic:

1. Verify current Meta Instagram API capabilities, app permissions/review requirements, webhook subscription, permitted reply windows, rate limits and moderation actions for the creator account. Existing Social Studio adapters publish media or scrape posts; they are **not** evidence of comment/DM access. Apify scraping must not be treated as a messaging API.
2. Add a real Meta authorization screen and securely stored credentials, validated webhook signature, account/media selection, authenticated operator UI and explicit campaign activation. Never put access tokens in browser HTML or logs.
3. Add PostgreSQL-backed campaign settings, inbox/outbox and unique event keys; process inbound webhooks asynchronously with bounded retries and idempotent delivery reconciliation. At approximately 2,000 events per week, start with Postgres rather than adding Redis by default. Failed or ambiguous provider sends must be reconciled before retry, not blindly replayed.
4. Test against a permitted Meta development account before turning on live replies; keep a kill switch, rate limits and an audit trail. Add comment deletion/profile restriction as separate authorized moderation rules. Claude/LLM classification is optional for ambiguous inputs later; the current exact-keyword rule needs no model or API spend.

No Railway services, Meta app, database, credentials or production connectors were created by this slice. Deploy only after steps 1–4 and their integration checks are implemented.
