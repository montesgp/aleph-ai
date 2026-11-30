# Instagram resource flow — local simulation

Configure a video, keyword and resource, then simulate comment and direct-message events in a local console. **This version does not connect to Instagram or send real messages.**

## Quick path

1. Install Node.js 22 or newer and run `npm install` once in this project for the local Three.js renderer. No database or API keys are needed for the simulation. If WebGL is unavailable, the page retains its accessible SVG world.
2. On Windows, double-click `C:\shortcuts\run-aleph-ai-local.bat` (it calls the project-owned `tools/start-local.bat`), or run `npm start` and open `http://127.0.0.1:3000` on the same machine. The launcher checks Node 22+, waits for the local console, then opens the browser. Opening it again reuses a running instance only when it serves this portal-room build. If an older Aleph console, SVG world or earlier Three.js room occupies port 3000, the launcher reports it instead of showing stale content or stopping that process; close the old app console yourself and launch again. Closing the app console stops its local simulation, including any campaign stored only in its memory.
3. Save a campaign with a video ID, primary keyword and resource URL. For approved spelling variants, put one phrase per line in **Variantes aprobadas** (optional; up to 50 nonblank lines of at most 128 characters each, with 2,000 characters total). Optionally add the reel URL and your own comment reply, which is sent exactly as written. The grey examples in the form (reel `DfSJigTRHHA`, keyword `NET`, resource `https://protocol-explorer-alpha.vercel.app/` and the NET comment reply) are placeholders only: nothing is saved or active until you enter the values and press **Guardar campaña**.
   - A public reel shortcode such as `DfSJigTRHHA` is **not** the numeric Meta media ID that real comment webhooks carry; it only works in this simulation. For local testing, use the shortcode as the video ID, so a simulated comment with video ID `DfSJigTRHHA` matches.
4. Simulate a matching comment on that video, then a DM. In a DM the video ID may be blank; a nonempty different ID is rejected. Optionally add the reel shared in the DM and the account name for the greeting. Read the simulated outbound messages under **Salidas simuladas**; nothing is sent to Instagram.
5. Run `npm test` to verify matching, video context, clarification, ignored input, duplicates, failed-send retry, concurrency, invalid forms, HTML escaping, local request guards, the world map links, the unavailable Aleph morning entry and the empty prospect area.

## Console layout

The console (`src/console-view.mjs`, server-rendered HTML with local system fonts and no external network assets) opens on a Three.js scene instead of a dashboard. The server serves only exact local module paths, and the inline SVG remains as the no-WebGL/no-JavaScript fallback:

- **The world.** A real 3D scene of a floating core, ringed islands, lights and terrain, with HTML links for keyboard navigation. The central Aleph passes through a black-hole portal into **La sala de Aleph** (`#voz`), a separate full-height view with a return link at the upper left. Browser Back also returns between the two worlds; reduced motion skips the transition, and no-JavaScript links still reach the room. Other territories still use their original in-page links; separate destinations lead to **Tu jornada**, **Puerto de campañas**, **Forja de pruebas**, **Salidas simuladas**, **Posibles alumnos y clientes** and **Estado de integraciones**. On narrow screens the links become a two-column grid under the core. A **Volver al mapa** link stays in the corner.
- **The room.** Clicking the central link opens a second spatial scene after the inward portal transition. You can type a consultation as a local, unsent draft; **Enviar consulta** remains disabled, and reloading loses the draft. Voice controls are also disabled: this version does not request device access, record, listen, speak or answer. The ambient motion does not indicate an active microphone. A future dedicated-PC integration needs separate permissions and agent/audio services.
- **The journey.** Below the room, the destinations follow one dotted trail. Only the campaign form, the simulation form and the simulated outbox work. Approved keyword variants become editable/removable chips when JavaScript runs: press Enter to add, Backspace on an empty input to edit the last one, or × to remove it. Commas remain part of a phrase. Without JavaScript the same form uses a newline-separated textarea.
- **Motion.** The Three.js scene has gentle depth and pointer parallax; gates react to hover or focus. With reduced motion the scene renders a static frame and the CSS animations stop. Without WebGL, the inline SVG and ordinary links remain usable.

**Aleph, tu entrada de cada mañana** is where the daily briefing will live: what was resolved yesterday, what is due today, upcoming events, calendar, pending ideas and projects. **None of this works yet.** The question field and **Preguntar a Aleph** button are disabled because no agent is connected, and each source says **Sin conectar** instead of showing tasks, events, counts or agent replies. No tasks, calendars or notes are read, and no reminders are sent.

The prospect area is deliberately empty. No real conversations or social accounts are connected, the source of each contact will only be shown once real message ingestion exists, and Aleph does not classify profiles as training students or consulting/software-factory clients yet. It shows no counts, sample leads or actions.

## Current behavior

| Incoming event | Result |
| --- | --- |
| Matching comment on configured video | The configured comment reply, verbatim; without one, a default reply inviting the person to request the resource by DM. No unsolicited DM. |
| DM with the primary keyword or an approved variant anywhere in the text (for example "Hola genio me pasas el recurso de NET") | Simulated resource delivery and occupation question, greeting the account name when given. |
| DM with text and a shared reel matching the campaign reel URL | Same delivery; tracking query parameters such as `utm_source` do not affect the match. |
| DM asking generically for "el recurso" or "la APP" without keyword or matching reel, or a NET request attached to a different reel | A clarification asking which resource they want, with a status notice. No link and no occupation question. |
| DM sharing only a video with no text | Not supported yet: rejected as an invalid form. |
| Nonmatching text or comment on another video | Ignored. |
| Duplicate event ID of the same kind | Not sent twice within this process. |
| Rejected form | HTTP 400 or 403; campaign and outbound timeline remain unchanged. |

Only one campaign is held in memory. Configuration, sent-resource history and deduplication disappear on restart; the local outbox shows clarifications too, but this is not a durable full conversation audit or a profession classifier. The UI listens on loopback and rejects foreign Host/Origin requests; **it has no user authentication and must not be publicly exposed or deployed to Railway as-is**. Resource links and simulated messages appear in the local UI. Do not enter secrets or personal contact data. The default comment text deliberately does not claim that Instagram blocked links, because that claim has not been established; a custom reply is sent as you wrote it.

Matching is rule-based, not a language model: it recognizes the primary keyword and each approved variant as a whole word or phrase (case-insensitive), and a fixed list of generic words (`recurso`, `recursos`, `app`, `apps`, `aplicación`) for DM clarification. To catch `robotic-lab`, `robotics-lab` or `robotcs-labs` for `robotics-labs`, enter those exact variants in the campaign; unapproved misspellings and synonyms are not guessed or sent a resource. Other phrasings ("me mandás el link") are ignored rather than answered, and the flow never infers buying intent.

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
