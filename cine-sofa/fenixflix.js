const { direct } = require('./public/player-sources');

function manifestUrl(value) {
  try {
    const url = new URL((value || '').trim().replace(/^stremio:\/\//i, 'https://'));
    if (url.origin === 'https://fenixflix.fenixhub.online' && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname.endsWith('/manifest.json')) return url;
  } catch (_) {}
  return null;
}

function streamId(type, id) {
  if (type === 'movie' && /^tt\d{7,9}$/.test(id)) return id;
  if (type === 'series' && /^tt\d{7,9}:(?:0|[1-9]\d{0,2}):[1-9]\d{0,3}$/.test(id)) return id;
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
      detail: sourceLabel(entry.description || entry.title, 220)
    });
    if (sources.size >= 24) break;
  }
  return [...sources.values()];
}

module.exports = { manifestUrl, streamId, streams };
