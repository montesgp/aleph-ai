# Aleph Railway pilot: service running, health route not yet deployed

The private `aleph-personal-pilot` project in `sortea-clients` has one staging service, but **it is not an operational health-only pilot**. Railway reported SUCCESS while its logs show it started the loopback-only local simulation (`npm start`), not the intended `npm run start:pilot`; it did not apply `railway.json`'s start command or `/health` check. There is no public domain, database, credential, webhook subscription or Instagram send. Do not expose the current simulation or bind `src/webhook.mjs`.

## Locate and verify

| Boundary | Value | Verification |
| --- | --- | --- |
| Railway workspace | `sortea-clients` (`e98f4d7e-3784-467e-ba85-7a09662287ca`) | Project list; MotoGarage and Sortea staging remain separate projects. |
| Aleph project | `aleph-personal-pilot` (`4c87393e-1d3d-429f-87c9-353af1635cdf`) | Created with `isPublic: false` and PR deploys disabled. The MCP readback does not expose project visibility. |
| Aleph environment | `staging` (`cada1fd0-97cd-4291-b239-5cc8b384fbe3`) | One `aleph-health-pilot` service (`c3a30aa5-ee7b-46f5-a7e7-9ab5f1cbe1a6`); zero volumes, buckets or shared variables. `list-domains` reports no public or custom domain. |
| Source | `feature/railway-isolated-pilot`, based on the offline `feature/instagram-private-replies` commits | Only this feature branch is authorized for public GitHub publication and a health-only Railway staging deployment; no production source or Meta activation is authorized. |

These IDs identify **infrastructure**, not an Instagram account. Keep Meta account routing based on a verified numerical provider ID, never the mutable handle. This project shares workspace billing and potentially workspace administrators with the two Sortea projects; a separate project does not prove access isolation.

## Shared-workspace cost guard

The owner's Nov 9–Dec 9 snapshot showed US$8.52 usage, US$5 included use, US$15 available credit, an estimated US$0 invoice, and a US$25 Compute usage limit. These are historical figures, **not** budget headroom for a new service. Railway's [cost-control documentation](https://docs.railway.com/pricing/cost-control) says a *workspace* Compute hard limit takes **all workloads offline** at the limit, potentially including MotoGarage production. The screenshot does not establish whether US$25 is a hard stop or a soft alert; credit does not prove safety from a usage limit. The owner accepted this shared risk for testing and will monitor usage. Do not change the existing limit or touch MotoGarage.

## Safe deployment boundary

The repository's `npm run start:pilot` starts `src/pilot-start.mjs` only when `PORT` is a valid TCP port. It listens on the container interface and returns `200 OK` for `GET /health` and `404 Not Found` for **every other request**, including the local console and `/webhooks/instagram`. To test locally, set `PORT` to an unused port before running it; this command does not connect to Meta or Postgres. The root `railway.json` requests start command `npm run start:pilot` and health path `/health`, but the first Railway deployment **ignored those settings**. Do not infer readiness from its SUCCESS status: logs show `node src/start.mjs` and no health proof. Before claiming the pilot works, explicitly configure this service's start command and health path, redeploy, and verify its runtime logs and Railway health result. The Railway `update-service` tool is marked destructive; obtain fresh, action-specific owner approval before calling it. Keep the service without a public domain until the ingress gates pass. The owner authorized publishing only `feature/railway-isolated-pilot`; this does not activate Meta.

Before adding a database, public endpoint or Meta traffic, confirm who can access this workspace and its project secrets, the cap mode, and the desired budget. The repository-owned pilot process is distinct from the loopback-only simulation, with no sender and a health route that does not expose personal data. The owner accepted sharing the workspace's Compute-cap risk for tests and will monitor usage, but did not authorize changing the US$25 limit or modifying MotoGarage. Durable PostgreSQL inbox/outbox, unique inbound keys, provider-send reconciliation, authenticated operator access, rate limits, and protected credential storage must precede live Meta events. The unresolved R3-001 oversized-body/HTTP 413 delivery proof blocks binding or publishing the Instagram webhook. No public callback, subscription, real token, or outbound sending is active.

To move later, keep deploy code and migrations in this repository, configuration in environment variables and protected credentials in the destination secret store. Recreate the app and database in the destination workspace from a reviewed source revision; verify connectivity, signed webhook and migration behavior before switching any callback. If real data exists then, plan a protected backup/restore and credential rotation separately; this service has no volume or persistent data to move. Never copy a live token or database URL into Git, chat, HTML, tests or deployment logs.
