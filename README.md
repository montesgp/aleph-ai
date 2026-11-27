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

## Integration readiness

The console now shows the integration state: **Meta disconnected, webhook inactive, AI provider not needed for exact keywords**. `src/meta.mjs` has independently tested challenge/HMAC checks and an outbound adapter, and `src/webhook.mjs` has an unbound signed HTTP handler; neither is connected to the console or a live account. **Do not expose the webhook or deploy this code publicly.** A native review escalated the handling of oversized chunked requests: its targeted validator could not establish that an HTTP 413 always reaches the client. The handler remains disabled pending maintainer disposition and a robust verified fix.

For a real creator account, the initial route is [Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login), subject to current permissions for [comments](https://developers.facebook.com/documentation/instagram-platform/comment-moderation) and [messages](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api). Meta's [webhook setup](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) needs an HTTPS callback and app-specific verification. We still need the actual Meta app/account authorization, permission approval, secure credential storage, authenticated admin UI, durable PostgreSQL inbox/outbox with reconciliation, rate/window guards, and a test account before enabling a single live send. Supply credentials through a protected integration screen or environment/secrets manager once built, **not in chat or source files**. No Railway service or database was provisioned.

## Model and token budget

The current keyword flow uses **zero LLM tokens**. Provider selection should remain behind a classifier interface if ambiguous or semantic matching becomes necessary; a local Ollama server is an option, not a mandatory dependency. A time-limited free model offer from any client (including OpenCode) is not a reliable production SLA. Hosting a local model on Railway may cost more CPU/RAM than a small API call, and models should never receive secrets or full unnecessary DM history.

For perspective only: at 2,000 messages/week, 200 input + 100 output tokens per message would be ~600,000 tokens/week; 500 + 150 would be ~1.3 million/week. Actual use depends on prompt size, context, provider pricing and how many messages require classification. Start with exact rules; measure ambiguous-message volume before choosing Claude, another API, or Ollama. Always keep deterministic delivery and moderation guards outside any model.
