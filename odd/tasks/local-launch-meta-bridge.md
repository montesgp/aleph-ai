# Local launcher and Meta integration bridge
Branch: feature/local-launch-meta-bridge | Delivery: feature-branch-chain (prior user choice; no publishing authorization).
Runner: npm test, local HTTP smoke and Windows batch syntax/launch checks; live Meta proof needs account app credentials and reachable HTTPS callback.

## Specs
S1. "Y que tal si armamos un shortcut o bat para arrancar esta app y que pueda empezar a visualizar en que estado estamos. C:\shortcuts revisa como tengo otros con este mismo sentido. Es decir que levante la app en local para ir probando y configurando." Check project-owned launcher and exact authorized C:\shortcuts\run-aleph-ai-local.bat, startup diagnostics and local URL.
S2. "Y empecemos a configurar o a integrar los servicios asi empieza a funcionar de manera real." Check first Meta connector boundary, readiness state and signed webhook/real outbound integration without inventing credentials or claiming live delivery.
S3. "No nos lmitemos a claude, codex o algun agente especifico, podriamos usar algun modelo local en el server donde corra esto como Ollama por ejemplo o inclusive algun modelo gratuito de OpenCode. Se supone no deberia tener tanto insumo de tokens para responder unos pocos mensajes o si?" Check provider-neutral design decision and explain cost bounds; deterministic matching uses no model in this slice.

## Tasks
T1 [S1] inline: build in-repository Windows launcher, shortcut and verify local startup | done | commits: c49f456 + launcher correction slice; first/second launch exit 0, one Node process, HTTP 200
T2 [S2] delegated/inline: implement signed Meta webhook verification and outbound API connector with tests, fail-closed configuration | in_progress | commit: —
T3 [S2-S3] inline: integration readiness display, setup documentation, functional checks and provider-cost guidance | pending | commit: —

## Log
L1 (2026-11-27) Original request verbatim:
Y que tal si armamos un shortcut o bat para arrancar esta app y que pueda empezar a visualizar en que estado estamos. C:\shortcuts revisa como tengo otros con este mismo sentido. Es decir que levante la app en local para ir probando y configurando. Y empecemos a configurar o a integrar los servicios asi empieza a funcionar de manera real. No nos lmitemos a claude, codex o algun agente especifico, podriamos usar algun modelo local en el server donde corra esto como Ollama por ejemplo o inclusive algun modelo gratuito de OpenCode. Se supone no deberia tener tanto insumo de tokens para responder unos pocos mensajes o si?
L2 User explicitly authorized writing only C:\shortcuts\run-aleph-ai-local.bat outside the repository. Existing C:\shortcuts\run-agro-operations-local.bat points to a project-owned launcher; current app is a loopback-only simulation with no credentials.
L3 Research: Meta Instagram Login supports creator accounts without a linked Facebook Page, separate comment and message permissions; Meta webhook requires HTTPS callback verification and signed events. Docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login ; https://developers.facebook.com/documentation/instagram-platform/webhooks/setup ; https://developers.facebook.com/documentation/instagram-platform/comment-moderation . No current app/token/HTTPS callback was observed. Ollama API: https://docs.ollama.com/api/chat . Assume no LLM for exact keywords; provider-neutral later.
L4 T1 launch command from Git Bash initially failed due backslash shell quoting (exit 1); corrected invocation `cmd.exe //c 'C:\shortcuts\run-aleph-ai-local.bat'` exited 0 and returned HTTP 200. App and launcher child processes stopped; no persistent server was left running. This process check is not a Meta integration test.
L5 Independent verification S1 pass, flagged missing Node-major check and duplicate launch. Added Node 22+ check and reuse of a running local console; launched shortcut twice (exit 0 each), HTTP 200, exactly one `src/start.mjs` process; stopped only owned app and console. No meaningful automatic RED for Windows GUI; operational check used.
