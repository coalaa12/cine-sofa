const { direct } = require('./public/player-sources');

class RateLimitError extends Error {
  constructor(retryAt) {
    super('O FenixFlix limitou as consultas temporariamente. Aguarde e tente novamente.');
    this.retryAt = retryAt;
  }
}

function rateLimitError(response) {
  const retryAfter = response.headers.get('retry-after');
  const now = Date.now();
  const retryAt = /^\d+$/.test(retryAfter || '') ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter);
  return new RateLimitError(Number.isFinite(retryAt) && retryAt >= now ? retryAt : now + 60000);
}

function manifestUrl(value) {
  try {
    const url = new URL((value || '').trim().replace(/^stremio:\/\//i, 'https://'));
    if (url.origin === 'https://fenixflix.fenixhub.online' && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname.endsWith('/manifest.json')) return url;
  } catch (_) {}
  return null;
}

function streamId(type, id) {
  if (type === 'movie' && /^tt\d{7,10}$/.test(id)) return id;
  if (type === 'series' && /^tt\d{7,10}:(?:0|[1-9]\d{0,2}):[1-9]\d{0,3}$/.test(id)) return id;
  return '';
}

function sourceLabel(value, max) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

async function streams(manifest, type, id) {
  const url = new URL('stream/' + type + '/' + encodeURIComponent(id) + '.json', manifest);
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'CineSofa/1.0' },
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  if (response.status === 429) throw rateLimitError(response);
  if (!response.ok) throw new Error('FenixFlix indisponível');
  const data = await response.json();
  if (!Array.isArray(data?.streams)) throw new Error('Resposta inválida do FenixFlix');
  const sources = new Map();
  for (const entry of data.streams) {
    const video = direct(entry?.url);
    // FenixFlix marks even playable HTTPS URLs as notWebReady in Stremio.
    // Let the browser try direct playback, but skip streams that require header rewriting.
    if (!video?.startsWith('https://') || entry.behaviorHints?.proxyHeaders || sources.has(video)) continue;
    sources.set(video, {
      url: video,
      name: sourceLabel(entry.name, 120) || 'FenixFlix',
      detail: sourceLabel(entry.description || entry.title, 220),
      webHint:entry.behaviorHints?.notWebReady === true
    });
    if (sources.size >= 24) break;
  }
  if (!sources.size && data.streams.some(entry => entry?.externalUrl &&
      /muitas requisições/i.test(sourceLabel(entry.name, 120)))) {
    throw rateLimitError(response);
  }
  return [...sources.values()];
}

function createStreamLookup(manifest) {
  const pending = new Map();
  let retryAt = 0;
  return async (type, id) => {
    if (Date.now() < retryAt) throw new RateLimitError(retryAt);

    const key = type + '/' + id;
    const existing = pending.get(key);
    if (existing) return existing;

    const lookup = streams(manifest, type, id)
      .catch(error => {
        if (error instanceof RateLimitError) retryAt = Math.max(retryAt, error.retryAt);
        throw error;
      })
      .finally(() => pending.delete(key));
    pending.set(key, lookup);
    return lookup;
  };
}

module.exports = { manifestUrl, streamId, createStreamLookup, RateLimitError };
