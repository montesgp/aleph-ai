// Connector port: supply sendCommentReply({commentId,text}) and
// sendDirectMessage({messageId,text}); this module never contacts Meta itself.
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function matches(text, keyword) {
  const words = keyword.trim().toLocaleLowerCase().split(/\s+/u).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${words.join('\\s+')}($|[^\\p{L}\\p{N}])`, 'iu');
  return pattern.test(text);
}

// Public reel shortcode from an exact instagram.com reel URL; the query string
// (tracking parameters) never affects identity. Not a numeric Meta media ID.
function reelShortcode(value) {
  let url;
  try { url = new URL(value.trim()); } catch { return undefined; }
  if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.hostname) || url.port || url.username || url.password) return undefined;
  return /^\/reel\/([A-Za-z0-9_-]+)\/?$/u.exec(url.pathname)?.[1];
}

const genericRequest = text => ['recurso', 'recursos', 'app', 'apps', 'aplicación', 'aplicacion'].some(word => matches(text, word));
const clarification = '¿Qué recurso te interesa? Tengo varios; indícame la palabra clave o compárteme el video donde lo viste y te lo envío.';

export function createFlow({ connector } = {}) {
  if (!connector || typeof connector.sendCommentReply !== 'function' || typeof connector.sendDirectMessage !== 'function') {
    throw new TypeError('connector must implement sendCommentReply and sendDirectMessage');
  }
  let config;
  const sent = [];
  const processed = new Set();
  const inFlight = new Set();

  return {
    configure({ videoId, keyword, keywordVariants, resource, videoUrl, commentReply } = {}) {
      for (const [name, value] of Object.entries({ videoId, keyword, resource })) {
        if (!nonempty(value)) throw new TypeError(`${name} must be a nonempty string`);
      }
      const shortcode = typeof videoUrl === 'string' ? reelShortcode(videoUrl) : undefined;
      if (videoUrl !== undefined && !shortcode) throw new TypeError('videoUrl must be an https instagram.com /reel/<shortcode>/ URL');
      if (commentReply !== undefined && !nonempty(commentReply)) throw new TypeError('commentReply must be a nonempty string');
      if (keywordVariants !== undefined && (typeof keywordVariants !== 'string' || keywordVariants.length > 2000)) throw new TypeError('keywordVariants must be a string of up to 2000 characters');
      const variants = keywordVariants?.split(/\r?\n/u).map(value => value.trim()).filter(Boolean) ?? [];
      if (variants.length > 50 || variants.some(value => value.length > 128)) throw new TypeError('keywordVariants must contain up to 50 lines of at most 128 characters each');
      config = { videoId: videoId.trim(), keyword: keyword.trim(), keywordVariants: variants, resource: resource.trim(), shortcode, commentReply: commentReply?.trim() };
    },
    // Simulation only: messageId stands in for the conversation; a real adapter
    // must resolve the recipient from the webhook sender, never the message ID.
    async receive({ id, kind, videoId, text, sharedVideoUrl, accountName } = {}) {
      if (!config) throw new Error('configure flow before receiving events');
      if (!nonempty(id)) throw new TypeError('id must be a nonempty string');
      if (kind !== 'comment' && kind !== 'dm') throw new TypeError('kind must be comment or dm');
      if (kind === 'comment' && !nonempty(videoId)) throw new TypeError('videoId must be a nonempty string');
      if (!nonempty(text)) throw new TypeError('text must be a nonempty string');
      if (sharedVideoUrl !== undefined && (typeof sharedVideoUrl !== 'string' || !reelShortcode(sharedVideoUrl))) {
        throw new TypeError('sharedVideoUrl must be an https instagram.com /reel/<shortcode>/ URL');
      }
      if (accountName !== undefined && typeof accountName !== 'string') throw new TypeError('accountName must be a string');
      const key = `${kind}:${id}`;
      if (processed.has(key) || inFlight.has(key)) return { status: 'duplicate' };
      if (kind === 'comment' && videoId !== config.videoId) return { status: 'ignored' };
      const sharedCode = kind === 'dm' && sharedVideoUrl !== undefined ? reelShortcode(sharedVideoUrl) : undefined;
      const sharedMatch = config.shortcode !== undefined && sharedCode === config.shortcode;
      const conflict = sharedCode !== undefined && config.shortcode !== undefined && sharedCode !== config.shortcode;
      const approvedKeyword = [config.keyword, ...config.keywordVariants].some(value => matches(text, value));
      const deliver = !conflict && (approvedKeyword || sharedMatch);
      // A conflicting reel or generic request needs clarification, never an arbitrary link.
      const clarify = !deliver && kind === 'dm' && (genericRequest(text) || (conflict && approvedKeyword));
      if (!deliver && !clarify) return { status: 'ignored' };
      const greeting = nonempty(accountName) ? `¡Hola, ${accountName.trim()}! ` : '';
      inFlight.add(key);
      try {
        if (clarify) {
          await connector.sendDirectMessage({ messageId: id, text: `${greeting}${clarification}` });
          processed.add(key);
          return { status: 'clarification' };
        }
        if (kind === 'comment') {
          await connector.sendCommentReply({ commentId: id, text: config.commentReply ?? `¡Gracias! Pídeme el recurso "${config.keyword}" por mensaje directo y te lo envío. Si quieres, también puedes consultarme sobre esta profesión.` });
        } else {
          await connector.sendDirectMessage({ messageId: id, text: `${greeting}Aquí tienes el recurso: ${config.resource}\n¿A qué te dedicas?` });
        }
        processed.add(key);
        sent.push({ id, kind });
        return { status: 'sent' };
      } finally {
        inFlight.delete(key);
      }
    },
    history() { return sent.map(entry => ({ ...entry })); },
  };
}
