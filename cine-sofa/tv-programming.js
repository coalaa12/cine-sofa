const tvBrasilWebsite = require('./public/player-sources').officialTV('tv-brasil').website;
const basicEntities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
let cachedGuide;
let pendingGuide;

function parseTvBrasilGuide(html) {
  const block = html.match(/<div class="noAr">([\s\S]*?)<\/div>/)?.[1] || '';
  function program(entry) {
    const match = entry?.match(/<span\s+class="date-display-single">([\d:]+)<\/span>\s*<span\s+class="nmPrograma">([\s\S]*?)<\/span>/);
    if (!match) return null;
    const [, time, content] = match;
    const title = content.replace(/<[^>]*>/g, '').replace(/&(amp|quot|apos|lt|gt|nbsp|#39);/g,
      (_, key) => key === '#39' ? "'" : basicEntities[key]).replace(/\s+/g, ' ').trim().slice(0, 160);
    return title ? { time, title } : null;
  }
  return {
    now: program(block.match(/<p>([\s\S]*?)<\/p>/)?.[1]),
    next: program(block.match(/<p class="next">([\s\S]*?)<\/p>/)?.[1])
  };
}

async function tvBrasilGuide() {
  if (cachedGuide?.expiresAt > Date.now()) return cachedGuide.value;
  if (!pendingGuide) {
    pendingGuide = (async () => {
      let value = null;
      try {
        const response = await fetch(tvBrasilWebsite, { signal: AbortSignal.timeout(4500) });
        if (response.ok) {
          const parsed = parseTvBrasilGuide(await response.text());
          if (parsed.now?.title) value = parsed;
        }
      } catch {
        // O catálogo permanece disponível mesmo quando o guia da emissora falha.
      }
      cachedGuide = { value, expiresAt: Date.now() + (value ? 120_000 : 45_000) };
      return value;
    })().finally(() => { pendingGuide = null; });
  }
  return pendingGuide;
}

module.exports = tvBrasilGuide;
