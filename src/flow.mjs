// Connector port: supply sendCommentReply({commentId,text}) and
// sendDirectMessage({messageId,text}); this module never contacts Meta itself.
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function matches(text, keyword) {
  const words = keyword.trim().toLocaleLowerCase().split(/\s+/u).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${words.join('\\s+')}($|[^\\p{L}\\p{N}])`, 'iu');
  return pattern.test(text);
}

export function createFlow({ connector } = {}) {
  if (!connector || typeof connector.sendCommentReply !== 'function' || typeof connector.sendDirectMessage !== 'function') {
    throw new TypeError('connector must implement sendCommentReply and sendDirectMessage');
  }
  let config;
  const sent = [];
  const processed = new Set();
  const inFlight = new Set();

  return {
    configure({ videoId, keyword, resource } = {}) {
      for (const [name, value] of Object.entries({ videoId, keyword, resource })) {
        if (!nonempty(value)) throw new TypeError(`${name} must be a nonempty string`);
      }
      config = { videoId: videoId.trim(), keyword: keyword.trim(), resource: resource.trim() };
    },
    async receive({ id, kind, videoId, text } = {}) {
      if (!config) throw new Error('configure flow before receiving events');
      if (!nonempty(id)) throw new TypeError('id must be a nonempty string');
      if (kind !== 'comment' && kind !== 'dm') throw new TypeError('kind must be comment or dm');
      if (kind === 'comment' && !nonempty(videoId)) throw new TypeError('videoId must be a nonempty string');
      if (!nonempty(text)) throw new TypeError('text must be a nonempty string');
      const key = `${kind}:${id}`;
      if (processed.has(key) || inFlight.has(key)) return { status: 'duplicate' };
      if ((kind === 'comment' && videoId !== config.videoId) || !matches(text, config.keyword)) return { status: 'ignored' };
      inFlight.add(key);
      try {
        if (kind === 'comment') {
          await connector.sendCommentReply({ commentId: id, text: `¡Gracias! Pídeme el recurso "${config.keyword}" por mensaje directo y te lo envío. Si quieres, también puedes consultarme sobre esta profesión.` });
        } else {
          await connector.sendDirectMessage({ messageId: id, text: `Aquí tienes el recurso: ${config.resource}\n¿A qué te dedicas?` });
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
