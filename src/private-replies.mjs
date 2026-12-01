// Offline orchestration only: no webhook, token, durable state or automatic retry is wired here.
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const mediaId = value => typeof value === 'string' && /^[0-9]{1,32}$/.test(value);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function keywordPattern(keyword) {
  const words = keyword.trim().toLocaleLowerCase().split(/\s+/u).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(^|[^\\p{L}\\p{N}])${words.join('\\s+')}($|[^\\p{L}\\p{N}])`, 'iu');
}

export function createPrivateReplyFlow({ connector, campaign } = {}) {
  if (typeof connector?.sendPrivateReply !== 'function' || typeof connector?.sendCommentReply !== 'function') throw new TypeError('Private reply connector is required');
  if (!mediaId(campaign?.mediaId) || !nonempty(campaign?.keyword) || !nonempty(campaign?.resource)) throw new TypeError('Invalid private reply campaign');
  let resource;
  try { resource = new URL(campaign.resource); } catch { throw new TypeError('Invalid private reply campaign'); }
  if (resource.protocol !== 'https:' || resource.username || resource.password) throw new TypeError('Invalid private reply campaign');
  const privateText = `Aquí tienes el recurso: ${campaign.resource}`;
  if (Buffer.byteLength(privateText, 'utf8') > 1000) throw new TypeError('Invalid private reply campaign');
  const approvedKeyword = keywordPattern(campaign.keyword);
  const states = new Map();
  const inFlight = new Set();

  return {
    async receiveComment({ commentId, mediaId: eventMediaId, text } = {}) {
      if (!identifier(commentId) || !mediaId(eventMediaId) || !nonempty(text)) throw new TypeError('Invalid Instagram comment');
      if (eventMediaId !== campaign.mediaId || !approvedKeyword.test(text)) return { status: 'ignored' };
      if (inFlight.has(commentId) || states.get(commentId) === 'sent') return { status: 'duplicate' };
      if (states.get(commentId) === 'manual_review') return { status: 'manual_review' };
      inFlight.add(commentId);
      // An uncertain provider outcome is never replayed, including a public confirmation.
      states.set(commentId, 'manual_review');
      try {
        const privateAck = await connector.sendPrivateReply({ commentId, text: privateText });
        if (!identifier(privateAck?.recipient_id) || !identifier(privateAck?.message_id)) return { status: 'manual_review' };
        const publicAck = await connector.sendCommentReply({ commentId, text: 'Te envié por privado.' });
        if (!identifier(publicAck?.id)) return { status: 'manual_review' };
        states.set(commentId, 'sent');
        return { status: 'sent' };
      } catch {
        return { status: 'manual_review' };
      } finally {
        inFlight.delete(commentId);
      }
    },
  };
}
