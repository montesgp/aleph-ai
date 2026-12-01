# Instagram comment-triggered private replies
Branch: feature/instagram-private-replies | Delivery: verified offline integration units before any live account binding.
Runner: npm test, focused Meta adapter/flow checks; no real sends without a Meta app and safe webhook authority.

## Specs
S1. "empecemos a conectar APIS, MCP o lo que necesitemos para empezar a responder automatico lo mas rapido posible desde mi cuenta de Instagram."
S2. "reaccionamos ante comentario con una respuesta privada directa donde enviamos el recurso"
S3. "luego vemos si iniciamos una conversacion de saludo, rofesion/dedicacion y sugerir seguimiento para futuros recursos."
S4. "Luego responder al comentario con enviado! o enviado al privado, o ese tipo de respuestas."
S5. "De momento todo es publico asi no tenemos gastos de ci-gates y creditos para correr actions y demas. A futuro vemos si lo hacemos privado por ahora no. Y gitflow para ir rapido en el desarrollo sin burocracia ni bloqueos"

## Tasks
T1 [S1-S2] parent: add the official comment-triggered private-reply operation to the Meta connector with behavior-first tests; keep it unbound | done | commit: pending
T2 [S2-S4] parent: model private delivery before public acknowledgement, with duplicate and uncertain-send safeguards and focused tests; defer follow-up conversation | pending | commit: pending
T3 [S1-S5] parent: document truthful activation state, run regression and risk checks; do not bind the terminal R3-001 webhook or claim live sends | pending | commit: pending

## Log
L1 Original integration request verbatim:
no es que hayamos creado un gran disenio se ve todo muy pobre, pero olvidemos por momento la parte visual, inmersiva y atractiva del producto y empecemos a conectar APIS, MCP o lo que necesitemos para empezar a responder automatico lo mas rapido posible desde mi cuenta de Instagram. Si podes revisar x, aca hay un video como me gustaria que nos queden los componentes de conexion con providers o external services. Fijate como hace un onboarding de conexion y va tachando dando por done las conexiones a los diferentes servicios: https://x.com/dev_ya/status/2125424559474286937?a=a-XrV3Btj00YOsMVW5k&s=20 lo hacen usando motion
L2 Later user decision verbatim:
Perfecto entonces lo hariamos de esa manera, reaccionamos ante comentario con una respuesta privada directa donde enviamos el recurso y luego vemos si iniciamos una conversacion de saludo, rofesion/dedicacion y sugerir seguimiento para futuros recursos. Luego responder al comentario con enviado! o enviado al privado, o ese tipo de respuestas. Tenes la aprobacion para crear el repositorio en mi repo personal de montesgp. De momento todo es publico asi no tenemos gastos de ci-gates y creditos para correr actions y demas. A futuro vemos si lo hacemos privado por ahora no. Y gitflow para ir rapido en el desarrollo sin burocracia ni bloqueos
L3 Resumption prompt verbatim: reintentamos? Habiamos perdido conexion
L4 Context and safety evidence: Public https://github.com/montesgp/aleph-ai has main and the completed visual feature at 48e68d0. The user has a professional Instagram account but no Meta app. Official Instagram Login private replies use recipient.comment_id, permit one reply within seven days of a comment, and route non-followers to Requests; delivery to private commenters is not established. Follow-up messages require the person to reply first, so S3 is deliberately deferred. Do not announce "enviado" unless the private response was confirmed. src/meta.mjs has only comment/public and ordinary DM methods; src/flow.mjs is a local simulation with messageId not recipientId; src/webhook.mjs remains unbound because native R3-001 could reset the socket before HTTP 413 reaches a client. No Meta credential, public HTTPS callback, account permission or durable delivery state exists. The X post's caption says "Onboarding checklist ✅ Used @motiondotdev"; the video frames were not inspected. A visual checklist cannot claim connected services without actual proof. No push of this new feature is implied by the earlier publication authorization.
L5 T1 RED 0/2 because `sendPrivateReply` was absent; GREEN 3/3 including the existing public-comment and ordinary-DM regression. The connector now uses `POST /{accountId}/messages` with `recipient.comment_id`, accepts up to 1,000 UTF-8 bytes, validates the private acknowledgement's recipient_id and message_id, and fails generically without treating missing IDs as delivery. No live token or account was used; all fetch calls were test doubles. README documents the new operation and retains the disconnected state. Full `npm test` passed 61/61. Commit and native risk assessment pending.
