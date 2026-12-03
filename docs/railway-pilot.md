# Aleph Railway pilot: provisioned, not deployed

The private `aleph-personal-pilot` project exists in the `sortea-clients` Hobby workspace. Its `staging` environment is empty: **no services, database, domain, credentials, webhook subscription or Instagram sends**. Do not deploy the current local simulation (`src/server.mjs`) or expose the unbound handler (`src/webhook.mjs`).

## Locate and verify

| Boundary | Value | Verification |
| --- | --- | --- |
| Railway workspace | `sortea-clients` (`e98f4d7e-3784-467e-ba85-7a09662287ca`) | Project list; MotoGarage and Sortea staging remain separate projects. |
| Aleph project | `aleph-personal-pilot` (`4c87393e-1d3d-429f-87c9-353af1635cdf`) | Created with `isPublic: false` and PR deploys disabled. The MCP readback does not expose project visibility. |
| Aleph environment | `staging` (`cada1fd0-97cd-4291-b239-5cc8b384fbe3`) | Railway `describe-environment`: zero services, volumes, buckets or shared variables; no staged changes. |
| Source | Local `feature/railway-isolated-pilot`, based on unpushed `feature/instagram-private-replies` | No branch push, repository-linked deployment, or production source connection has been authorized. |

These IDs identify **infrastructure**, not an Instagram account. Keep Meta account routing based on a verified numerical provider ID, never the mutable handle. This project shares workspace billing and potentially workspace administrators with the two Sortea projects; a separate project does not prove access isolation.

## Shared-workspace cost guard

The owner's Nov 9–Dec 9 snapshot showed US$8.52 usage, US$5 included use, US$15 available credit, an estimated US$0 invoice, and a US$25 Compute usage limit. These are historical figures, **not** budget headroom for a new service. Railway's [cost-control documentation](https://docs.railway.com/pricing/cost-control) says a *workspace* Compute hard limit takes **all workloads offline** at the limit, potentially including MotoGarage production. The screenshot does not establish whether US$25 is a hard stop or a soft alert; credit does not prove safety from a usage limit. Do not start billable Aleph services or adjust the existing limit until the owner chooses an isolated workspace or explicitly accepts a verified shared failure domain.

## Safe deployment boundary

Before provisioning an app or database, confirm who can access this workspace and its project secrets, the cap mode, and the desired budget. Build a repository-owned deployable process distinct from the loopback-only simulation, with an explicit off switch and health route that does not expose personal data. Durable PostgreSQL inbox/outbox, unique inbound keys, provider-send reconciliation, authenticated operator access, rate limits, and protected credential storage must precede live Meta events. The unresolved R3-001 oversized-body/HTTP 413 delivery proof blocks binding or publishing the Instagram webhook. No public callback, subscription, real token, or outbound sending is active.

To move later, keep deploy code and migrations in this repository, configuration in environment variables and protected credentials in the destination secret store. Recreate the app and database in the destination workspace from a reviewed source revision; verify connectivity, signed webhook and migration behavior before switching any callback. If real data exists then, plan a protected backup/restore and credential rotation separately; this empty project has no data to move. Never copy a live token or database URL into Git, chat, HTML, tests or deployment logs.
