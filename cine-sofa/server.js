const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');
const { createBackup } = require('./backup');
const { logger,report,quality }=require('./observability');
const {createPush}=require('./push-service');
const playerSources=require('./public/player-sources');
const {roomTVId}=require('./public/stremio-catalog');
const tvBrasilGuide = require('./tv-programming');
const puzzles = require('./public/puzzle-catalog');
const integrations = require('./integrations');
const integrationRoutes = require('./integration-routes');
const fenixflix=require('./fenixflix');
const laVoice=require('./la-voice');
const voiceChat=require('./la-voice-chat');
const voiceAI=require('./la-voice-ai');
const voiceFish=require('./la-voice-fish');
const {enrichMovieCovers}=require('./catalog-covers');
const JELLYFIN_BASE=playerSources.base(process.env.JELLYFIN_BASE_URL||'');
const { Server } = require('socket.io');
const { createLiveKitShare } = require('./livekit-share');
let Pool; try { ({ Pool } = require('pg')); } catch (e) { Pool = null; }
const AVATARS = ['🎬', '🍿', '🎥', '📽️', '🦊', '🐼', '🐙', '🦄', '🐸', '🐯', '🦉', '🐧', '🚀', '🎮', '🎧', '⭐', '🔥', '🌙', '🌈', '🍕', '🧛', '🤖', '👻', '🐳'];
const SCHEMA = [ // so cria o que nao existe; nunca apaga nada
  `CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, username TEXT NOT NULL, username_lc TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '0', bio TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '',
    msg_count INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, data JSONB NOT NULL, start_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS room_snap (code TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS photo TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS invisible BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS share_profile BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_cover TEXT NOT NULL DEFAULT 'cinema'`,
  `CREATE TABLE IF NOT EXISTS friendships (a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, requester INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (a, b), CHECK (a < b))`,
  `CREATE TABLE IF NOT EXISTS blocks (blocker INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, blocked INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (blocker, blocked))`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS photo_key TEXT NOT NULL DEFAULT ''`,
  `CREATE TABLE IF NOT EXISTS stickers (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), key TEXT NOT NULL UNIQUE, mime TEXT NOT NULL, size INTEGER NOT NULL, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS stickers_user ON stickers (user_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_vapid (singleton BOOLEAN PRIMARY KEY CHECK(singleton), public_key TEXT NOT NULL, private_key TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS push_subscriptions_user ON push_subscriptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS favorites (user_id INTEGER NOT NULL REFERENCES users(id), room TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, room))`,
  `CREATE TABLE IF NOT EXISTS movies (id INTEGER PRIMARY KEY, title TEXT NOT NULL, year TEXT NOT NULL DEFAULT '', poster TEXT)`,
  `CREATE TABLE IF NOT EXISTS ratings (user_id INTEGER NOT NULL REFERENCES users(id), movie_id INTEGER NOT NULL REFERENCES movies(id), stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (user_id, movie_id))`,
  `CREATE INDEX IF NOT EXISTS ratings_movie ON ratings (movie_id)`,
  `CREATE TABLE IF NOT EXISTS clubs (id TEXT PRIMARY KEY CHECK (id ~ '^[0-9a-f]{16}$'), owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', room_info JSONB, is_public BOOLEAN NOT NULL DEFAULT false, cover TEXT NOT NULL DEFAULT 'cinema', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `ALTER TABLE clubs ADD COLUMN IF NOT EXISTS room_info JSONB`,
  `ALTER TABLE clubs ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE clubs ADD COLUMN IF NOT EXISTS cover TEXT NOT NULL DEFAULT 'cinema'`,
  `CREATE TABLE IF NOT EXISTS club_members (club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL CHECK (status IN ('invited','accepted')), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(club_id,user_id))`,
  `CREATE INDEX IF NOT EXISTS club_members_user ON club_members(user_id)`,
  `CREATE TABLE IF NOT EXISTS club_sessions (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', starts_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS club_sessions_start ON club_sessions(club_id,starts_at)`,
  `CREATE TABLE IF NOT EXISTS club_session_rsvps (session_id TEXT NOT NULL REFERENCES club_sessions(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(session_id,user_id))`,
  `CREATE TABLE IF NOT EXISTS user_resume (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, imdb TEXT NOT NULL, title TEXT NOT NULL, seconds INTEGER NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(user_id,imdb))`,
  `CREATE TABLE IF NOT EXISTS user_integrations (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, settings JSONB NOT NULL, PRIMARY KEY(user_id,name))`,
  `CREATE TABLE IF NOT EXISTS film_diary (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, day DATE NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('watched','release')), note TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS film_diary_user ON film_diary(user_id,day DESC)`,
  `CREATE TABLE IF NOT EXISTS club_posts (id TEXT PRIMARY KEY, club_id TEXT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS club_posts_club ON club_posts(club_id,created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS history (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), room TEXT NOT NULL, joined_at TIMESTAMPTZ NOT NULL DEFAULT now(), left_at TIMESTAMPTZ)`,
  `CREATE INDEX IF NOT EXISTS history_user_recent ON history(user_id,joined_at DESC)`,
  `CREATE INDEX IF NOT EXISTS friendships_reverse ON friendships(b,a)`,
  `CREATE INDEX IF NOT EXISTS room_snap_updated ON room_snap(updated_at)`,
  `CREATE INDEX IF NOT EXISTS push_subscriptions_session ON push_subscriptions(session_hash)`,
];
async function initDb(pool) { for (const sql of SCHEMA) await pool.query(sql); }

const ql = r => r.queue.map(x => ({ qid: x.qid, kind: x.src.kind, type: x.src.type, id: x.src.id, url: x.src.url, hash: x.src.hash, title: x.title, by: x.by, byId: x.byId, voters: x.voters }));
function srcTitle(src) { // nome curto para fila e lista de salas
  if (!src) return '';
  if (src.kind === 'url') return titleFromUrl(src.url);
  if (src.kind === 'veyra' || src.kind === 'veyra-title') return 'Veyra';
  if (src.kind === 'twitch') return 'Twitch: ' + (src.type === 'channel' ? 'canal ' : src.type === 'video' ? 'VOD ' : 'clipe ') + src.id;
  if (src.kind === 'kick') return 'Kick: ' + src.id;
  if (src.kind === 'vimeo') return 'Vimeo: '+src.id;
  if (src.kind === 'jellyfin') return 'Vídeo do Jellyfin';
  if (src.kind === 'official-tv') return playerSources.officialTV(src.id)?.name || 'TV ao vivo';
  return '';
}
function titleFromUrl(u) {
  try { const n = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || ''); return (n || new URL(u).host).replace(/[\u0000-\u001f]/g, ' ').slice(0, 100); }
  catch (e) { return 'Vídeo'; }
}
const YT_RE = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^\s&]*&)*v=|shorts\/|embed\/|live\/))([\w-]{11})/i;
async function ytTitle(id) { // so consulta o endereco fixo do YouTube, com o codigo ja validado (11 caracteres)
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return '';
    return String((await r.json()).title || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 100);
  } catch (e) { return ''; }
}

function build(pool) {
  const livekit = createLiveKitShare();
  const fenixManifest = fenixflix.manifestUrl(process.env.FENIXFLIX_MANIFEST_URL);
  const lookupFenixStreams = fenixManifest && fenixflix.createStreamLookup(fenixManifest);

const app = express();
const measurements=quality();
app.set('trust proxy', true);
const server = http.createServer(app);
app.disable('x-powered-by');
// Browsers must connect from this site; same-origin GET polling may omit Origin.
function sameSocketOrigin(req) {
  if (!req.headers.origin) return req.headers['sec-fetch-site'] !== 'cross-site';
  try {
    const origin = new URL(req.headers.origin);
    return ['https:', 'http:'].includes(origin.protocol) && origin.host === req.headers.host &&
      req.headers['sec-fetch-site'] !== 'cross-site';
  } catch (_) { return false; }
}
const io = new Server(server, { maxHttpBufferSize: 1e5, allowRequest: (req, cb) => cb(null, sameSocketOrigin(req)) });

const QUEUE_MAX = 50; // videos na fila de cada sala
const MAX_ROOMS = 300, MAX_USERS = 40, MAX_VOICE = 15;
const MSG_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏'];
const EMOJIS = ['😂', '😱', '❤️', '👏', '🔥'];
const SFX_RE = /^[a-z0-9_-]{1,24}$/; // o cliente so toca o que existe na lista dele; aqui so se valida o formato
const INDEX = fs.readFileSync(__dirname + '/public/index.html', 'utf8');

// The inline legacy UI and external players need a separate CSP migration.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  strictTransportSecurity: process.env.RENDER ? { maxAge: 15552000, includeSubDomains: false } : false
}));
// Do not compress authenticated API responses or byte-range media.
app.use(compression({ threshold: 1024, filter: (req, res) =>
  !req.path.startsWith('/api/') && !req.headers.range && compression.filter(req, res)
}));
// Only these fixed browser assets are exposed, never the node_modules directory.
const vendorFiles = {
  'livekit-2.26.3.js': 'livekit-client/dist/livekit-client.umd.js',
  'purify-3.5.2.js': 'dompurify/dist/purify.min.js',
  'hls-1.7.5.js': 'hls.js/dist/hls.light.min.js',
  'emoji-5.6.0.js': 'emoji-mart/dist/browser.js',
  'emoji-data-1.2.1.json': '@emoji-mart/data/sets/15/native.json',
  'emoji-pt-1.2.1.json': '@emoji-mart/data/i18n/pt.json',
  'motion-mini-15.0.3.js': 'framer-motion/dist/dom-mini.js',
  'swiper-14.5.0.js': 'swiper/swiper-bundle.min.js',
  'swiper-14.5.0.css': 'swiper/swiper-bundle.min.css',
  'web-vitals-6.2.3.js':'web-vitals/dist/web-vitals.iife.js',
  'workbox-7.4.1/workbox-sw.js':'workbox-sw/build/workbox-sw.js',
  ...Object.fromEntries(['core','routing','strategies','expiration'].map(m=>['workbox-7.4.1/workbox-'+m+'.prod.js','workbox-'+m+'/build/workbox-'+m+'.prod.js']))
};
for (const [name, file] of Object.entries(vendorFiles))
  app.get('/vendor/' + name, (req, res) => res.sendFile(path.join(__dirname, 'node_modules', file), { maxAge: '7d' }));
const listBans = r => [...(r.banned || new Map()).values()].map(b => ({ key: b.key, name: b.name }));
app.get('/healthz', (req, res) => res.set('Cache-Control','no-store').send('ok'));
app.get('/api/integrations/tv-programming', async (_req, res) => {
  res.set('Cache-Control', 'public, max-age=30').json(await tvBrasilGuide());
});
const playerTestClip=Buffer.from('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','base64');
app.get('/player-test.mp4',(req,res)=>{
  const size=playerTestClip.length;
  res.set({'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'public, max-age=86400'});
  const range=req.get('range');
  if(!range)return res.send(playerTestClip);
  const m=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(!m||(!m[1]&&!m[2]))return res.status(416).set('Content-Range','bytes */'+size).end();
  let start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2])),end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return res.status(416).set('Content-Range','bytes */'+size).end();
  return res.status(206).set('Content-Range','bytes '+start+'-'+end+'/'+size).send(playerTestClip.subarray(start,end+1));
});

app.get('/api/livekit/status',(req,res)=>res.set('Cache-Control','no-store').json({enabled:livekit.enabled}));
app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  const host = /^[a-z0-9.\-:]{1,100}$/i.test(req.get('host') || '') ? req.get('host') : 'localhost';
  const sala = /^[a-z0-9_-]{1,30}$/i.test(String(req.query.sala || '')) ? String(req.query.sala) : '';
  const ev = /^[a-z0-9]{6,12}$/i.test(String(req.query.evento || '')) ? events.get(String(req.query.evento).toLowerCase()) : null;
  const eh = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (ev) {
    const when = new Date(ev.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    return res.type('html').send(INDEX.replace(/__ORIGIN__/g, req.protocol + '://' + host).replace(/__OGTITLE__/g, eh('Sessão marcada: ' + ev.title)).replace(/__OGDESC__/g, eh(when + ' (horário de Brasília). Toque para confirmar presença no Cine Sofá.')));
  }
  const title = sala ? 'Venha assistir comigo na sala ' + sala : 'Cine Sofá - assista com os amigos';
  const desc = sala ? 'Cine Sofá: vídeo sincronizado, voz, reações e câmera. Toque para entrar na sala.' : 'Cinema com os amigos, cada um no seu sofá. Vídeo sincronizado, voz, reações e tela compartilhada.';
  res.type('html').send(INDEX.replace(/__ORIGIN__/g, req.protocol + '://' + host).replace(/__OGTITLE__/g, title).replace(/__OGDESC__/g, desc));
});
app.use(express.static(__dirname + '/public', {
  setHeaders(res, file) {
    if (/\.(mp3|ogg|wav|webp|png|svg)$/i.test(file)) res.setHeader('Cache-Control', 'public, max-age=86400');
    else if (/\.woff2?$/i.test(file)) res.setHeader('Cache-Control', 'public, max-age=604800');
    else if (file.endsWith('/sw.js')) res.setHeader('Cache-Control','no-cache');
    else if (file.endsWith('/redesign.css')) res.setHeader('Cache-Control', 'public, max-age=3600');
  }
}));
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.post('/api/quality', express.json({limit:'1kb'}), (req,res)=>{
  if(req.get('x-cs')!=='1'||!sameSocketOrigin(req))return res.sendStatus(403);
  if(!limitIp(req.ip,'quality',45,60000))return res.sendStatus(429);
  if(!measurements.ingest(req.body?.metric,req.body?.value))return res.sendStatus(400);
  res.sendStatus(204);
}, (err,req,res,next)=>res.sendStatus(400));

const rooms = Object.create(null);
const events = new Map(); // sessoes marcadas: id -> {id,title,room,at,by,rsvp:{token:{n,y}}}
const hash = p => crypto.createHash('sha256').update(String(p)).digest();

/* ---------- limites de uso ---------- */
function limit(s, key, max, ms) {
  const now = Date.now(), b = (s.rl = s.rl || {}), a = (b[key] = (b[key] || []).filter(t => now - t < ms));
  if (a.length >= max) return false;
  a.push(now); return true;
}
const ipHits = new Map();
function limitIp(ip, key, max, ms) {
  const k = ip + '|' + key, now = Date.now(), a = (ipHits.get(k) || []).filter(t => now - t < ms);
  const ok = a.length < max; if (ok) a.push(now);
  ipHits.set(k, a); return ok;
}
setInterval(() => ipHits.clear(), 10 * 60 * 1000).unref();
const ipOf = s => String(s.handshake.headers['x-forwarded-for'] || s.handshake.address || '').split(',')[0].trim();
const HEAVY = new Set(['signal', 'vsignal', 'ctl', 'lag', 'draw']);
const EXTRA = { suggest: [5, 60000], 'suggest-movie': [6, 60000], 'queue-add': [10, 60000], 'queue-add-many': [3, 60000], 'queue-clear': [3, 10000], react: [15, 5000], sfx: [4, 10000], count: [2, 30000], break: [3, 60000], 'quick-new': [4, 60000], chat: [8, 10000], 'queue-vote': [20, 10000], 'queue-move': [20, 10000], 'queue-remove': [10, 10000], 'queue-play': [5, 10000], astat: [10, 10000], 'msg-react': [20, 10000], 'msg-edit': [8, 10000], 'msg-del': [10, 10000], typing: [6, 10000], sticker: [8, 10000], 'sync-to': [6, 10000], 'set-public': [4, 10000], 'jam-add': [6, 30000], 'jam-remove': [20, 10000], 'jam-ended': [10, 10000], 'jam-skip': [10, 10000], 'jam-ctl': [20, 10000], 'jam-play': [10, 10000], roulette: [4, 30000], go321: [3, 10000], 'bans-get': [10, 10000], unban: [10, 10000], cam: [10, 10000], 'draw-clear': [10, 10000], invite: [10, 60000] };

/* ---------- fotos no chat (so em memoria, somem quando a sala fecha) ---------- */
const PHOTO_MAX = 500 * 1024, PHOTO_PER_ROOM = 50, PHOTO_TOTAL = 150 * 1024 * 1024;
const gcPhotos = r => { // descarta fotos (e audios) cujas mensagens ja sairam do chat
  gcAudios(r);
  if (!r.photos) return;
  const keep = new Set(r.chat.filter(m => m.im).map(m => m.im.split('/').pop()));
  for (const k of r.photos.keys()) if (!keep.has(k)) r.photos.delete(k);
};
const photoBytes = () => { let n = 0; for (const r of Object.values(rooms)) if (r.photos) for (const b of r.photos.values()) n += b.length; return n; };
app.post('/photo', express.raw({ type: 'image/jpeg', limit: PHOTO_MAX }), (req, res) => {
  if (!limitIp(req.ip, 'photo', 12, 60000)) return res.status(429).json({ error: 'Muitas fotos de uma vez. Espere um pouco.' });
  const s = io.sockets.sockets.get(String(req.get('x-sid') || '')), r = s && rooms[s.room], b = req.body;
  if (!r || s.room !== String(req.get('x-room') || '')) return res.status(403).json({ error: 'Entre na sala para enviar fotos.' });
  if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return res.status(400).json({ error: 'Envie uma imagem JPEG.' });
  if (!limit(s, 'photo', 6, 60000)) return res.status(429).json({ error: 'Muitas fotos de uma vez. Espere um pouco.' });
  r.photos = r.photos || new Map();
  gcPhotos(r);
  if (r.photos.size >= PHOTO_PER_ROOM || photoBytes() + b.length > PHOTO_TOTAL) return res.status(507).json({ error: 'Limite de fotos da sala atingido. Apague alguma foto antiga.' });
  const key = crypto.randomBytes(16).toString('hex');
  r.photos.set(key, b);
  const rid = String(req.get('x-reply') || ''), rp = rid && r.chat.find(x => x.id === rid);
  let cap = ''; try { cap = decodeURIComponent(String(req.get('x-cap') || '')).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200); } catch (e) {}
  const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), reply: rp ? { id: rp.id, name: rp.name, text: rp.st ? '🖼️ Figurinha' : rp.au ? '🎤 Áudio' : rp.im ? '📷 Foto' : rp.text.slice(0, 80) } : null, rx: {}, name: s.name, text: cap, im: '/photo/' + s.room + '/' + key, av: s.user ? AVATARS[+s.user.avatar] || AVATARS[0] : '', ph: photoUrl(s.user) };
  if (s.user) s.msgs = (s.msgs || 0) + 1;
  r.chat.push(m); r.stats.msgs[s.name] = (r.stats.msgs[s.name] || 0) + 1; r.chat = r.chat.slice(-50);
  gcPhotos(r);
  io.to(s.room).emit('chat', m);
  res.json({ ok: true });
});
/* ---------- mensagens de audio no chat (so em memoria, somem quando a sala fecha) ---------- */
const AUDIO_MAX = 600 * 1024, AUDIO_PER_ROOM = 30, AUDIO_TOTAL = 80 * 1024 * 1024, AUDIO_SECS = 60;
const audioKind = b => { // confere o conteudo de verdade, sem confiar no tipo informado
  if (!Buffer.isBuffer(b) || b.length < 200) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (b.toString('latin1', 0, 4) === 'OggS') return 'audio/ogg';
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'audio/mp4';
  return null;
};
const gcAudios = r => {
  if (!r.audios) return;
  const keep = new Set(r.chat.filter(m => m.au).map(m => m.au.split('/').pop()));
  for (const k of r.audios.keys()) if (!keep.has(k)) r.audios.delete(k);
};
const audioBytes = () => { let n = 0; for (const r of Object.values(rooms)) if (r.audios) for (const a of r.audios.values()) n += a.b.length; return n; };
app.post('/audio', express.raw({ type: q => /^audio\/(webm|ogg|mp4)/i.test(q.headers['content-type'] || ''), limit: AUDIO_MAX }), (req, res) => {
  if (!limitIp(req.ip, 'audio', 12, 60000)) return res.status(429).json({ error: 'Muitos áudios de uma vez. Espere um pouco.' });
  const s = io.sockets.sockets.get(String(req.get('x-sid') || '')), r = s && rooms[s.room], b = req.body;
  if (!r || s.room !== String(req.get('x-room') || '')) return res.status(403).json({ error: 'Entre na sala para enviar áudios.' });
  const mime = audioKind(b); if (!mime) return res.status(400).json({ error: 'Áudio inválido.' });
  const dur = Math.round(Number(req.get('x-dur')));
  if (!Number.isFinite(dur) || dur < 1 || dur > AUDIO_SECS + 2) return res.status(400).json({ error: 'O áudio pode ter até ' + AUDIO_SECS + ' segundos.' });
  if (!limit(s, 'audio', 6, 60000)) return res.status(429).json({ error: 'Muitos áudios de uma vez. Espere um pouco.' });
  r.audios = r.audios || new Map(); gcAudios(r);
  if (r.audios.size >= AUDIO_PER_ROOM || audioBytes() + b.length > AUDIO_TOTAL) return res.status(507).json({ error: 'Limite de áudios da sala atingido. Apague algum áudio antigo.' });
  const key = crypto.randomBytes(16).toString('hex'); r.audios.set(key, { b, mime });
  const rid = String(req.get('x-reply') || ''), rp = rid && r.chat.find(x => x.id === rid);
  const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), reply: rp ? { id: rp.id, name: rp.name, text: rp.st ? '🖼️ Figurinha' : rp.au ? '🎤 Áudio' : rp.im ? '📷 Foto' : rp.text.slice(0, 80) } : null, rx: {}, name: s.name, text: '', au: '/audio/' + s.room + '/' + key, dur: Math.min(AUDIO_SECS, dur), av: s.user ? AVATARS[+s.user.avatar] || AVATARS[0] : '', ph: photoUrl(s.user) };
  if (s.user) s.msgs = (s.msgs || 0) + 1;
  r.chat.push(m); r.stats.msgs[s.name] = (r.stats.msgs[s.name] || 0) + 1; r.chat = r.chat.slice(-50);
  gcAudios(r); gcPhotos(r);
  io.to(s.room).emit('chat', m);
  res.json({ ok: true });
});
app.get(/^\/audio\/([a-z0-9_-]{1,30})\/([a-f0-9]{32})$/, (req, res) => {
  if (!limitIp(req.ip, 'audioget', 600, 60000)) return res.sendStatus(429);
  const r = rooms[req.params[0]], a = r && r.audios && r.audios.get(req.params[1]);
  if (!a) return res.sendStatus(404);
  res.set({ 'Content-Type': a.mime, 'Content-Length': a.b.length, 'Cache-Control': 'private, max-age=86400, immutable' }).send(a.b);
});
app.use((err, req, res, next) => (req.path === '/photo' || req.path === '/audio' || req.path === '/subs') ? res.status(err.status === 413 ? 413 : 400).json({ error: err.status === 413 ? 'Arquivo grande demais.' : 'Arquivo inválido.' }) : next(err));
app.get(/^\/photo\/([a-z0-9_-]{1,30})\/([a-f0-9]{32})$/, (req, res) => {
  if (!limitIp(req.ip, 'photoget', 600, 60000)) return res.sendStatus(429);
  const r = rooms[req.params[0]], b = r && r.photos && r.photos.get(req.params[1]);
  if (!b) return res.sendStatus(404);
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400, immutable' }).send(b);
});

/* ---------- servidores de conexao (STUN/TURN) para tela compartilhada e voz ---------- */
const STUN_ONLY = [{ urls: 'stun:stun.l.google.com:19302' }];
let iceCache = null, iceRequest = null;
function normalizeIceServers(input){
  if(!Array.isArray(input))return STUN_ONLY;
  const out=[];
  for(const entry of input.slice(0,24)){
    if(!entry||typeof entry!=='object')continue;
    for(const url of (Array.isArray(entry.urls)?entry.urls:[entry.urls]).slice(0,12)){
      if(typeof url!=='string'||url.length>350||!/^(stun:|stuns:|turn:|turns:)[^\s]+$/i.test(url))continue;
      const t=/^turns?:/i.test(url);
      if(t&&(typeof entry.username!=='string'||!entry.username||typeof entry.credential!=='string'||!entry.credential))continue;
      if(!out.some(x=>x.urls===url))out.push(t?{urls:url,username:entry.username,credential:entry.credential}:{urls:url});
    }
  }
  return out.length?out:STUN_ONLY;
}
function iceStatus(servers,provider,state){
  const urls=servers.flatMap(x=>Array.isArray(x.urls)?x.urls:[x.urls]);
  return {provider,state,relay:urls.some(x=>/^turns?:/i.test(x)),tcp:urls.some(x=>/^turns?:/i.test(x)&&(/transport=tcp/i.test(x)||/^turns:/i.test(x))),udp:urls.some(x=>/^turn:/i.test(x)&&!/transport=tcp/i.test(x))};
}
async function getIce() {
  if (iceCache && iceCache.exp > Date.now()) return iceCache;
  if(iceRequest)return iceRequest;
  iceRequest=(async()=>{
    let v=STUN_ONLY,provider='none',state='not_configured';
    try {
      const E=process.env;let response=null,raw;
      if(E.CF_TURN_KEY_ID&&E.CF_TURN_API_TOKEN){
        provider='cloudflare';
        response=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(E.CF_TURN_KEY_ID)+'/credentials/generate-ice-servers',{method:'POST',headers:{Authorization:'Bearer '+E.CF_TURN_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({ttl:86400}),signal:AbortSignal.timeout(5000)});
        if(response.ok)raw=(await response.json()).iceServers;
      }else if(E.METERED_APP&&E.METERED_API_KEY){
        provider='metered';
        // Aceita o nome curto ou o domínio completo do aplicativo (sem path/credenciais).
        const app=E.METERED_APP.trim().replace(/^https:\/\//i,'').replace(/\/$/,'').replace(/\.metered\.live$/i,'');
        if(!/^[a-z0-9-]+$/i.test(app))state='invalid_app';
        else{
          response=await fetch('https://'+app+'.metered.live/api/v1/turn/credentials?apiKey='+encodeURIComponent(E.METERED_API_KEY),{signal:AbortSignal.timeout(5000)});
          if(response.ok)raw=await response.json();
        }
      }else if(E.TURN_URLS){
        provider='custom';raw=STUN_ONLY.concat([{urls:E.TURN_URLS.split(',').map(x=>x.trim()).filter(Boolean),username:E.TURN_USERNAME||'',credential:E.TURN_CREDENTIAL||''}]);
      }
      if(response&&!response.ok)state='http_'+response.status;
      else if(raw){v=normalizeIceServers(raw);state=iceStatus(v,provider,'ok').relay?'ok':'no_turn';}
      else if(provider!=='none'&&state!=='invalid_app')state='invalid_response';
    }catch(_){state='unreachable';}
    const status=iceStatus(v,provider,state);
    // Nunca registre respostas do provedor, endereços de candidatos, API keys ou credenciais.
    iceCache={v,relay:status.relay,status,exp:Date.now()+(status.relay?60*60e3:30e3)};
    return iceCache;
  })().finally(()=>iceRequest=null);
  return iceRequest;
}
app.get('/api/ice', async (req,res)=>{
  if(!limitIp(req.ip,'ice',30,60000))return res.status(429).json({iceServers:STUN_ONLY,relay:false,status:{state:'rate_limited'}});
  const c=await getIce();res.set('Cache-Control','no-store').json({iceServers:c.v,relay:c.relay,status:c.status});
});
// Diagnóstico público agregado: não expõe credenciais, URLs ou dados dos usuários.
app.get('/api/ice/status',async(req,res)=>{
  if(!limitIp(req.ip,'ice-status',10,60000))return res.sendStatus(429);
  const c=await getIce();res.set('Cache-Control','no-store').json(c.status);
});

/* ---------- legendas para a sala toda (so em memoria) ---------- */
const SUBS_MAX = 500 * 1024;
function putSubtitle(socket, name, vtt) {
  const r = rooms[socket.room];
  r.subs = {name,key:crypto.randomBytes(16).toString('hex'),vtt};
  io.to(socket.room).emit('subs',{name,key:r.subs.key,by:socket.name});
}
app.post('/subs', express.text({ type: 'text/plain', limit: SUBS_MAX }), (req, res) => {
  if (!limitIp(req.ip, 'subs', 8, 60000)) return res.status(429).json({ error: 'Muitas legendas de uma vez. Espere um pouco.' });
  const s = io.sockets.sockets.get(String(req.get('x-sid') || '')), r = s && rooms[s.room], b = req.body;
  if (!r || s.room !== String(req.get('x-room') || '')) return res.status(403).json({ error: 'Entre na sala para enviar legendas.' });
  if (!can(s)) return res.status(403).json({ error: 'Os controles estão bloqueados pelo anfitrião.' });
  if (typeof b !== 'string' || !b.startsWith('WEBVTT') || b.length < 20) return res.status(400).json({ error: 'Arquivo de legenda inválido.' });
  let name = 'Legenda'; try { name = decodeURIComponent(String(req.get('x-name') || '')).replace(/[\u0000-\u001f<>]/g, '').slice(0, 60) || name; } catch (e) {}
  putSubtitle(s,name,b);
  res.json({ ok: true });
});
app.get(/^\/subs\/([a-z0-9_-]{1,30})\/([a-f0-9]{32})$/, (req, res) => {
  if (!limitIp(req.ip, 'subsget', 120, 60000)) return res.sendStatus(429);
  const r = rooms[req.params[0]];
  if (!r || !r.subs || r.subs.key !== req.params[1]) return res.sendStatus(404);
  res.set({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-store', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' }).send(r.subs.vtt);
});

/* ---------- salas publicas (o anfitriao liga) ---------- */
app.get('/api/public-rooms', (req, res) => {
  if (!limitIp(req.ip, 'pubrooms', 60, 60000)) return res.status(429).json({ rooms: [] });
  const out = [];
  for (const [code, r] of Object.entries(rooms)) {
    if (!r.public || r.restored || r.reconnectTimer || /^clb-[0-9a-f]{16}$/.test(code)) continue;
    const src = r.state && r.state.src;
    const title = !src ? '' : src.kind === 'yt' ? 'YouTube' : src.kind === 'file' ? src.name : srcTitle(src);
    out.push({ code, n: (io.sockets.adapter.rooms.get(code) || new Set()).size, pw: !!r.pass, title, info:roomInfo(r.info) });
    if (out.length >= 30) break;
  }
  res.set('Cache-Control', 'no-store').json({ rooms: out.sort((a, b) => b.n - a.n) });
});

/* ---------- validacao ---------- */
const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Visitante';
function uniqueName(room, n) {
  if(/^la[ _-]?voice$/i.test(n))n=n.slice(0,20)+' (user)';
  const taken = new Set(users(room).map(u => u.name.toLowerCase()));
  let c = n, i = 2; while (taken.has(c.toLowerCase())) c = n.slice(0, 20) + ' (' + i++ + ')';
  return c;
}
function cleanSrc(src, allowFile) {
  if (!src || typeof src !== 'object') return null;
  if (src.kind === 'yt' && /^[\w-]{11}$/.test(String(src.id))) return { kind: 'yt', id: String(src.id) };
  if (src.kind === 'twitch') { // live, VOD ou clipe da Twitch
    const t = String(src.type || ''), id = String(src.id || '');
    const re = t === 'channel' ? /^[A-Za-z0-9_]{3,25}$/ : t === 'video' ? /^\d{1,12}$/ : t === 'clip' ? /^[\w-]{3,100}$/ : null;
    return re && re.test(id) ? { kind: 'twitch', type: t, id } : null;
  }
  if (src.kind === 'kick') { const id = String(src.id || ''); return /^[\w-]{3,30}$/.test(id) ? { kind: 'kick', id } : null; }
  if (src.kind === 'vimeo') return playerSources.vimeoSrc(src);
  if (src.kind === 'official-tv') {
    const channel = playerSources.officialTV(src.id);
    return channel ? { kind: 'official-tv', id: channel.id, ...(channel.stream ? { url: channel.stream, live: true } : {}) } : null;
  }
  if (src.kind === 'jellyfin') return playerSources.jellyfin(src.url,JELLYFIN_BASE);
  if (src.kind === 'url') { const u=playerSources.direct(src.url); return u?{kind:'url',url:u,...(src.live===true?{live:true}:{})}:null; }
  // Room state carries a title or channel identifier. Veyra URLs stay on each device.
  if (allowFile && src.kind === 'veyra-title') {
    const type=String(src.type||''),id=String(src.id||'');
    if(type==='tv')return roomTVId(src.id)?{kind:'veyra-title',type,id,live:true}:null;
    const valid=type==='movie'?/^tt\d{7,10}$/.test(id):type==='series'&&/^tt\d{7,10}:(?:0|[1-9]\d{0,2}):[1-9]\d{0,3}$/.test(id);
    return valid?{kind:'veyra-title',type,id}:null;
  }
  if (allowFile && src.kind === 'file') { const n = String(src.name || '').replace(/[\r\n]/g, ' ').slice(0, 120); return n ? { kind: 'file', name: n } : null; }
  return null;
}

const photoUrl = u => (u && u.photo_key) ? '/avatar/' + u.photo_key + '.jpg' : '';
function users(room) {
  return [...(io.sockets.adapter.rooms.get(room) || [])].map(id => {
    const x = io.sockets.sockets.get(id);
    return { id, name: x.name, av: x.user ? AVATARS[+x.user.avatar] || AVATARS[0] : '', ph: photoUrl(x.user), acct: !!x.user };
  });
}
const isMod = (r, id) => !!r && (r.host === id || !!(r.mods && r.mods.has(id)));
const ROOM_THEMES=new Set(['classic','retro','noir']);
function roomInfo(value) {
  const clean=(v,n)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
  return {title:clean(value?.title,48),description:clean(value?.description,180),theme:ROOM_THEMES.has(value?.theme)?value.theme:'classic'};
}
const pub = r => ({ host: r.host, mods: r.mods ? [...r.mods] : [], locked: r.locked, pw: !!r.pass, public: !!r.public, club:!!r.club, info:roomInfo(r.info) });
const pl = r => r.poll.map(o => ({ id: o.id, mid:o.mid||null, title: o.title, by: o.by, n: o.voters.length, voters: o.voters, year: o.year || '', poster: o.poster || null }));
const qv = r => ({ ...r.quick, cinema:r.cinema?.quick===r.quick, teams:r.teamScore, counts: r.quick.opts.map((_, i) => Object.values(r.quick.votes).filter(v => v === i).length), score: r.score });
const readyView = (r, room) => users(room).filter(u => r.readyUsers?.has(u.id)).map(u => u.id);
function roomStreaming(code) {
  const members = users(code);
  const preferences = members.map(({id})=>io.sockets.sockets.get(id)?.pollProviders).filter(Array.isArray);
  const common = preferences[0]?.filter(name=>preferences.every(items=>items.includes(name))) || [];
  return {common,count:preferences.length,total:members.length};
}
const can = s => { const r = rooms[s.room]; return r && (!r.locked || isMod(r, s.id)); };

/* ---------- Jam: fila de musicas da sala, tocando em sincronia (YouTube) ---------- */
const JAM_MAX = 40;
function jamView(r, room) {
  const j = r && r.jam; if (!j) return { q: [], cur: null };
  const c = j.cur, need = Math.max(1, Math.ceil(users(room).length / 2));
  return {
    q: j.q.map(x => ({ qid: x.qid, id: x.id, title: x.title, by: x.by, byId: x.byId })),
    cur: c ? { qid: c.qid, id: c.id, title: c.title, by: c.by, playing: c.playing, pos: c.playing ? c.pos + (Date.now() - c.at) / 1000 : c.pos, skips: j.skips.size, need } : null,
  };
}
const jamPush = room => { const r = rooms[room]; if (r) io.to(room).emit('jam', jamView(r, room)); };
function jamNext(r) { // proxima musica da fila (ou silencio)
  const j = r.jam, it = j.q.shift(); j.skips.clear();
  j.cur = it ? { qid: it.qid, id: it.id, title: it.title, by: it.by, playing: true, pos: 0, at: Date.now() } : null;
}


  /* ---------- contas (PostgreSQL). Sem banco configurado, o site segue so com visitantes ---------- */
  let dbOk = false;
  const ready = pool ? initDb(pool).then(() => { dbOk = true; }).catch(()=>report('database_unavailable')) : Promise.resolve();
  /* ---------- salas sobrevivem a reinicios: copia no banco a cada 10 s, restaurada ao ligar ---------- */
  const SNAP_TTL_H = 6, SNAP_EVERY = 10000, CLAIM_MS = 15 * 60 * 1000;
  const lastSnap = new Map(); let stopping = false;
  function snapRoom(r) {
    const now = Date.now(), st = r.state, j = r.jam, c = j && j.cur;
    return {
      state: st && !['veyra','veyra-title'].includes(st.src?.kind) ? { ...st, time: st.playing ? st.time + (now - st.at) / 1000 : st.time, playing: false, at: now } : null,
      locked: !!r.locked, public: !!r.public, info:roomInfo(r.info), pass: r.pass ? r.pass.toString('hex') : null,
      chat: r.chat.filter(m => !m.im && !m.au).slice(-50), queue: r.queue, poll: r.poll, score: r.score, stats: r.stats, puzzle:r.puzzle ?? null,
      jam: j ? { q: j.q, cur: c ? { ...c, playing: false, pos: c.playing ? c.pos + (now - c.at) / 1000 : c.pos, at: now } : null } : null,
    };
  }
  const dropSnap = code => { lastSnap.delete(code); if (pool && dbOk) pool.query('DELETE FROM room_snap WHERE code = $1', [code]).catch(() => {}); };
  async function flushRooms() {
    if (!pool || !dbOk) return;
    const now = Date.now();
    for (const [code, r] of Object.entries(rooms)) {
      if (r.restored) { if (now - r.restored > CLAIM_MS) { delete rooms[code]; dropSnap(code); } continue; }
      if (!users(code).length) continue;
      let js; try { js = JSON.stringify(snapRoom(r)); } catch (e) { continue; }
      if (js.length > 400000 || lastSnap.get(code) === js) continue;
      lastSnap.set(code, js);
      try { await pool.query('INSERT INTO room_snap(code, data, updated_at) VALUES($1, $2::jsonb, now()) ON CONFLICT (code) DO UPDATE SET data = $2::jsonb, updated_at = now()', [code, js]); } catch (e) { lastSnap.delete(code); }
    }
    try { await pool.query("DELETE FROM room_snap WHERE updated_at < now() - interval '" + SNAP_TTL_H + " hours'"); } catch (e) {}
  }
  async function restoreRooms() {
    try {
      const res = await pool.query("SELECT code, data FROM room_snap WHERE updated_at > now() - interval '" + SNAP_TTL_H + " hours' LIMIT " + MAX_ROOMS);
      let n = 0;
      for (const row of (res && res.rows) || []) {
        const d = row.data, code = String(row.code);
        if (rooms[code] || !/^[a-z0-9_-]{1,30}$/.test(code) || !d || typeof d !== 'object') continue;
        const j = d.jam;
        rooms[code] = {
          state: d.state?.src && cleanSrc(d.state.src,true) ? {...d.state,src:cleanSrc(d.state.src,true)} : null, host: null, restored: Date.now(), locked: !!d.locked, public: !!d.public&&!/^clb-[0-9a-f]{16}$/.test(code), club:/^clb-[0-9a-f]{16}$/.test(code), info:roomInfo(d.info),
          chat: Array.isArray(d.chat) ? d.chat : [], queue: Array.isArray(d.queue) ? d.queue.filter(x=>x&&cleanSrc(x.src,false)).map(x=>({...x,src:cleanSrc(x.src,false)})) : [], poll: Array.isArray(d.poll) ? d.poll : [],
          pass: /^[0-9a-f]{64}$/.test(d.pass || '') ? Buffer.from(d.pass, 'hex') : null,
          quick: null, puzzle:d.puzzle ?? null, score: Object.assign(Object.create(null), d.score || {}), stats: {
            react: d.stats?.react || {}, msgs: Object.assign(Object.create(null), d.stats?.msgs || {}),
            watched: Array.isArray(d.stats?.watched) ? d.stats.watched : []
          },
          sharer: null, voice: new Set(), lastCtl: null,
          ...(j ? { jam: { q: Array.isArray(j.q) ? j.q : [], cur: j.cur || null, skips: new Set() } } : {}),
        };
        n++;
      }
      if (n) console.log('Salas restauradas depois do reinicio:', n);
    } catch (e) { console.error('Nao consegui restaurar salas:', e.message); }
  }
  if (pool) {
    ready.then(() => { if (dbOk) restoreRooms(); });
    setInterval(() => { flushRooms().catch(() => {}); }, SNAP_EVERY).unref();
    process.once('SIGTERM', () => { stopping = true; flushRooms().catch(() => {}).then(() => process.exit(0)); setTimeout(() => process.exit(0), 4000).unref(); });
    if (process.env.RENDER_EXTERNAL_URL && process.env.KEEPALIVE !== '0') // evita o plano gratis dormir
      setInterval(() => { fetch(process.env.RENDER_EXTERNAL_URL + '/healthz', { signal: AbortSignal.timeout(8000) }).catch(() => {}); }, 10 * 60 * 1000).unref();
  }
  const sha = t => crypto.createHash('sha256').update(t).digest('hex');
  const q = (t, p) => pool.query(t, p);
  // A fixed public HTTPS service origin is used as the VAPID contact.
  const push=createPush(q,sha, /^https:\/\/[a-z0-9.-]+$/i.test(process.env.RENDER_EXTERNAL_URL||'')?process.env.RENDER_EXTERNAL_URL:'https://cine-sofa.onrender.com');
  // Both values must be configured and match the authenticated DB account.
  const isAdmin = u => !!(u && /^[1-9]\d*$/.test(process.env.ADMIN_USER_ID || '') &&
    String(u.id) === process.env.ADMIN_USER_ID && process.env.ADMIN_USERNAME &&
    u.username_lc === process.env.ADMIN_USERNAME.toLowerCase());
  const profileCovers=new Set(['cinema','noir','retro','cosmos']);
  const profileCover=key=>profileCovers.has(key)?key:'cinema';
  const pubUser = u => ({ cover:profileCover(u.profile_cover), shareProfile: !!u.share_profile, isAdmin: isAdmin(u), id: u.id, username: u.username, avatar: AVATARS[+u.avatar] || AVATARS[0], avatarIdx: +u.avatar || 0, bio: u.bio, status: u.status, photo: photoUrl(u) });
  async function userFromCookie(h) {
    const m = String(h || '').match(/(?:^|;\s*)cs_sid=([a-f0-9]{64})/);
    if (!m || !dbOk) return null;
    const r = await q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = $1 AND s.expires_at > $2', [sha(m[1]), new Date()]);
    return r.rows[0] ? { ...r.rows[0], tok: m[1] } : null;
  }
  const hashPw = pw => new Promise((ok, no) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(pw, salt, 64, (e, k) => e ? no(e) : ok('scrypt$' + salt.toString('hex') + '$' + k.toString('hex')));
  });
  const checkPw = (pw, stored) => new Promise(ok => {
    const [, salt, h] = String(stored).split('$');
    crypto.scrypt(pw, Buffer.from(salt || '', 'hex'), 64, (e, k) => {
      let good = false; try { good = !e && crypto.timingSafeEqual(k, Buffer.from(h || '', 'hex')); } catch (x) {}
      ok(good);
    });
  });
  const DUMMY = 'scrypt$' + '00'.repeat(16) + '$' + '00'.repeat(64);
  const wrap = fn => (req, res, next) => fn(req, res, next).catch(e => { measurements.apiError({route:req.route?.path,method:req.method,code:e.code}); res.status(500).json({ error: 'Erro interno.' }); });
  async function startSession(req, res, uid) {
    const tok = crypto.randomBytes(32).toString('hex');
    await q('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES($1, $2, $3)', [sha(tok), uid, new Date(Date.now() + 30 * 864e5)]);
    res.append('Set-Cookie', 'cs_sid=' + tok + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000' + (req.secure ? '; Secure' : ''));
  }
  const clearCookie = res => res.append('Set-Cookie', 'cs_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  async function stats(uid, msgs) {
    const h = (await q('SELECT room, joined_at, left_at FROM history WHERE user_id = $1 ORDER BY joined_at DESC LIMIT 5000', [uid])).rows;
    const ms = h.reduce((a, x) => a + (x.left_at ? Math.max(0, new Date(x.left_at) - new Date(x.joined_at)) : 0), 0);
    return { sessions: h.length, minutes: Math.round(ms / 60000), rooms: new Set(h.map(x => x.room)).size, messages: msgs };
  }
  const txt = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const ROOM = /^[a-z0-9_-]{1,30}$/;

  const api = express.Router();
  const jsonSmall = express.json({ limit: '10kb' }), jsonPhoto = express.json({ limit: '40kb' }), jsonSticker = express.json({ limit: '450kb' });
  api.use((req, res, next) => (req.path === '/me/photo' ? jsonPhoto : req.path === '/me/stickers' ? jsonSticker : jsonSmall)(req, res, next));
  api.use((req, res, next) => { // protecao contra CSRF: cabecalho proprio + mesma origem
    if (req.method !== 'GET') {
      const o = req.get('origin'); let bad = req.get('x-cs') !== '1';
      if (o) { try { bad = bad || new URL(o).host !== req.get('host'); } catch (e) { bad = true; } }
      if (bad) return res.status(403).json({ error: 'Requisição recusada.' });
    }
    next();
  });
  const integrationRate = integrationRoutes.publicRoutes(api,{limitIp,putSubtitle,can,roomSocket(req) {
    const s = io.sockets.sockets.get(String(req.get('x-sid')||''));
    return s && s.room === req.get('x-room') && rooms[s.room] ? s : null;
  }});
  api.get('/config', wrap(async (req, res) => { await ready; res.json({ accounts: dbOk, avatars: AVATARS, jellyfinBase: JELLYFIN_BASE, fenixflix: !!fenixManifest, contact: /^[^\s@<>"']{1,64}@[^\s@<>"']{1,200}$/.test(process.env.CONTACT_EMAIL || '') ? process.env.CONTACT_EMAIL : '' }); }));
  api.get('/fenixflix/streams/:type/:id', wrap(async (req,res) => {
    if (!fenixManifest) return res.status(404).json({error:'FenixFlix ainda não configurado.'});
    if (!limitIp(req.ip,'fenixflix-streams',20,60000)) return res.status(429).json({error:'Muitas consultas. Tente novamente em instantes.'});
    const {type,id} = req.params;
    if (!fenixflix.streamId(type,id)) return res.status(400).json({error:'Informe um código IMDb e, para séries, a temporada e o episódio.'});
    try { res.json({streams:await lookupFenixStreams(type,id)}); }
    catch (error) {
      if (error instanceof fenixflix.RateLimitError) {
        const seconds = Math.max(0, Math.ceil((error.retryAt - Date.now()) / 1000));
        return res.set('Retry-After', String(seconds)).status(429).json({error:error.message});
      }
      res.status(502).json({error:'FenixFlix indisponível. Tente novamente em instantes.'});
    }
  }));
  api.get('/movies/discover', wrap(async (req,res) => {
    if (!limitIp(req.ip,'discover',20,60000)) return res.status(429).json({error:'Espere um pouco para atualizar.'});
    if (!omdbOn()) return res.json({movies:CATALOG.map(([id,title])=>({id,title,year:'',poster:null})),provider:false});
    const movies = await Promise.all(CATALOG.map(async ([id,title]) => {
      try { return {...await catalogDetails(id), title}; } catch (_) { return {id,title,year:'',poster:wallPosters.get(id)||null}; }
    }));
    res.json({movies,provider:true});
  }));
  api.get('/movies/details/:id', wrap(async (req,res) => {
    if (!limitIp(req.ip,'movie-details',30,60000)) return res.status(429).json({error:'Muitas consultas. Tente novamente em instantes.'});
    const id=Number(req.params.id);
    if (!Number.isSafeInteger(id) || id<1 || id>=1e9) return res.status(400).json({error:'Filme inválido.'});
    if (!omdbOn()) return res.status(503).json({error:'Consulta de filmes indisponível.'});
    try { res.json({movie:await catalogDetails(id,true)}); }
    catch (_) { res.status(502).json({error:'Não foi possível consultar os detalhes agora.'}); }
  }));
  api.get('/movies/voice', wrap(async (req,res) => {
    if(!limitIp(req.ip,'voice-search',18,60000)) return res.status(429).json({error:'Espere um pouco antes de pedir outra sugestão.'});
    const query=txt(req.query.q,280), type=['all','movie','series'].includes(req.query.type)?req.query.type:'all', random=req.query.random==='1';
    if(!query&&!random)return res.json({movies:[],message:'Digite um título ou descreva o que quer assistir.'});
    const offset=Math.max(0,Math.min(100,Number(req.query.offset)||0)), exclude=Number(req.query.exclude)||0;
    let context=[];if(typeof req.query.context==='string'&&req.query.context.length<=4000){try{context=laVoice.contextOf(JSON.parse(req.query.context));}catch(_){}}
    const found=laVoice.search(query,type,random,{offset:Number.isInteger(offset)?offset:0,exclude,context});
    let movies=found.movies, message=found.message;
    // Same cached title search as the catalogue. No new provider or credentials.
    if(found.mode==='title'){
      if(omdbOn()){
        const term=txt(found.term||movies[0]?.original||query,80);
        if(term.length<2)return res.json({movies:[],message:'Digite pelo menos dois caracteres.'});
        try{
          const r=await cachedOmdb({s:term.toLowerCase(),...(type==='all'?{}:{type})});
          if(r.Response!=='True'&&!/not found|too many results/i.test(String(r.Error)))throw new Error('provider unavailable');
          const online=r.Response==='True'?(r.Search||[]).filter(m=>['movie','series'].includes(m.Type)).map(m=>({...movieOut(m),type:m.Type})).filter(m=>m.id&&m.title):[];
          const byId=new Map(movies.map(m=>[m.id,m]));
          for(const m of online)byId.set(m.id,byId.has(m.id)?{...m,...byId.get(m.id),poster:m.poster}:m);
          movies=[...byId.values()].slice(0,18);
          message=movies.length?'Encontrei '+movies.length+' '+(movies.length===1?'título.':'títulos.'):'Não encontrei esse título. Tente o nome original ou outra busca.';
        }catch(_){if(!movies.length)return res.status(502).json({error:'A busca online está indisponível. Tente outro pedido ou volte mais tarde.'});message='Encontrei na minha seleção. A busca online está indisponível.';}
      }else if(!movies.length)message='A busca online está indisponível. Tente um gênero ou um título da seleção.';
    }
    // Every visible recommendation gets details; title searches request only missing covers.
    // Results are bounded (8 recommendations or up to 18 merged title matches);
    // cachedOmdb coalesces requests and preserves the daily free-provider budget.
    if(movies.length&&omdbOn())movies=await enrichMovieCovers(movies,catalogDetails,found.mode!=='title');
    res.json({mode:found.mode,movies:movies.map(({tags,original,minutes,...m})=>m),message,criteria:found.criteria||[],context:found.context||[],followup:found.followup||null,nextOffset:found.nextOffset??null});
  }));
  api.get('/movies/search', wrap(async (req, res) => {
    if (!limitIp(req.ip, 'msearch', 30, 60000)) return res.status(429).json({ error: 'Muitas buscas. Espere um pouco.' });
    const term = txt(req.query.q, 80); if (term.length < 2) return res.json({ results: [] });
    if (!omdbOn()) return res.status(503).json({ error: 'A busca de filmes ainda não foi configurada pelo dono do site.' });
    const type = req.query.type === 'series' ? 'series' : req.query.type === 'all' ? '' : 'movie';
    try {
      const j = await cachedOmdb({ s: term.toLowerCase(), ...(type ? {type} : {}) });
      if(j.Response !== 'True' && !/not found|too many results/i.test(String(j.Error))) return res.status(502).json({error:'A consulta de filmes está indisponível. Tente mais tarde.'});
      res.json({ results: j.Response === 'True' ? (j.Search || []).filter(m=>['movie','series'].includes(m.Type)).map(m=>({...movieOut(m),type:m.Type})).filter(m => m.id && m.title).slice(0, 10) : [] });
    } catch (e) { res.status(502).json({ error: 'Não consegui buscar agora. Tente de novo.' }); }
  }));
  api.use(wrap(async (req, res, next) => {
    await ready;
    if (!dbOk) return res.status(503).json({ error: 'Contas indisponíveis no momento.' });
    req.user = await userFromCookie(req.headers.cookie); next();
  }));
  const need = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Faça login.' });

  integrationRoutes.profileRoutes(api,{q,need,rate:integrationRate});

  const needAdmin = (req,res,next) => !req.user ? res.status(401).json({error:'Faça login.'}) :
    !isAdmin(req.user) ? res.status(403).json({error:'Acesso restrito.'}) : next();
  api.get('/admin/overview', needAdmin, wrap(async (req,res) => {
    if (!limitIp(req.ip,'admin-overview',20,60000)) return res.status(429).json({error:'Espere um pouco.'});
    const {rows} = await q(`SELECT
      (SELECT count(*)::int FROM users) AS registered,
      (SELECT count(*)::int FROM users WHERE created_at > now()-interval '7 days') AS new_users,
      (SELECT count(*)::int FROM history) AS sessions,
      (SELECT count(*)::int FROM ratings) AS ratings,
      pg_database_size(current_database())::bigint AS database_bytes`);
    const active = Object.keys(rooms).filter(code => io.sockets.adapter.rooms.get(code)?.size);
    res.json({ ...rows[0], online_accounts: [...presence.values()].filter(set=>set.size>0).length,
      connected: io.sockets.sockets.size, active_rooms: active.length,
      public_rooms: active.filter(code=>rooms[code].public).length,
      database_expiry: /^\d{4}-\d{2}-\d{2}$/.test(process.env.ADMIN_DB_EXPIRY || '') ? process.env.ADMIN_DB_EXPIRY : null,
      backup: 'manual_encrypted', quality:measurements.summary() });
  }));
  let backupBusy = false;
  api.post('/admin/backup', needAdmin, wrap(async (req,res) => {
    if (!req.secure && !/^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$/.test(req.get('host') || '')) return res.status(403).json({error:'Use uma conexão HTTPS.'});
    if (!limitIp('admin:'+req.user.id,'backup-auth',5,15*60000)) return res.status(429).json({error:'Muitas tentativas. Aguarde 15 minutos.'});
    const {password,backupPassword} = req.body || {};
    if (typeof password!=='string' || password.length>128 || typeof backupPassword!=='string' || backupPassword.length<16 || backupPassword.length>256 || password===backupPassword)
      return res.status(400).json({error:'Use a senha da conta e uma senha de backup diferente, com pelo menos 16 caracteres.'});
    if (!(await checkPw(password,req.user.pass_hash))) return res.status(403).json({error:'Senha da conta incorreta.'});
    if (backupBusy) return res.status(409).json({error:'Já existe um backup em andamento.'});
    backupBusy = true;
    try {
      const bytes = await createBackup(pool,backupPassword);
      const name = 'cine-sofa-' + new Date().toISOString().replace(/[:.]/g,'-') + '.csbackup';
      res.set({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'});
      res.send(bytes);
    } catch (_) { res.status(503).json({error:'Não consegui gerar a cópia. Tente novamente ou exporte pelo pg_dump.'}); }
    finally { backupBusy=false; }
  }));
  api.post('/register', wrap(async (req, res) => {
    if (!limitIp(req.ip, 'reg', 20, 3600000)) return res.status(429).json({ error: 'Muitas contas criadas por aqui. Tente mais tarde.' });
    const b = req.body || {}, username = String(b.username || '').trim(), email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return res.status(400).json({ error: 'Nome de usuário: 3 a 20 letras, números ou _.' });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'Email inválido.' });
    if (pw.length < 8 || pw.length > 128) return res.status(400).json({ error: 'A senha precisa ter de 8 a 128 caracteres.' });
    const dup = await q('SELECT username_lc FROM users WHERE username_lc = $1 OR email = $2', [username.toLowerCase(), email]);
    if (dup.rows.length) return res.status(409).json({ error: dup.rows[0].username_lc === username.toLowerCase() ? 'Esse nome de usuário já existe.' : 'Esse email já está cadastrado.' });
    const r = await q('INSERT INTO users(username, username_lc, email, pass_hash) VALUES($1, $2, $3, $4) RETURNING *', [username, username.toLowerCase(), email, await hashPw(pw)]);
    await startSession(req, res, r.rows[0].id);
    res.json({ user: pubUser(r.rows[0]) });
  }));
  // The existing per-IP limiter stays in place; normalized account keys also
  // stop distributed attempts independently of proxy-address configuration.
  const accountLoginLimit = rateLimit({
    windowMs: 15 * 60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: req => 'account:' + String((req.body || {}).login || '').trim().toLowerCase().slice(0, 254),
    skipSuccessfulRequests: true,
    message: { error: 'Muitas tentativas. Espere alguns minutos.' }
  });
  api.post('/login', accountLoginLimit, wrap(async (req, res) => {
    const b = req.body || {}, login = String(b.login || '').trim().toLowerCase().slice(0, 254), pw = String(b.password || '').slice(0, 128);
    if (!limitIp(req.ip, 'login', 30, 600000)) return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });
    const u = (await q('SELECT * FROM users WHERE username_lc = $1 OR email = $1', [login])).rows[0];
    const ok = await checkPw(pw, u ? u.pass_hash : DUMMY);
    if (!u || !ok) return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    await startSession(req, res, u.id);
    res.json({ user: pubUser(u) });
  }));
  api.post('/logout', wrap(async (req, res) => {
    if (req.user) await q('DELETE FROM sessions WHERE token_hash = $1', [sha(req.user.tok)]);
    clearCookie(res); res.json({ ok: true });
  }));
  api.get('/push/config', need, wrap(async(req,res)=>{
    if(!limitIp(req.ip,'push-config',30,60000))return res.sendStatus(429);
    const key=await push.keys();res.json({available:!!key,publicKey:key?.publicKey||null});
  }));
  api.post('/push/status',need,wrap(async(req,res)=>{
    if(!limitIp(req.ip,'push-status',30,60000))return res.sendStatus(429);
    const endpoint=req.body?.endpoint;
    if(typeof endpoint!=='string'||endpoint.length>2048)return res.status(400).json({active:false});
    const {rows}=await q('SELECT 1 FROM push_subscriptions WHERE endpoint=$1 AND session_hash=$2',[endpoint,sha(req.user.tok)]);
    res.json({active:!!rows.length});
  }));
  api.post('/push/subscribe',need,wrap(async(req,res)=>{
    if(!limitIp(req.ip,'push-subscribe',10,60000))return res.status(429).json({error:'Aguarde um pouco.'});
    if(!await push.subscribe(req.user,req.body))return res.status(400).json({error:'Não foi possível ativar os avisos neste navegador.'});
    res.json({ok:true});
  }));
  api.delete('/push/subscribe',need,wrap(async(req,res)=>{
    if(!limitIp(req.ip,'push-subscribe',10,60000))return res.sendStatus(429);
    await push.unsubscribe(req.user,req.body?.endpoint);res.json({ok:true});
  }));
  api.get('/me', need, wrap(async (req, res) => {
    res.json({ user: { ...pubUser(req.user), email: req.user.email, since: req.user.created_at }, stats: await stats(req.user.id, req.user.msg_count) });
  }));
  api.patch('/me', need, wrap(async (req, res) => {
    const b = req.body || {}, av = +b.avatar;
    if (!Number.isInteger(av) || av < 0 || av >= AVATARS.length) return res.status(400).json({ error: 'Avatar inválido.' });
    if(b.cover!==undefined&&!profileCovers.has(b.cover))return res.status(400).json({error:'Escolha uma capa disponível.'});
    const r = await q('UPDATE users SET bio = $1, status = $2, avatar = $3, share_profile = COALESCE($5, share_profile), profile_cover = COALESCE($6, profile_cover) WHERE id = $4 RETURNING *', [txt(b.bio, 160), txt(b.status, 40), String(av), req.user.id, typeof b.shareProfile === 'boolean' ? b.shareProfile : null,b.cover??null]);
    res.json({ user: pubUser(r.rows[0]) });
  }));
  api.put('/me/photo', need, wrap(async (req, res) => { // foto de perfil: JPEG pequeno (o navegador reduz para 128x128)
    if (!limitIp(req.ip, 'photo', 20, 600000)) return res.status(429).json({ error: 'Muitas trocas de foto. Tente mais tarde.' });
    const p = String((req.body || {}).photo || '');
    if (p) {
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(p), b = m && Buffer.from(m[1], 'base64');
      if (!b || p.length > 30000 || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return res.status(400).json({ error: 'Foto inválida. Use uma imagem JPG, PNG ou WebP.' });
    }
    const r = await q('UPDATE users SET photo = $1, photo_key = $2 WHERE id = $3 RETURNING *', [p, p ? crypto.randomBytes(16).toString('hex') : '', req.user.id]);
    res.json({ user: pubUser(r.rows[0]) });
  }));
  const stk = r => ({ key: r.key, url: '/sticker/' + r.key, mime: r.mime, size: r.size });
  api.get('/me/stickers', need, wrap(async (req, res) => {
    const r = await q('SELECT key, mime, size FROM stickers WHERE user_id = $1 ORDER BY id DESC', [req.user.id]);
    res.json({ stickers: r.rows.map(stk) });
  }));
  api.post('/me/stickers', need, wrap(async (req, res) => { // figurinha: GIF/PNG/JPEG/WebP ate 300 KB, maximo 30 por conta
    if (!limitIp(req.ip, 'sticker', 30, 600000)) return res.status(429).json({ error: 'Muitas figurinhas de uma vez. Tente mais tarde.' });
    const m = /^data:(image\/(?:gif|png|jpeg|webp));base64,([A-Za-z0-9+\/=]+)$/.exec(String((req.body || {}).data || ''));
    const b = m && Buffer.from(m[2], 'base64');
    const ok = b && b.length > 20 && b.length <= 307200 && (
      (m[1] === 'image/gif' && b.toString('latin1', 0, 4) === 'GIF8') ||
      (m[1] === 'image/png' && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') ||
      (m[1] === 'image/jpeg' && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ||
      (m[1] === 'image/webp' && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'));
    if (!ok) return res.status(400).json({ error: 'Imagem inválida ou maior que 300 KB.' });
    const n = await q('SELECT count(*)::int AS n FROM stickers WHERE user_id = $1', [req.user.id]);
    if (n.rows[0].n >= 30) return res.status(400).json({ error: 'Você já tem 30 figurinhas. Apague alguma para adicionar outra.' });
    const r = await q('INSERT INTO stickers (user_id, key, mime, size, data) VALUES ($1, $2, $3, $4, $5) RETURNING key, mime, size', [req.user.id, crypto.randomBytes(16).toString('hex'), m[1], b.length, b]);
    res.json({ sticker: stk(r.rows[0]) });
  }));
  api.delete('/me/stickers/:key', need, wrap(async (req, res) => {
    await q('DELETE FROM stickers WHERE key = $1 AND user_id = $2', [String(req.params.key).slice(0, 40), req.user.id]);
    res.json({ ok: true });
  }));
  api.get('/me/favorites', need, wrap(async (req, res) => {
    res.json({ rooms: (await q('SELECT room FROM favorites WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.user.id])).rows.map(x => x.room) });
  }));
  api.post('/me/favorites', need, wrap(async (req, res) => {
    const room = String((req.body || {}).code || '').toLowerCase();
    if (!ROOM.test(room)) return res.status(400).json({ error: 'Código de sala inválido.' });
    if ((await q('SELECT room FROM favorites WHERE user_id = $1', [req.user.id])).rows.length >= 100) return res.status(400).json({ error: 'Limite de 100 favoritas.' });
    await q('INSERT INTO favorites(user_id, room) VALUES($1, $2) ON CONFLICT DO NOTHING', [req.user.id, room]);
    res.json({ ok: true });
  }));
  api.delete('/me/favorites', need, wrap(async (req, res) => {
    await q('DELETE FROM favorites WHERE user_id = $1 AND room = $2', [req.user.id, String((req.body || {}).code || '').toLowerCase()]);
    res.json({ ok: true });
  }));
  api.get('/me/history', need, wrap(async (req, res) => {
    res.json({ items: (await q('SELECT room, joined_at, left_at FROM history WHERE user_id = $1 ORDER BY joined_at DESC LIMIT 50', [req.user.id])).rows });
  }));
  api.get('/me/diary',need,wrap(async(req,res)=>{
    const entries=(await q('SELECT id,title,day::text,kind,note FROM film_diary WHERE user_id=$1 ORDER BY day DESC,created_at DESC LIMIT 200',[req.user.id])).rows;
    res.json({entries});
  }));
  api.post('/me/diary',need,wrap(async(req,res)=>{
    if(!limitIp(req.ip,'diary-write',20,60000))return res.status(429).json({error:'Tente novamente em instantes.'});
    const title=txt(req.body?.title,100),note=txt(req.body?.note,500),day=req.body?.day,kind=req.body?.kind;
    const stamp=typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)?Date.parse(day+'T00:00:00Z'):NaN;
    if(!title||!['watched','release'].includes(kind)||!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==day||day<'1900-01-01'||day>'2100-12-31')return res.status(400).json({error:'Informe título, tipo e data válidos.'});
    const id=crypto.randomBytes(8).toString('hex');
    const result=await q('INSERT INTO film_diary(id,user_id,title,day,kind,note) SELECT $1,$2,$3,$4,$5,$6 WHERE (SELECT count(*) FROM film_diary WHERE user_id=$2)<200 RETURNING id',[id,req.user.id,title,day,kind,note]);
    if(!result.rows.length)return res.status(409).json({error:'Limite de 200 registros atingido.'});
    res.status(201).json({id});
  }));
  api.delete('/me/diary/:id',need,wrap(async(req,res)=>{
    if(!/^[a-f0-9]{16}$/.test(req.params.id))return res.sendStatus(404);
    const result=await q('DELETE FROM film_diary WHERE id=$1 AND user_id=$2 RETURNING id',[req.params.id,req.user.id]);
    if(!result.rows.length)return res.sendStatus(404);res.json({ok:true});
  }));
  api.get('/me/export', need, wrap(async (req, res) => { // direito de acesso aos dados (LGPD)
    const u = req.user, fav = (await q('SELECT room, created_at FROM favorites WHERE user_id = $1', [u.id])).rows;
    const his = (await q('SELECT room, joined_at, left_at FROM history WHERE user_id = $1 ORDER BY joined_at DESC LIMIT 5000', [u.id])).rows;
    const avs = (await q('SELECT m.title, m.year, r.stars, r.updated_at FROM ratings r JOIN movies m ON m.id = r.movie_id WHERE r.user_id = $1 ORDER BY r.updated_at DESC', [u.id])).rows;
    res.set('Content-Disposition', 'attachment; filename="cine-sofa-meus-dados.json"');
    const ami = (await q("SELECT x.username, f.status FROM friendships f JOIN users x ON x.id = CASE WHEN f.a = $1 THEN f.b ELSE f.a END WHERE f.a = $1 OR f.b = $1 ORDER BY x.username_lc", [u.id])).rows;
    const blk = (await q('SELECT x.username FROM blocks b JOIN users x ON x.id = b.blocked WHERE b.blocker = $1 ORDER BY x.username_lc', [u.id])).rows;
    const clubs=(await q("SELECT c.name, CASE WHEN c.owner_id=$1 THEN 'owner' ELSE m.status END AS role FROM clubs c LEFT JOIN club_members m ON m.club_id=c.id AND m.user_id=$1 WHERE c.owner_id=$1 OR m.user_id=$1",[u.id])).rows;
    const programacao=(await q('SELECT s.title,s.description,s.starts_at,c.name AS club FROM club_sessions s JOIN clubs c ON c.id=s.club_id WHERE c.owner_id=$1 ORDER BY s.starts_at DESC',[u.id])).rows;
    const presencas=(await q('SELECT s.title,s.starts_at,c.name AS club FROM club_session_rsvps r JOIN club_sessions s ON s.id=r.session_id JOIN clubs c ON c.id=s.club_id WHERE r.user_id=$1 AND (c.owner_id=$1 OR EXISTS(SELECT 1 FROM club_members m WHERE m.club_id=c.id AND m.user_id=$1 AND m.status=\'accepted\'))',[u.id])).rows;
    const diario=(await q('SELECT title,day::text,kind,note FROM film_diary WHERE user_id=$1',[u.id])).rows;
    const mural=(await q('SELECT p.body,p.created_at,c.name AS club FROM club_posts p JOIN clubs c ON c.id=p.club_id WHERE p.user_id=$1',[u.id])).rows;
    const subscriptionCount=(await q('SELECT count(*)::int AS n FROM push_subscriptions WHERE user_id=$1',[u.id])).rows[0]?.n||0;
    res.json({ avisos_push_dispositivos:subscriptionCount,diario,mural,programacao, presencas, clubes:clubs, conta: { usuario: u.username, email: u.email, avatar: AVATARS[+u.avatar] || AVATARS[0], bio: u.bio, status: u.status, foto_perfil: u.photo || null, compartilhar_perfil: !!u.share_profile, capa_perfil:profileCover(u.profile_cover), mensagens_enviadas: u.msg_count, criada_em: u.created_at }, favoritas: fav, historico: his, avaliacoes: avs, bloqueados: blk.map(x => x.username), amigos: ami.map(x => ({ usuario: x.username, situacao: x.status === 'accepted' ? 'amigo' : 'pedido pendente' })) });
  }));
  api.delete('/me', need, wrap(async (req, res) => { // exclusao da conta (LGPD)
    if (!limitIp(req.ip, 'del', 5, 600000)) return res.status(429).json({ error: 'Muitas tentativas. Espere alguns minutos.' });
    if (!(await checkPw(String((req.body || {}).password || '').slice(0, 128), req.user.pass_hash))) return res.status(401).json({ error: 'Senha incorreta.' });
    for (const t of ['sessions', 'favorites', 'history', 'stickers', 'ratings']) await q('DELETE FROM ' + t + ' WHERE user_id = $1', [req.user.id]);
    const owned=(await q('SELECT id FROM clubs WHERE owner_id=$1',[req.user.id])).rows;
    await q('DELETE FROM users WHERE id = $1', [req.user.id]);
    for(const c of owned)closeClubRoom(c.id);
    for(const socket of sockOf(req.user.id))if(/^clb-[0-9a-f]{16}$/.test(socket.room||''))socket.disconnect(true);
    clearCookie(res); res.json({ ok: true });
  }));
  /* ---------- ranking global de filmes (dados e capas: OMDb) ---------- */
  async function omdb(params) {
    const u = new URL('https://www.omdbapi.com/');
    Object.entries(params).forEach(([k, val]) => u.searchParams.set(k, val));
    u.searchParams.set('apikey', process.env.OMDB_KEY);
    const r = await fetch(u.toString(), { signal: AbortSignal.timeout(6000) });
    if (!r.ok) { const e = new Error('omdb ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  const omdbOn = () => !!process.env.OMDB_KEY;
  const imdbNum = x => { const m = /^tt(\d{1,9})$/.exec(String(x || '')); return m ? Number(m[1]) : 0; };
  const POSTER_RE = /^https:\/\/m\.media-amazon\.com\/images\/M\/([\w@.,%-]{5,200})$/;
  // Bound and coalesce the new catalog requests to protect the configured OMDb quota.
  const movieCache = new Map(), moviePending = new Map(), knownMoviePosters = new Map();
  let catalogDay='', catalogCalls=0;
  async function cachedOmdb(params) {
    const key=JSON.stringify(params), cached=movieCache.get(key);
    const ttl=params.i&&cached?.data.Response==='True'?7*86400e3:6*3600e3;
    if (cached && Date.now()-cached.at<ttl) return cached.data;
    if (moviePending.has(key)) return moviePending.get(key);
    const day=new Date().toISOString().slice(0,10); if(day!==catalogDay){catalogDay=day;catalogCalls=0;}
    if(catalogCalls>=250 || moviePending.size>=20){if(cached?.data.Response==='True')return cached.data;throw new Error('Catálogo temporariamente ocupado.');}
    catalogCalls++;
    const promise = omdb(params).then(data=>{
      if(data.Response==='True' || /not found/i.test(String(data.Error))){
        if(movieCache.size>=500&&!movieCache.has(key)) movieCache.delete(movieCache.keys().next().value);
        movieCache.set(key,{at:Date.now(),data});
      }
      return data;
    }).finally(()=>moviePending.delete(key));
    moviePending.set(key,promise); return promise;
  }
  const CATALOG = [[133093,'Matrix'],[1375666,'A Origem'],[816692,'Interestelar'],[468569,'Batman: O Cavaleiro das Trevas'],[6751668,'Parasita'],[15398776,'Oppenheimer'],[4633694,'Homem-Aranha no Aranhaverso'],[245429,'A Viagem de Chihiro']];
  async function catalogDetails(id,localized=false) {
    const imdbId='tt'+String(id).padStart(7,'0');
    const j=await cachedOmdb({i:imdbId,plot:'short'});
    if(j.Response!=='True' || imdbNum(j.imdbID)!==id || !j.Title) throw new Error('Filme não encontrado.');
    const field=(v,n)=>v && v!=='N/A'?txt(v,n):'';
    const type=j.Type==='series'?'series':'movie';
    const translated=localized ? await integrations.localizedDetails(imdbId,type).catch(()=>null) : null;
    return {...movieOut(j),type,plot:field(j.Plot,650),genre:field(j.Genre,100),runtime:field(j.Runtime,30),director:field(j.Director,120),actors:field(j.Actors,140),imdb:field(j.imdbRating,10),...translated};
  }
  const movieOut = m => {
    const id=imdbNum(m.imdbID), p=POSTER_RE.exec(String(m.Poster || ''));
    // Search and details sometimes disagree. Reuse a valid poster already seen for this exact IMDb ID.
    if(id&&p){if(knownMoviePosters.size>=600&&!knownMoviePosters.has(id))knownMoviePosters.delete(knownMoviePosters.keys().next().value);knownMoviePosters.set(id,p[1]);}
    return {id,title:txt(m.Title,150),year:/^\d{4}/.test(m.Year||'')?String(m.Year).slice(0,4):'',poster:p?p[1]:knownMoviePosters.get(id)||null};
  };
  /* ---------- sessoes marcadas: evento com link, contagem e confirmacao de presenca ---------- */
  const evOut = (e, tok, user) => ({ id: e.id, title: e.title, room: e.room, at: e.at, by: e.by, canDiscord:!!(tok && tok===e.creator && !e.discordSent), canLinkDiscord:!!(tok && tok===e.creator && !e.discordEvent && e.at>Date.now()), canScheduleDiscord:!!(tok && tok===e.creator && isAdmin(user) && !e.discordEvent && integrations.configuration().discordScheduled), discordEvent:e.discordEvent || null, going: Object.values(e.rsvp).filter(r => r.y).map(r => r.n), me: !!(tok && e.rsvp[tok] && e.rsvp[tok].y) });
  const evSave = e => { if (pool && dbOk) pool.query('INSERT INTO events(id, data, start_at) VALUES($1, $2::jsonb, to_timestamp($3 / 1000.0)) ON CONFLICT (id) DO UPDATE SET data = $2::jsonb', [e.id, JSON.stringify(e), e.at]).catch(() => {}); };
  const TOK = /^[a-z0-9]{12,40}$/i, EVID = /^[a-z0-9]{6,12}$/;
  if (pool) ready.then(async () => { if (!dbOk) return; try { const r = await pool.query("SELECT data FROM events WHERE start_at > now() - interval '1 day'"); for (const row of (r && r.rows) || []) if (row.data && EVID.test(row.data.id || '')) events.set(row.data.id, row.data); } catch (e) {} });
  setInterval(() => { const lim = Date.now() - 24 * 3600 * 1000; for (const [id, e] of events) if (e.at < lim) events.delete(id); if (pool && dbOk) pool.query("DELETE FROM events WHERE start_at < now() - interval '1 day'").catch(() => {}); }, 3600 * 1000).unref();
  api.post('/events', (req, res) => {
    if (!limitIp(req.ip, 'evnew', 10, 3600 * 1000)) return res.status(429).json({ error: 'Muitas sessões criadas. Tente mais tarde.' });
    const b = req.body || {}, title = txt(b.title, 60), by = txt(b.name, 24), at = Number(b.at), tok = String(b.tok || '');
    const room = String(b.room || '').toLowerCase();
    if (!title) return res.status(400).json({ error: 'Dê um nome para a sessão.' });
    if (!by) return res.status(400).json({ error: 'Diga seu nome.' });
    if (!/^[a-z0-9_-]{1,30}$/.test(room)) return res.status(400).json({ error: 'Código de sala inválido (use letras, números, - ou _).' });
    if (!Number.isFinite(at) || at < Date.now() - 5 * 60 * 1000 || at > Date.now() + 60 * 24 * 3600 * 1000) return res.status(400).json({ error: 'Escolha uma data futura (até 60 dias).' });
    if (!TOK.test(tok)) return res.status(400).json({ error: 'Pedido inválido.' });
    if (events.size >= 3000) return res.status(503).json({ error: 'Muitas sessões agora. Tente mais tarde.' });
    let id; do { id = crypto.randomBytes(5).toString('hex').slice(0, 8); } while (events.has(id));
    const e = { id, title, room, at: Math.round(at), by, creator:tok, rsvp: { [tok]: { n: by, y: true } } };
    events.set(id, e); evSave(e); res.json({ event: evOut(e, tok, req.user) });
  });
  api.get('/events/:id', (req, res) => {
    if (!limitIp(req.ip, 'evget', 120, 60000)) return res.status(429).json({ error: 'Calma, tente em instantes.' });
    const e = EVID.test(req.params.id) && events.get(req.params.id);
    if (!e) return res.status(404).json({ error: 'Sessão não encontrada ou já passou.' });
    res.json({ event: evOut(e, String(req.query.tok || ''), req.user) });
  });
  const discordSending = new Set();
  api.post('/events/:id/discord', integrationRoutes.respond(async req=>{
    integrationRate(req,'discord',6);
    const e = EVID.test(req.params.id) && events.get(req.params.id);
    if (!e?.creator || e.creator!==req.body?.tok) throw integrationRoutes.error(403,'Só quem criou a sessão pode enviar o convite.');
    if (e.discordSent || discordSending.has(e.id)) throw integrationRoutes.error(409,'O convite já foi enviado ou está sendo enviado.');
    const webhook = req.body?.webhook || (isAdmin(req.user) ? undefined : '');
    const base = integrations.https(process.env.RENDER_EXTERNAL_URL) || new URL('https://cine-sofa.onrender.com');
    const link = new URL('/?evento=' + e.id,base).href;
    discordSending.add(e.id);
    try {
      await integrations.postInvite({title:e.title,at:e.at,link,webhook});
      e.discordSent = true;
      evSave(e);
      return {ok:true};
    } finally { discordSending.delete(e.id); }
  }));
  api.post('/events/:id/discord-event', integrationRoutes.respond(async req=>{
    integrationRate(req,'discord-event',6);
    const e=EVID.test(req.params.id) && events.get(req.params.id);
    if (!e?.creator || e.creator!==req.body?.tok)
      throw integrationRoutes.error(403,'Só quem criou a sessão pode vinculá-la ao Discord.');
    if (e.discordEvent) return {url:e.discordEvent};
    if (discordSending.has(e.id)) throw integrationRoutes.error(409,'Já existe uma publicação em andamento.');
    if (e.at <= Date.now()) throw integrationRoutes.error(400,'Escolha uma sessão futura.');
    if (req.body?.url !== undefined) {
      const url=typeof req.body.url==='string' && req.body.url.trim();
      if (!url || !/^https:\/\/discord\.com\/events\/\d{17,22}\/\d{17,22}\/?$/.test(url))
        throw integrationRoutes.error(400,'Cole um link de evento do Discord.');
      e.discordEvent=url;
      evSave(e);
      return {url};
    }
    if (!isAdmin(req.user)) throw integrationRoutes.error(403,'A publicação pelo bot exige uma conta de administrador.');
    const base=integrations.https(process.env.RENDER_EXTERNAL_URL) || new URL('https://cine-sofa.onrender.com');
    const link=new URL('/?evento='+e.id,base).href;
    discordSending.add(e.id);
    try {
      e.discordEvent=await integrations.createDiscordEvent({title:e.title,at:e.at,link});
      evSave(e);
      return {url:e.discordEvent};
    } finally { discordSending.delete(e.id); }
  }));
  api.put('/events/:id/rsvp', (req, res) => {
    if (!limitIp(req.ip, 'evrsvp', 60, 60000)) return res.status(429).json({ error: 'Calma, tente em instantes.' });
    const e = EVID.test(req.params.id) && events.get(req.params.id), b = req.body || {}, tok = String(b.tok || ''), n = txt(b.name, 24);
    if (!e) return res.status(404).json({ error: 'Sessão não encontrada ou já passou.' });
    if (!TOK.test(tok)) return res.status(400).json({ error: 'Pedido inválido.' });
    if (b.yes && !n) return res.status(400).json({ error: 'Diga seu nome para confirmar.' });
    if (!e.rsvp[tok] && Object.keys(e.rsvp).length >= 60) return res.status(400).json({ error: 'A lista de presença está cheia.' });
    if (b.yes) e.rsvp[tok] = { n, y: true }; else delete e.rsvp[tok];
    evSave(e); res.json({ event: evOut(e, tok, req.user) });
  });

  /* ---------- mural de capas da tela inicial (fica em cache; 1 consulta por filme, uma vez por dia) ---------- */
  const WALL = [[133093, 'Matrix'], [1375666, 'A Origem'], [111161, 'Um Sonho de Liberdade'], [68646, 'O Poderoso Chefão'], [468569, 'Batman: O Cavaleiro das Trevas'], [110912, 'Pulp Fiction'], [137523, 'Clube da Luta'], [109830, 'Forrest Gump'], [120737, 'O Senhor dos Anéis'], [167260, 'O Retorno do Rei'], [816692, 'Interestelar'], [114369, 'Seven'], [102926, 'O Silêncio dos Inocentes'], [76759, 'Star Wars'], [88763, 'De Volta para o Futuro'], [82971, 'Os Caçadores da Arca Perdida'], [120338, 'Titanic'], [245429, 'A Viagem de Chihiro'], [114709, 'Toy Story'], [126029, 'Shrek'], [266543, 'Procurando Nemo'], [910970, 'WALL·E'], [1049413, 'Up'], [2096673, 'Divertida Mente'], [2380307, 'Viva: A Vida é uma Festa'], [848228, 'Os Vingadores'], [4154796, 'Vingadores: Ultimato'], [499549, 'Avatar'], [107290, 'Jurassic Park'], [172495, 'Gladiador'], [6751668, 'Parasita'], [7286456, 'Coringa'], [1392190, 'Mad Max: Estrada da Fúria'], [2582802, 'Whiplash'], [3783958, 'La La Land'], [5052448, 'Corra!'], [15398776, 'Oppenheimer'], [1517268, 'Barbie'], [1160419, 'Duna'], [4633694, 'Homem-Aranha no Aranhaverso'], [110357, 'O Rei Leão'], [2294629, 'Frozen'], [241527, 'Harry Potter'], [99785, 'Esqueceram de Mim'], [382932, 'Ratatouille'], [317705, 'Os Incríveis'], [198781, 'Monstros S.A.'], [78748, 'Alien'], [103064, 'O Exterminador do Futuro 2'], [83658, 'Blade Runner'], [99685, 'Os Bons Companheiros'], [54215, 'Psicose'], [73195, 'Tubarão'], [83866, 'E.T.'], [34583, 'Casablanca'], [317248, 'Cidade de Deus'], [120324, 'Central do Brasil'], [861739, 'Tropa de Elite'], [1323594, 'Meu Malvado Favorito'], [441773, 'Kung Fu Panda'], [892769, 'Como Treinar o seu Dragão'], [1745960, 'Top Gun: Maverick'], [2911666, 'John Wick'], [8946378, 'Entre Facas e Segredos'], [6710474, 'Tudo em Todo Lugar'], [1798709, 'Ela'], [211915, 'O Fabuloso Destino de Amélie Poulain'], [1454468, 'Gravidade'], [482571, 'O Grande Truque'], [209144, 'Amnésia'], [1853728, 'Django Livre'], [361748, 'Bastardos Inglórios'], [266697, 'Kill Bill']];
  const wallPosters = new Map(); let wallAt = 0, wallBusy = false, wallWarned = false;
  async function wallFill() {
    wallBusy = true; wallWarned = false;
    try {
      const todo = WALL.filter(([id]) => !wallPosters.has(id));
      for (let i = 0; i < todo.length; i += 5) await Promise.all(todo.slice(i, i + 5).map(async ([id]) => {
        try { const j = await omdb({ i: 'tt' + String(id).padStart(7, '0') }); if (j.Response !== 'True') { if (!wallWarned) { wallWarned = true; console.error('OMDb (mural):', j.Error || 'resposta sem filme'); } return; } const m = POSTER_RE.exec(String(j.Poster || '')); wallPosters.set(id, m ? m[1] : ''); } catch (e) { if (!wallWarned) { wallWarned = true; console.error('OMDb (mural) falhou:', e.message, '- confira a variavel OMDB_KEY e se a chave foi ativada pelo e-mail'); } }
      }));
    } finally { wallBusy = false; wallAt = Date.now(); }
  }
  api.get('/wall', (req, res) => {
    if (!limitIp(req.ip, 'wall', 60, 60000)) return res.status(429).json({ items: [] });
    const full = WALL.every(([id]) => wallPosters.has(id));
    if (omdbOn() && !wallBusy && Date.now() - wallAt > (full ? 24 * 3600 * 1000 : wallPosters.size ? 10 * 60 * 1000 : 45 * 1000)) { if (full) wallPosters.clear(); wallFill().catch(() => {}); }
    res.set('Cache-Control', 'public, max-age=60').json({ items: WALL.map(([id, t]) => ({ t, p: wallPosters.get(id) || null })) });
  });

  let topCache = null;
  api.put('/ratings', need, wrap(async (req, res) => {
    if (!limitIp(req.ip, 'rate', 60, 60000)) return res.status(429).json({ error: 'Muitas notas de uma vez. Espere um pouco.' });
    const id = Number((req.body || {}).movie), stars = Number((req.body || {}).stars);
    if (!Number.isInteger(id) || id < 1 || id > 1e9 || !Number.isInteger(stars) || stars < 0 || stars > 5) return res.status(400).json({ error: 'Nota inválida.' });
    if (stars === 0) { await q('DELETE FROM ratings WHERE user_id = $1 AND movie_id = $2', [req.user.id, id]); topCache = null; return res.json({ ok: true }); }
    if (!(await q('SELECT 1 FROM movies WHERE id = $1', [id])).rows[0]) { // o titulo vem do OMDb, nunca do navegador (ninguem inventa filme)
      if (!omdbOn()) return res.status(503).json({ error: 'As notas ainda não foram configuradas pelo dono do site.' });
      let o; try { const j = await omdb({ i: 'tt' + String(id).padStart(7, '0') }); if (j.Response !== 'True') return res.status(404).json({ error: 'Filme não encontrado.' }); o = movieOut(j); } catch (e) { return res.status(502).json({ error: 'Não consegui confirmar o filme agora. Tente de novo.' }); }
      if (!o.title || o.id !== id) return res.status(404).json({ error: 'Filme não encontrado.' });
      await q('INSERT INTO movies(id, title, year, poster) VALUES($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING', [o.id, o.title, o.year, o.poster]);
    }
    await q('INSERT INTO ratings(user_id, movie_id, stars) VALUES($1, $2, $3) ON CONFLICT (user_id, movie_id) DO UPDATE SET stars = $3, updated_at = now()', [req.user.id, id, stars]);
    topCache = null; res.json({ ok: true });
  }));
  api.get('/ratings/mine', need, wrap(async (req, res) => {
    const r = await q('SELECT m.id, m.title, m.year, m.poster, r.stars FROM ratings r JOIN movies m ON m.id = r.movie_id WHERE r.user_id = $1 ORDER BY r.updated_at DESC LIMIT 200', [req.user.id]);
    res.json({ movies: r.rows });
  }));
  api.get('/ratings/top', wrap(async (req, res) => { // media ponderada: filme com 1 voto so nao passa na frente de um com muitos
    if (topCache && Date.now() - topCache.t < 60000) return res.json({ movies: topCache.rows });
    const r = await q(`WITH s AS (SELECT movie_id, AVG(stars)::float AS avg, COUNT(*)::int AS n FROM ratings GROUP BY movie_id), g AS (SELECT COALESCE(AVG(stars), 3.5)::float AS c FROM ratings)
      SELECT m.id, m.title, m.year, m.poster, ROUND(s.avg::numeric, 1)::float AS avg, s.n FROM s JOIN movies m ON m.id = s.movie_id, g
      ORDER BY ((s.n::float / (s.n + 3)) * s.avg + (3.0 / (s.n + 3)) * g.c) DESC, s.n DESC LIMIT 20`);
    topCache = { t: Date.now(), rows: r.rows }; res.json({ movies: r.rows });
  }));
  /* ---------- amigos: pedidos, lista com online e convite para a sala ---------- */
  const presence = new Map(); // id da conta -> sockets conectados (em qualquer tela do site)
  const sockOf = uid => [...(presence.get(uid) || [])];
  const notify = (uid, ev, d) => {
    const sockets=sockOf(uid);sockets.forEach(k=>k.emit(ev,d));
    const kind=({'friend-req':'friend','club-invite':'club'})[ev];if(kind&&!sockets.length)void push.send(uid,kind);
  };
  const pair = (x, y) => (x < y ? [x, y] : [y, x]);
  const FRIEND_MAX = 100, UNAME = /^[a-zA-Z0-9_]{3,20}$/;
  const frOut = (u, extra) => ({ username: u.username, avatar: AVATARS[+u.avatar] || AVATARS[0], photo: photoUrl(u), ...extra });
  api.get('/friends', need, wrap(async (req, res) => {
    const me = req.user.id;
    const r = await q('SELECT f.requester, f.status, u.id, u.username, u.avatar, u.photo_key, u.invisible, EXISTS(SELECT 1 FROM push_subscriptions p JOIN sessions ps ON ps.token_hash=p.session_hash WHERE p.user_id=u.id AND ps.expires_at>now()) AS push_available FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = $1 THEN f.b ELSE f.a END WHERE f.a = $1 OR f.b = $1 ORDER BY u.username_lc', [me]);
    const friends = [], incoming = [], outgoing = [];
    for (const x of r.rows) {
      if (x.status === 'accepted') {
        const ss = x.invisible ? [] : sockOf(x.id), inRoom = ss.find(k => k.room && rooms[k.room] && !rooms[k.room].club);
        friends.push(frOut(x, { online: ss.length > 0, room: inRoom ? inRoom.room : null, pushAvailable:!x.invisible&&!!x.push_available }));
      } else if (+x.requester === me) outgoing.push(frOut(x));
      else incoming.push(frOut(x));
    }
    friends.sort((x, y) => (y.online - x.online) || (!!y.room - !!x.room));
    const bl = (await q('SELECT u.username, u.avatar, u.photo_key FROM blocks b JOIN users u ON u.id = b.blocked WHERE b.blocker = $1 ORDER BY u.username_lc', [me])).rows.map(u => frOut(u));
    res.json({ friends, incoming, outgoing, blocked: bl, invisible: !!req.user.invisible });
  }));
  // Apenas amizades aceitas podem consultar um perfil compartilhado por escolha explícita.
  const clubId=v=>typeof v==='string'&&/^[0-9a-f]{16}$/.test(v)?v:null;
  const clubRoom=id=>'clb-'+id;
  const clubCovers=new Set(['cinema','noir','retro','cosmos']);
  async function clubAccess(id,uid) {
    if(!clubId(id)||!uid)return null;
    return (await q(`SELECT c.id,c.owner_id,c.name,c.description,c.room_info,c.is_public,c.cover,u.username AS owner,
      CASE WHEN c.owner_id=$2 THEN 'owner' ELSE m.status END AS role
      FROM clubs c JOIN users u ON u.id=c.owner_id
      LEFT JOIN club_members m ON m.club_id=c.id AND m.user_id=$2
      WHERE c.id=$1 AND (c.owner_id=$2 OR m.user_id=$2)`,[id,uid])).rows[0]||null;
  }
  function closeClubRoom(id,uid){
    for(const sid of [...(io.sockets.adapter.rooms.get(clubRoom(id))||[])]){
      const socket=io.sockets.sockets.get(sid);
      if(socket&&(!uid||socket.user?.id===uid)){socket.emit('club-access-ended');socket.disconnect(true);}
    }
    if(!uid){delete rooms[clubRoom(id)];dropSnap(clubRoom(id));}
  }
  const clubMissing=res=>res.status(404).json({error:'Clube não encontrado ou acesso indisponível.'});
  const clubRate=(req,res,next)=>limitIp(req.ip,'club_'+req.method,req.method==='GET'?60:20,60000)?next():res.status(429).json({error:'Aguarde antes de tentar novamente.'});
  api.use('/clubs',need,clubRate);
  api.get('/clubs',wrap(async(req,res)=>{
    const rows=(await q(`SELECT c.id,c.name,c.description,c.is_public,c.cover,u.username AS owner,
      CASE WHEN c.owner_id=$1 THEN 'owner' ELSE m.status END AS role,
      (1+(SELECT count(*)::int FROM club_members x WHERE x.club_id=c.id AND x.status='accepted')) AS member_count
      FROM clubs c JOIN users u ON u.id=c.owner_id
      LEFT JOIN club_members m ON m.club_id=c.id AND m.user_id=$1
      WHERE c.owner_id=$1 OR m.user_id=$1 ORDER BY c.created_at DESC LIMIT 100`,[req.user.id])).rows;
    res.json({clubs:rows.map(c=>({...c,...(c.role==='invited'?{}:{room:clubRoom(c.id)})}))});
  }));
  api.post('/clubs',wrap(async(req,res)=>{
    const name=txt(req.body?.name,48),description=txt(req.body?.description,180),id=crypto.randomBytes(8).toString('hex');
    if(name.length<3)return res.status(400).json({error:'Digite um nome com pelo menos 3 caracteres.'});
    const result=await q(`INSERT INTO clubs(id,owner_id,name,description,is_public,cover)
      SELECT $1,$2,$3,$4,$5,$6 WHERE (SELECT count(*) FROM clubs WHERE owner_id=$2)<10 RETURNING id`,[id,req.user.id,name,description,req.body?.visibility==='public',clubCovers.has(req.body?.cover)?req.body.cover:'cinema']);
    if(!result.rows.length)return res.status(409).json({error:'Limite de 10 clubes criados.'});
    res.status(201).json({id,room:clubRoom(id)});
  }));
  api.get('/clubs/discover',wrap(async(req,res)=>{
    const rows=(await q(`SELECT c.id,c.name,c.description,c.cover,u.username AS owner,
      (1+(SELECT count(*)::int FROM club_members x WHERE x.club_id=c.id AND x.status='accepted')) AS member_count
      FROM clubs c JOIN users u ON u.id=c.owner_id
      WHERE c.is_public AND c.owner_id<>$1 AND NOT EXISTS(SELECT 1 FROM club_members m WHERE m.club_id=c.id AND m.user_id=$1)
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker=$1 AND b.blocked=c.owner_id) OR (b.blocker=c.owner_id AND b.blocked=$1))
      ORDER BY c.created_at DESC LIMIT 50`,[req.user.id])).rows;
    res.json({clubs:rows});
  }));
  api.post('/clubs/:id/join',wrap(async(req,res)=>{
    const id=clubId(req.params.id);if(!id)return clubMissing(res);
    const result=await q(`INSERT INTO club_members(club_id,user_id,status)
      SELECT c.id,$2,'accepted' FROM clubs c WHERE c.id=$1 AND c.is_public AND c.owner_id<>$2
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker=$2 AND b.blocked=c.owner_id) OR (b.blocker=c.owner_id AND b.blocked=$2))
      AND (SELECT count(*) FROM club_members WHERE club_id=c.id)<30 AND (SELECT count(*) FROM club_members WHERE user_id=$2)<30
      ON CONFLICT DO NOTHING RETURNING club_id`,[id,req.user.id]);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  api.patch('/clubs/:id',wrap(async(req,res)=>{
    const id=clubId(req.params.id),visibility=req.body?.visibility;
    if(!id||!['public','private'].includes(visibility))return res.status(400).json({error:'Visibilidade inválida.'});
    const result=await q('UPDATE clubs SET is_public=$3 WHERE id=$1 AND owner_id=$2 RETURNING id',[id,req.user.id,visibility==='public']);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  api.patch('/clubs/:id/cover',wrap(async(req,res)=>{
    const id=clubId(req.params.id),cover=req.body?.cover;
    if(!id||!clubCovers.has(cover))return res.status(400).json({error:'Escolha uma capa disponível.'});
    const result=await q('UPDATE clubs SET cover=$3 WHERE id=$1 AND owner_id=$2 RETURNING id',[id,req.user.id,cover]);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  // A programação é privada aos integrantes, inclusive em clubes públicos.
  api.get('/clubs/sessions',wrap(async(req,res)=>{
    const rows=(await q(`SELECT s.id,s.club_id,s.title,s.description,s.starts_at,c.name AS club_name,c.cover,
      CASE WHEN c.owner_id=$1 THEN 'owner' ELSE 'accepted' END AS role,
      EXISTS(SELECT 1 FROM club_session_rsvps r WHERE r.session_id=s.id AND r.user_id=$1) AS attending,
      (SELECT count(*)::int FROM club_session_rsvps r WHERE r.session_id=s.id AND
        (r.user_id=c.owner_id OR EXISTS(SELECT 1 FROM club_members x WHERE x.club_id=c.id AND x.user_id=r.user_id AND x.status='accepted'))) AS attendee_count
      FROM club_sessions s JOIN clubs c ON c.id=s.club_id LEFT JOIN club_members m ON m.club_id=c.id AND m.user_id=$1
      WHERE (c.owner_id=$1 OR m.status='accepted') AND s.starts_at>=now()-interval '1 hour'
      ORDER BY s.starts_at,s.id LIMIT 800`,[req.user.id])).rows;
    res.json({sessions:rows});
  }));
  api.post('/clubs/:id/sessions',wrap(async(req,res)=>{
    const id=clubId(req.params.id);
    if(!id)return clubMissing(res);
    const c=await clubAccess(id,req.user.id);if(!c||c.role!=='owner')return clubMissing(res);
    const title=txt(req.body?.title,80),description=txt(req.body?.description,180),raw=req.body?.starts_at;
    const starts=typeof raw==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(raw)?Date.parse(raw):NaN;
    if(title.length<3||!Number.isFinite(starts)||starts<=Date.now()||starts>Date.now()+365*86400000)
      return res.status(400).json({error:'Digite um título e escolha um horário futuro nos próximos 365 dias.'});
    const sid=crypto.randomBytes(8).toString('hex');
    const result=await q(`INSERT INTO club_sessions(id,club_id,title,description,starts_at)
      SELECT $1,c.id,$4,$5,$6 FROM clubs c WHERE c.id=$2 AND c.owner_id=$3
      AND (SELECT count(*) FROM club_sessions s WHERE s.club_id=c.id AND s.starts_at>=now()-interval '1 hour')<20 RETURNING id`,
      [sid,id,req.user.id,title,description,new Date(starts).toISOString()]);
    if(!result.rows.length)return res.status(409).json({error:'Limite de 20 sessões próximas por clube.'});
    res.status(201).json({id:sid});
    // Announce newly scheduled sessions to members who opted into push.
    void q("SELECT user_id FROM club_members WHERE club_id=$1 AND status='accepted' LIMIT 30",[id]).then(async({rows})=>{for(const m of rows)if(m.user_id!==req.user.id)await push.send(m.user_id,'session');}).catch(()=>{});
  }));
  api.put('/clubs/:id/sessions/:sid/rsvp',wrap(async(req,res)=>{
    const id=clubId(req.params.id),sid=clubId(req.params.sid),attending=req.body?.attending;
    if(!id||!sid)return clubMissing(res);
    if(typeof attending!=='boolean')return res.status(400).json({error:'Confirmação inválida.'});
    const access=(await q(`SELECT s.id FROM club_sessions s JOIN clubs c ON s.club_id=c.id
      WHERE s.id=$1 AND c.id=$2 AND s.starts_at>=now()-interval '1 hour'
      AND (c.owner_id=$3 OR EXISTS(SELECT 1 FROM club_members m WHERE m.club_id=c.id AND m.user_id=$3 AND m.status='accepted'))`,[sid,id,req.user.id])).rows;
    if(!access.length)return clubMissing(res);
    if(attending)await q('INSERT INTO club_session_rsvps(session_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[sid,req.user.id]);
    else await q('DELETE FROM club_session_rsvps WHERE session_id=$1 AND user_id=$2',[sid,req.user.id]);
    res.json({ok:true});
  }));
  api.delete('/clubs/:id/sessions/:sid',wrap(async(req,res)=>{
    const id=clubId(req.params.id),sid=clubId(req.params.sid);if(!id||!sid)return clubMissing(res);
    const result=await q('DELETE FROM club_sessions s USING clubs c WHERE s.id=$1 AND c.id=$2 AND s.club_id=c.id AND c.owner_id=$3 RETURNING s.id',[sid,id,req.user.id]);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  api.get('/clubs/:id/posts',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role==='invited')return clubMissing(res);
    const posts=(await q('SELECT p.id,p.body,p.created_at,u.username,p.user_id=$2 AS mine FROM club_posts p JOIN users u ON u.id=p.user_id WHERE p.club_id=$1 ORDER BY p.created_at DESC LIMIT 50',[c.id,req.user.id])).rows;
    res.json({posts,owner:c.role==='owner'});
  }));
  api.post('/clubs/:id/posts',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role==='invited')return clubMissing(res);
    const body=txt(req.body?.body,500);if(!body)return res.status(400).json({error:'Escreva uma mensagem.'});
    const id=crypto.randomBytes(8).toString('hex');
    const result=await q('INSERT INTO club_posts(id,club_id,user_id,body) SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM club_posts WHERE club_id=$2)<200 RETURNING id',[id,c.id,req.user.id,body]);
    if(!result.rows.length)return res.status(409).json({error:'Mural cheio. Exclua uma publicação antiga.'});
    res.status(201).json({id});
  }));
  api.delete('/clubs/:id/posts/:pid',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role==='invited'||!clubId(req.params.pid))return clubMissing(res);
    const result=await q('DELETE FROM club_posts WHERE id=$1 AND club_id=$2 AND (user_id=$3 OR $4) RETURNING id',[req.params.pid,c.id,req.user.id,c.role==='owner']);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  api.get('/clubs/:id',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role==='invited')return clubMissing(res);
    const members=(await q(`SELECT u.username,u.avatar,u.photo_key,m.status FROM club_members m JOIN users u ON u.id=m.user_id WHERE m.club_id=$1 AND (m.status='accepted' OR $2) ORDER BY u.username_lc`,[c.id,c.role==='owner'])).rows;
    res.json({club:{id:c.id,name:c.name,description:c.description,owner:c.owner,role:c.role,is_public:!!c.is_public,cover:clubCovers.has(c.cover)?c.cover:'cinema',room:clubRoom(c.id)},members:members.map(m=>frOut(m,{status:m.status}))});
  }));
  api.post('/clubs/:id/invite',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role!=='owner')return clubMissing(res);
    const username=txt(req.body?.username,20);
    if(!UNAME.test(username))return res.status(400).json({error:'Informe o nome de usuário do amigo.'});
    const result=await q(`INSERT INTO club_members(club_id,user_id,status)
      SELECT $1,u.id,'invited' FROM users u JOIN friendships f ON f.a=LEAST(u.id,$2) AND f.b=GREATEST(u.id,$2)
      WHERE u.username_lc=$3 AND u.id<>$2 AND f.status='accepted'
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker=$2 AND b.blocked=u.id) OR (b.blocker=u.id AND b.blocked=$2))
      AND (SELECT count(*) FROM club_members WHERE club_id=$1)<30 AND (SELECT count(*) FROM club_members WHERE user_id=u.id)<30
      ON CONFLICT DO NOTHING RETURNING user_id`,[c.id,req.user.id,username.toLowerCase()]);
    if(!result.rows.length)return res.status(409).json({error:'Convite indisponível. Verifique a amizade, os convites e os limites do clube.'});
    notify(result.rows[0].user_id,'club-invite',{name:c.name});res.json({ok:true});
  }));
  api.post('/clubs/:id/accept',wrap(async(req,res)=>{
    const id=clubId(req.params.id);if(!id)return clubMissing(res);
    const result=await q(`UPDATE club_members m SET status='accepted' FROM clubs c WHERE m.club_id=c.id AND m.club_id=$1 AND m.user_id=$2 AND m.status='invited'
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker=c.owner_id AND b.blocked=$2) OR (b.blocker=$2 AND b.blocked=c.owner_id)) RETURNING m.club_id`,[id,req.user.id]);
    if(!result.rows.length)return clubMissing(res);res.json({ok:true});
  }));
  api.delete('/clubs/:id/membership',wrap(async(req,res)=>{
    const id=clubId(req.params.id);if(!id)return clubMissing(res);
    await q('DELETE FROM club_members WHERE club_id=$1 AND user_id=$2',[id,req.user.id]);await q('DELETE FROM club_session_rsvps r USING club_sessions s WHERE s.id=r.session_id AND s.club_id=$1 AND r.user_id=$2',[id,req.user.id]);closeClubRoom(id,req.user.id);res.json({ok:true});
  }));
  api.delete('/clubs/:id/members/:username',wrap(async(req,res)=>{
    const c=await clubAccess(req.params.id,req.user.id);if(!c||c.role!=='owner')return clubMissing(res);
    const result=await q('DELETE FROM club_members m USING users u WHERE m.user_id=u.id AND m.club_id=$1 AND u.username_lc=$2 RETURNING m.user_id',[c.id,txt(req.params.username,20).toLowerCase()]);
    if(result.rows.length){await q('DELETE FROM club_session_rsvps r USING club_sessions s WHERE s.id=r.session_id AND s.club_id=$1 AND r.user_id=$2',[c.id,result.rows[0].user_id]);closeClubRoom(c.id,result.rows[0].user_id);}res.json({ok:true});
  }));
  api.delete('/clubs/:id',wrap(async(req,res)=>{
    const id=clubId(req.params.id);if(!id)return clubMissing(res);
    const result=await q('DELETE FROM clubs WHERE id=$1 AND owner_id=$2 RETURNING id',[id,req.user.id]);if(!result.rows.length)return clubMissing(res);
    closeClubRoom(id);res.json({ok:true});
  }));
  api.get('/friends/profile/:username', need, wrap(async (req,res) => {
    if (!limitIp(req.ip,'friend-profile',60,60000)) return res.status(429).json({error:'Muitas consultas. Aguarde um pouco.'});
    const name=String(req.params.username||'');
    if (!UNAME.test(name)) return res.status(404).json({error:'Perfil indisponível.'});
    const {rows}=await q(`SELECT u.id,u.username,u.avatar,u.photo_key,u.bio,u.status,u.msg_count,u.profile_cover
      FROM users u JOIN friendships f ON f.a=LEAST(u.id,$1) AND f.b=GREATEST(u.id,$1)
      WHERE u.username_lc=$2 AND f.status='accepted' AND u.share_profile=true
      AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.blocker=$1 AND b.blocked=u.id) OR (b.blocker=u.id AND b.blocked=$1))`,[req.user.id,name.toLowerCase()]);
    const u=rows[0];if(!u)return res.status(404).json({error:'Esse perfil não está compartilhado com você.'});
    const movies=(await q('SELECT m.id,m.title,m.year,m.poster,r.stars FROM ratings r JOIN movies m ON m.id=r.movie_id WHERE r.user_id=$1 ORDER BY r.updated_at DESC LIMIT 12',[u.id])).rows;
    const {sessions,minutes,rooms}=await stats(u.id,u.msg_count);
    res.json({user:frOut(u,{bio:u.bio,status:u.status,cover:profileCover(u.profile_cover)}),stats:{sessions,minutes,rooms},movies});
  }));
  api.post('/friends/request', need, wrap(async (req, res) => {
    if (!limitIp(req.ip, 'frq', 30, 3600 * 1000)) return res.status(429).json({ error: 'Muitos pedidos. Tente mais tarde.' });
    const me = req.user.id, uname = txt((req.body || {}).username, 20).replace(/^@/, '');
    if (!UNAME.test(uname)) return res.status(400).json({ error: 'Digite o nome de usuário do seu amigo.' });
    const t = (await q('SELECT id, username FROM users WHERE username_lc = $1', [uname.toLowerCase()])).rows[0];
    if (!t) return res.status(404).json({ error: 'Não encontrei ninguém com esse nome de usuário.' });
    if (t.id === me) return res.status(400).json({ error: 'Esse é você mesmo.' });
    const bk = (await q('SELECT blocker FROM blocks WHERE (blocker = $1 AND blocked = $2) OR (blocker = $2 AND blocked = $1)', [me, t.id])).rows[0];
    if (bk) return res.status(bk.blocker === me ? 400 : 403).json({ error: bk.blocker === me ? 'Você bloqueou esta pessoa. Desbloqueie para adicionar.' : 'Não foi possível enviar o pedido.' });
    const [a, b] = pair(me, t.id), ex = (await q('SELECT requester, status FROM friendships WHERE a = $1 AND b = $2', [a, b])).rows[0];
    if (ex) {
      if (ex.status === 'accepted') return res.status(409).json({ error: 'Vocês já são amigos.' });
      if (+ex.requester === me) return res.status(409).json({ error: 'Você já enviou o pedido. Aguarde a resposta.' });
      await q("UPDATE friendships SET status = 'accepted' WHERE a = $1 AND b = $2", [a, b]); // ele ja tinha pedido: vira amizade
      notify(t.id, 'friend-ok', { username: req.user.username });
      return res.json({ ok: true, status: 'accepted', username: t.username });
    }
    const c = (await q("SELECT count(*)::int AS n, count(*) FILTER (WHERE status = 'pending' AND requester = $1)::int AS p FROM friendships WHERE a = $1 OR b = $1", [me])).rows[0];
    if (c.n >= FRIEND_MAX) return res.status(400).json({ error: 'Você chegou ao limite de ' + FRIEND_MAX + ' amigos.' });
    if (c.p >= 30) return res.status(400).json({ error: 'Muitos pedidos pendentes. Espere alguém responder.' });
    await q('INSERT INTO friendships(a, b, requester) VALUES($1, $2, $3)', [a, b, me]);
    notify(t.id, 'friend-req', { username: req.user.username });
    res.json({ ok: true, status: 'pending', username: t.username });
  }));
  api.post('/friends/accept', need, wrap(async (req, res) => {
    const me = req.user.id, uname = txt((req.body || {}).username, 20);
    const t = UNAME.test(uname) && (await q('SELECT id, username FROM users WHERE username_lc = $1', [uname.toLowerCase()])).rows[0];
    if (!t) return res.status(404).json({ error: 'Pessoa não encontrada.' });
    if ((await q('SELECT 1 FROM blocks WHERE (blocker = $1 AND blocked = $2) OR (blocker = $2 AND blocked = $1)', [me, t.id])).rows.length) return res.status(404).json({ error: 'Esse pedido não existe mais.' });
    const [a, b] = pair(me, t.id);
    const r = await q("UPDATE friendships SET status = 'accepted' WHERE a = $1 AND b = $2 AND status = 'pending' AND requester <> $3", [a, b, me]);
    if (!r.rowCount) return res.status(404).json({ error: 'Esse pedido não existe mais.' });
    notify(t.id, 'friend-ok', { username: req.user.username });
    res.json({ ok: true });
  }));
  api.delete('/friends/:username', need, wrap(async (req, res) => { // remove amigo, recusa pedido ou cancela pedido enviado
    const uname = txt(req.params.username, 20), t = UNAME.test(uname) && (await q('SELECT id FROM users WHERE username_lc = $1', [uname.toLowerCase()])).rows[0];
    if (!t) return res.status(404).json({ error: 'Pessoa não encontrada.' });
    const [a, b] = pair(req.user.id, t.id); await q('DELETE FROM friendships WHERE a = $1 AND b = $2', [a, b]);
    res.json({ ok: true });
  }));
  api.post('/friends/block', need, wrap(async (req, res) => { // bloquear: remove a amizade/pedido e impede novos pedidos e convites nos dois sentidos
    const me = req.user.id, uname = txt((req.body || {}).username, 20).replace(/^@/, '');
    const t = UNAME.test(uname) && (await q('SELECT id, username FROM users WHERE username_lc = $1', [uname.toLowerCase()])).rows[0];
    if (!t) return res.status(404).json({ error: 'Não encontrei ninguém com esse nome de usuário.' });
    if (t.id === me) return res.status(400).json({ error: 'Esse é você mesmo.' });
    if ((await q('SELECT count(*)::int AS n FROM blocks WHERE blocker = $1', [me])).rows[0].n >= 200) return res.status(400).json({ error: 'Limite de bloqueios atingido.' });
    const [a, b] = pair(me, t.id);
    await q('DELETE FROM friendships WHERE a = $1 AND b = $2', [a, b]);
    await q('INSERT INTO blocks(blocker, blocked) VALUES($1, $2) ON CONFLICT DO NOTHING', [me, t.id]);
    res.json({ ok: true, username: t.username });
  }));
  api.delete('/friends/block/:username', need, wrap(async (req, res) => {
    const uname = txt(req.params.username, 20), t = UNAME.test(uname) && (await q('SELECT id FROM users WHERE username_lc = $1', [uname.toLowerCase()])).rows[0];
    if (!t) return res.status(404).json({ error: 'Pessoa não encontrada.' });
    await q('DELETE FROM blocks WHERE blocker = $1 AND blocked = $2', [req.user.id, t.id]); res.json({ ok: true });
  }));
  api.put('/friends/settings', need, wrap(async (req, res) => {
    const inv = !!(req.body || {}).invisible; await q('UPDATE users SET invisible = $1 WHERE id = $2', [inv, req.user.id]);
    res.json({ ok: true, invisible: inv });
  }));

  api.use((err, req, res, next) => res.status(400).json({ error: 'Requisição inválida.' }));
  app.use('/api', api);
  // a foto e entregue por um endereco com chave aleatoria (so quem esta na sala recebe o endereco) e fica em cache no navegador
  app.get(/^\/sticker\/([a-f0-9]{32})$/, wrap(async (req, res) => { // endereco com chave aleatoria, fica em cache no navegador
    if (!limitIp(req.ip, 'stk', 600, 60000)) return res.sendStatus(429);
    await ready; if (!dbOk) return res.sendStatus(404);
    const r = await q('SELECT mime, data FROM stickers WHERE key = $1', [req.params[0]]);
    if (!r.rows[0]) return res.sendStatus(404);
    res.set({ 'Content-Type': r.rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(r.rows[0].data);
  }));
  app.get(/^\/avatar\/([a-f0-9]{32})\.jpg$/, wrap(async (req, res) => {
    if (!limitIp(req.ip, 'avatar', 600, 60000)) return res.sendStatus(429);
    await ready; if (!dbOk) return res.sendStatus(404);
    const r = await q("SELECT photo FROM users WHERE photo_key = $1 AND photo_key <> ''", [req.params[0]]);
    const m = r.rows[0] && /^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/.exec(r.rows[0].photo);
    if (!m) return res.sendStatus(404);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' }).send(Buffer.from(m[1], 'base64'));
  }));

  io.use(async (socket, next) => {
    try { await ready; socket.user = await userFromCookie(socket.handshake.headers.cookie); } catch (e) {}
    next();
  });

/* ---------- La Voice: explicit room assistant, never a real participant ---------- */
function voiceState(r){
  const config=voiceChat.settings(r.laVoice,voiceAI.available());
  return {...config,aiAvailable:voiceAI.available(),fishAvailable:voiceFish.available()};
}
function botSay(r,room,text,question=null,ai=false){
  if(rooms[room]!==r||!voiceState(r).enabled||!text)return;
  const m={id:crypto.randomBytes(9).toString('hex'),t:Date.now(),reply:question?{id:question.id,name:question.name,text:question.text.slice(0,80)}:null,rx:{},name:'La Voice',text:String(text).slice(0,500),bot:true,ai:!!ai};
  r.chat.push(m);r.chat=r.chat.slice(-50);io.to(room).emit('chat',m);
}
function revealRoomQuick(r,room,i){
  if(!r.quick||r.quick.answer!==null||r.quick.opts[i]===undefined)return false;
  r.quick.answer=i;
  if(r.quick.scored)Object.entries(r.quick.votes).forEach(([id,v])=>{const t=io.sockets.sockets.get(id);if(t&&v===i)r.score[t.name]=(r.score[t.name]||0)+1;});
  if (r.cinema?.quick===r.quick) for (const team of ['Pipoca','Claquete']) {
    const votes=Object.entries(r.quick.votes).filter(([id])=>r.cinema.teams.get(id)===team);
    if (votes.filter(([,v])=>v===i).length>votes.length/2) r.teamScore[team]++;
  }
  io.to(room).emit('quick',qv(r));return true;
}
function startRoomBreak(r,room,duration,title){
  const now=Date.now();r.breakState={secs:duration,label:title,endsAt:now+duration*1000};
  if(title==='Intervalo'&&r.state?.playing)r.state={...r.state,time:r.state.time+(now-r.state.at)/1000,playing:false,at:now};
  io.to(room).emit('break',{...r.breakState,serverNow:now});
}
function startRoomCount(r,room,id){
  if(r.breakState){delete r.breakState;io.to(room).emit('break-cancel');}
  if(r.readyUsers){r.readyUsers.clear();io.to(room).emit('room-ready',[]);}
  io.to(room).emit('go321',{by:id});
}
async function voiceSynopsis(title){
  if(!omdbOn())return 'A consulta de sinopses está indisponível agora. Tente a ficha do título na La Voice.';
  const term=txt(title,80),found=laVoice.search(term,'all');
  let m=found.mode==='title'&&found.movies.length===1?found.movies[0]:null;
  if(found.mode==='title'&&found.movies.length>1)return 'Qual título? '+found.movies.slice(0,3).map(x=>x.title+' ('+x.year+')').join('; ') + '. Diga o nome completo.';
  try{
    if(!m){
      const j=await cachedOmdb({s:term.toLowerCase()});
      const hits=(j.Search||[]).filter(x=>['movie','series'].includes(x.Type)).map(movieOut).filter(x=>x.id&&x.title);
      m=hits.find(x=>x.title.toLowerCase()===term.toLowerCase())||(hits.length===1?hits[0]:null);
      if(!m)return hits.length?'Qual título? '+hits.slice(0,3).map(x=>x.title+(x.year?' ('+x.year+')':'')).join('; ')+'. Diga o nome completo.':'Não encontrei esse título. Tente o nome original.';
    }
    const d=await catalogDetails(m.id);
    const premise=String(d.plot||'').split(/(?<=[.!?])\s/)[0].slice(0,270);
    return (m.title||d.title)+(d.year?' ('+d.year+')':'')+': '+(premise||'sinopse não disponível.')+' (Premissa da base OMDb, idioma original.)';
  }catch(_){return 'Não consegui consultar a sinopse agora. Tente novamente mais tarde.';}
}
async function handleVoiceChat(s,r,m,replyIsBot){
  const room=s.room,config=voiceState(r),prompt=voiceChat.promptFrom(m.text,replyIsBot);
  if(!config.enabled){if(prompt)s.emit('la-voice-info','A La Voice está desativada nesta sala.');return;}
  // Local moderation checks only for repetitions, not content judgments or automatic punishments.
  if(config.moderation){const result=voiceChat.spamCheck(s.laVoiceSpam,m.text);s.laVoiceSpam=result.state;if(result.alert){for(const id of [r.host,...(r.mods||[])])io.sockets.sockets.get(id)?.emit('la-voice-alert','Possível spam por '+s.name+': mensagens repetidas. Confira o chat antes de agir.');}}
  if(!prompt){
    if(config.spontaneous){
      r.laVoiceChatCount=(r.laVoiceChatCount||0)+1;
      if(r.laVoiceChatCount>=20&&Date.now()-(r.laVoiceLastNotice||0)>=300000){r.laVoiceChatCount=0;r.laVoiceLastNotice=Date.now();botSay(r,room,'Querem uma ideia para a próxima sessão? Digitem @LaVoice recomenda um filme.');}
    }
    return;
  }
  if(!limit(s,'voice-bot',4,60000)||!limitIp(ipOf(s),'voice-bot',12,60000)){s.emit('la-voice-info','Espere um pouco antes de chamar a La Voice novamente.');return;}
  const now=Date.now();r.laVoiceRate=(r.laVoiceRate||[]).filter(t=>now-t<60000);
  if(r.laVoiceRate.length>=12||r.laVoiceBusy){s.emit('la-voice-info','A La Voice está ocupada. Tente em instantes.');return;}
  r.laVoiceRate.push(now);r.laVoiceBusy=true;r.laVoiceLastNotice=now;
  try{
    const a=voiceChat.classify(prompt);let answer='',external=false;
    if(a.kind==='intro')answer='Oi, '+s.name+'! 🍿 Eu sou a La Voice, sua assistente do CineSofá. Posso recomendar filmes e séries, buscar sinopses, contar piadas e curiosidades e ajudar a organizar quizzes e sessões. Digite @ no chat para descobrir meus comandos ou responda a esta mensagem. Vamos escolher o que assistir?';
    else if(a.kind==='help')answer=voiceChat.GUIDE;
    else if(a.kind==='hello')answer=voiceChat.greeting(config.personality);
    else if(a.kind==='joke')answer=voiceChat.JOKES[Math.floor(Math.random()*voiceChat.JOKES.length)];
    else if(a.kind==='fact')answer=voiceChat.FACTS[Math.floor(Math.random()*voiceChat.FACTS.length)];
    else if(a.kind==='recommend'){const picks=voiceChat.recommendation(a.query);if(picks.length){r.laVoiceMemory=picks.map(x=>x.title);answer='Minha seleção para a sessão: '+picks.map(x=>x.title+(x.year?' ('+x.year+')':'')).join(' • ')+'. Vocês podem votar em Diversão > Sugestões da La Voice.';}else answer='Não encontrei algo na minha seleção. Tente me pedir um gênero, como terror, comédia ou ficção científica.';}
    else if(a.kind==='memory')answer=r.laVoiceMemory?.length?'Nossa última seleção foi: '+r.laVoiceMemory.join(' • ')+'.':'Ainda não fiz uma seleção nesta sessão.';
    else if(a.kind==='missingTitle')answer='Qual é o nome do filme ou da série? Digite @LaVoice '+a.command+' seguido do título.';
    else if(a.kind==='where')answer='Procure a disponibilidade legal de '+a.title+' na sua região: https://www.justwatch.com/br/busca?q='+encodeURIComponent(a.title);
    else if(a.kind==='synopsis')answer=await voiceSynopsis(a.title);
    else if(a.kind==='support')answer='Para compartilhar a tela, use Assistir > Compartilhar tela e escolha uma aba, janela ou tela. Se travar, pare e tente novamente; confira permissões de áudio/tela. Para assistir por link, use Assistir. Para votar, use Diversão > Sugestões da La Voice.';
    else if(['quiz','reveal','count','break','poll'].includes(a.kind)){
      if(!isMod(r,s.id))answer='Para não interromper a sessão, essa ação precisa do anfitrião ou co-anfitrião.';
      else if(a.kind==='quiz'){
        if(r.quick&&r.quick.answer===null)answer='Já existe uma votação aberta. Finalize-a antes de iniciar outro quiz.';
        else{const i=((r.laVoiceQuizIndex??-1)+1)%voiceChat.QUIZZES.length,quiz=voiceChat.QUIZZES[i];r.laVoiceQuizIndex=i;r.quick={q:quiz.q,opts:quiz.opts.slice(),votes:{},scored:true,answer:null};r.laVoiceQuiz={quick:r.quick,answer:quiz.answer};io.to(room).emit('quick',qv(r));answer='Quiz de cinema aberto! Votem nas opções da enquete. Quando todos estiverem prontos, o anfitrião pode pedir @LaVoice revelar.';}
      }else if(a.kind==='reveal'){
        if(r.laVoiceQuiz?.quick!==r.quick||!r.quick||r.quick.answer!==null)answer='Não existe um quiz da La Voice aberto.';
        else{const i=r.laVoiceQuiz.answer;revealRoomQuick(r,room,i);answer='A resposta correta é: '+r.quick.opts[i]+'! Pontuação atualizada.';}
      }else if(a.kind==='count'){
        if(!limit(s,'go321',2,10000))answer='Aguarde um pouco antes de outra contagem.';
        else{startRoomCount(r,room,s.id);answer='Preparados? Iniciando a contagem 3-2-1!';}
      }else if(a.kind==='break'){
        if(!limit(s,'break',3,60000))answer='Aguarde um pouco antes de outro intervalo.';
        else{startRoomBreak(r,room,a.minutes*60,'Intervalo');answer='Intervalo de '+a.minutes+' min. Já voltamos!';}
      }else{
        if(r.quick&&r.quick.answer===null)answer='Já existe uma votação aberta. Finalize-a antes de criar outra.';
        else if(!a.question||a.options.length<2)answer='Use: @LaVoice enquete Qual filme? | Matrix | Interestelar';
        else{r.quick={q:a.question.slice(0,100),opts:a.options.map(x=>x.slice(0,40)),votes:{},scored:false,answer:null};r.laVoiceQuiz=null;io.to(room).emit('quick',qv(r));answer='Enquete aberta! Votem na sala.';}
      }
    }else{
      if(config.ai&&s.laVoiceConsent===true&&voiceAI.available()){
        const history=s.laVoiceHistory||[];const response=await voiceAI.answer(a.prompt,history,config.personality);
        if(response&&s.laVoiceConsent===true&&voiceState(r).ai){answer=response;external=true;s.laVoiceHistory=[...history,{role:'user',content:a.prompt},{role:'assistant',content:response}].slice(-6);}
        else answer='A conversa por IA está indisponível ou atingiu o limite gratuito. Posso recomendar filmes, fazer quizzes e ajudar com o site.';
      }else answer=config.ai?'Para conversar com a IA externa, autorize no painel La Voice. Meus comandos locais continuam disponíveis.':'Estou no modo local: posso recomendar filmes, buscar sinopses, contar piadas e organizar a sessão. Digite @LaVoice ajuda.';
    }
    if(s.connected&&s.room===room&&rooms[room]===r&&voiceState(r).enabled)botSay(r,room,answer,m,external);
  }catch(_){if(s.connected&&s.room===room&&rooms[room]===r)botSay(r,room,'Não consegui concluir esse pedido agora. Tente novamente.',m);}
  finally{r.laVoiceBusy=false;}
}

function puzzleVoteView(r,room) {
  const live=io.sockets.adapter.rooms.get(room);
  const options=new Map();
  for (const [id,choice] of r.puzzleVotes ?? []) {
    if (!live?.has(id)) continue;
    const key=choice.cover+':'+choice.size;
    const option=options.get(key) ?? {...choice,count:0};
    option.count++;
    options.set(key,option);
  }
  return [...options.values()].sort((a,b)=>b.count-a.count);
}

io.on('connection', s => {
  if (s.user) { if (!presence.has(s.user.id)) presence.set(s.user.id, new Set()); presence.get(s.user.id).add(s); }
  s.use(([ev, payload], next) => {
    if (['join','queue-move','break','signal','vsignal'].includes(ev) && payload !== undefined && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) return next(new Error('invalid payload'));
    const x = Object.prototype.hasOwnProperty.call(EXTRA, ev) ? EXTRA[ev] : null;
    if (x && !limit(s, ev, x[0], x[1])) return next(new Error('rate'));
    if (!limit(s, HEAVY.has(ev) ? 'heavy' : 'all', HEAVY.has(ev) ? 300 : 40, 5000)) return next(new Error('rate'));
    next();
  });

  s.on('join', async ({ room, name, pass } = {}) => {
    if (s.room) return;
    room = String(room || '').toLowerCase();
    if (!/^[a-z0-9_-]{1,30}$/.test(room)) return s.emit('bad-room');
    const ip = ipOf(s);
    if (!limitIp(ip, 'join', 30, 60000)) return s.emit('denied', 'limit');
    let club=null;
    if(/^clb-[0-9a-f]{16}$/.test(room)){
      try{club=await clubAccess(room.slice(4),s.user?.id);}catch(e){}
      if(!club||club.role==='invited')return s.emit('denied','club');
      if(!s.connected||s.room)return;
    }
    pass = String(pass || '').slice(0, 30);
    const ex = rooms[room];
    if (ex && ex.banned && ex.banned.has(ip)) return s.emit('denied', 'ban');
    if (ex && ex.pass) {
      if (!limitIp(ip, 'pw:' + room, 8, 60000)) return s.emit('denied', 'limit');
      if (!crypto.timingSafeEqual(ex.pass, hash(pass))) return s.emit('denied');
    }
    if (!ex && Object.keys(rooms).length >= MAX_ROOMS) return s.emit('busy');
    if (ex && users(room).length >= MAX_USERS) return s.emit('busy');
    s.name = uniqueName(room, s.user ? s.user.username : cleanName(name));
    s.room = room; s.join(room);
    const r = (rooms[room] = ex || {
      state: null, host: s.id, locked: false, chat: [], queue: [], poll: [], pass: pass ? hash(pass) : null,
      quick: null, score: Object.create(null), stats: { react: {}, msgs: Object.create(null), watched: [] }, sharer: null, voice: new Set(), lastCtl: null,
    });
    if(club){r.club=true;r.public=false;if(!ex||r.restored)r.info=roomInfo(club.room_info||{title:club.name,description:club.description,theme:'classic'});r.pass=null;}
    if (r.reconnectTimer) { clearTimeout(r.reconnectTimer); delete r.reconnectTimer; r.host=s.id; }
    if (r.restored) { delete r.restored; r.host = s.id; }
    if(!r.laVoice){r.laVoice=voiceChat.defaults();r.laVoiceLastNotice=Date.now();}
    let state = r.state;
    if (state && state.playing) state = { ...state, time: state.time + (Date.now() - state.at) / 1000 };
    s.emit('joined', { id: s.id, state, users: users(room), host: r.host, mods: r.mods ? [...r.mods] : [], locked: r.locked, pw: !!r.pass, public: !!r.public, club:!!r.club, info:roomInfo(r.info), subs: r.subs ? { name: r.subs.name, key: r.subs.key } : null, jam: jamView(r, room), chat: r.chat, queue: ql(r), poll: r.poll, quick: r.quick ? qv(r) : null, voice: [...r.voice], sharer: r.sharer, shareTransport: r.livekitRoom ? 'livekit' : 'p2p', laVoice:voiceState(r) });
    io.to(room).emit('room-ready', readyView(r, room));
    if (r.breakState?.endsAt > Date.now()) s.emit('break', {...r.breakState, serverNow: Date.now()});
    s.emit('puzzle', r.puzzle ?? null);
    s.emit('puzzle-votes',puzzleVoteView(r,room));
    s.to(room).emit('poll-streaming-changed');
    s.to(room).emit('user-joined', { id: s.id, name: s.name, av: s.user ? AVATARS[+s.user.avatar] || AVATARS[0] : '', ph: photoUrl(s.user), acct: !!s.user });
    if (s.user && pool) pool.query('INSERT INTO history(user_id, room) VALUES($1, $2) RETURNING id', [s.user.id, room]).then(r => { s.hid = r.rows[0]?.id;if(s.hid&&!s.connected)return pool.query('UPDATE history SET left_at=now() WHERE id=$1',[s.hid]); }).catch(() => {});
  });

  s.on('la-voice-config',(value,ack)=>{
    const r=rooms[s.room],reply=typeof ack==='function'?ack:()=>{};
    if(!r||r.host!==s.id||!limit(s,'voice-config',6,60000)||!value||typeof value!=='object'||Array.isArray(value))return reply({ok:false});
    r.laVoice=voiceChat.settings(value,voiceAI.available());
    if(!r.laVoice.ai||!r.laVoice.enabled)for(const id of io.sockets.adapter.rooms.get(s.room)||[]){const member=io.sockets.sockets.get(id);if(member){member.laVoiceConsent=false;member.laVoiceHistory=[];}}
    const state=voiceState(r);io.to(s.room).emit('la-voice-state',state);reply({ok:true,state});
  });
  s.on('la-voice-fish-audio',async (value,ack)=>{
    if(typeof ack!=='function')return;
    const room=s.room,r=rooms[room];
    if(!voiceFish.available()||!voiceFish.allowed(r,s)||!limit(s,'voice-fish',4,60000)||!limitIp(ipOf(s),'voice-fish',6,60000))return ack({ok:false});
    const text=voiceFish.sourceText(r,s,value);
    if(!text)return ack({ok:false});
    const audio=await voiceFish.synthesize(text,voiceState(r).personality);
    if(!audio||!s.connected||s.room!==room||rooms[room]!==r||!voiceFish.allowed(r,s)||voiceFish.sourceText(r,s,value)!==text)return ack({ok:false});
    ack({ok:true,audio});
  });
  // Explicit, per-participant authorization. Only the host can enable the room's AI.
  s.on('la-voice-access',(value,ack)=>{
    const r=rooms[s.room],reply=typeof ack==='function'?ack:()=>{};
    if(!r||typeof value!=='boolean'||!limit(s,'voice-consent',8,60000))return reply({ok:false});
    const state=voiceState(r);
    if(value&&(!state.enabled||!state.aiAvailable||(!state.ai&&r.host!==s.id)))return reply({ok:false});
    if(value&&!state.ai){r.laVoice=voiceChat.settings({...state,ai:true},true);io.to(s.room).emit('la-voice-state',voiceState(r));}
    s.laVoiceConsent=value;
    if(!value)s.laVoiceHistory=[];
    reply({ok:true,consent:s.laVoiceConsent,state:voiceState(r)});
  });
  s.on('la-voice-consent',(value,ack)=>{
    const r=rooms[s.room],reply=typeof ack==='function'?ack:()=>{};
    if(!r||!limit(s,'voice-consent',8,60000))return reply({ok:false});
    s.laVoiceConsent=value===true&&voiceState(r).enabled&&voiceState(r).ai;
    if(!s.laVoiceConsent)s.laVoiceHistory=[];
    reply({ok:true,consent:s.laVoiceConsent});
  });
  s.on('chat', (p, ack) => {
    const r = rooms[s.room], o = (p && typeof p === 'object') ? p : { t: p }, t = String(o.t || '').trim().slice(0, 500);
    if (!r || !t) {if(typeof ack==='function')ack({ok:false});return;}
    const q = o.reply && r.chat.find(x => x.id === String(o.reply));
    const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), reply: q ? { id: q.id, name: q.name, text: q.st ? '🖼️ Figurinha' : q.au ? '🎤 Áudio' : q.im ? '📷 Foto' : q.text.slice(0, 80) } : null, rx: {}, name: s.name, text: t, av: s.user ? AVATARS[+s.user.avatar] || AVATARS[0] : '', ph: photoUrl(s.user) };
    if (s.user) s.msgs = (s.msgs || 0) + 1;
    r.chat.push(m); r.stats.msgs[s.name] = (r.stats.msgs[s.name] || 0) + 1; r.chat = r.chat.slice(-50);
    io.to(s.room).emit('chat', m);
    if(typeof ack==='function')ack({ok:true,id:m.id});
    void handleVoiceChat(s,r,m,q?.bot===true);
    const yid = (t.match(YT_RE) || [])[1], rm = s.room;
    if (yid) ytTitle(yid).then(title => { if (title && rooms[rm] === r && r.chat.includes(m)) { m.lt = title; io.to(rm).emit('msg-lt', { id: m.id, lt: title }); } });
  });

  s.on('sticker', async p => { // envia uma figurinha da propria conta
    const r = rooms[s.room], key = String((p && p.key) || '');
    if (!r || !s.user || !/^[a-f0-9]{32}$/.test(key)) return;
    let ok; try { ok = await q('SELECT 1 FROM stickers WHERE key = $1 AND user_id = $2', [key, s.user.id]); } catch (e) { return; }
    if (!ok.rows.length || !rooms[s.room]) return;
    const rp = p.reply && r.chat.find(x => x.id === String(p.reply));
    const m = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), reply: rp ? { id: rp.id, name: rp.name, text: rp.st ? '🖼️ Figurinha' : rp.au ? '🎤 Áudio' : rp.im ? '📷 Foto' : rp.text.slice(0, 80) } : null, rx: {}, name: s.name, text: '', st: '/sticker/' + key, av: AVATARS[+s.user.avatar] || AVATARS[0], ph: photoUrl(s.user) };
    s.msgs = (s.msgs || 0) + 1;
    r.chat.push(m); r.stats.msgs[s.name] = (r.stats.msgs[s.name] || 0) + 1; r.chat = r.chat.slice(-50);
    io.to(s.room).emit('chat', m);
  });
  s.on('msg-react', p => { // reacao numa mensagem especifica (clicar de novo tira a reacao)
    const { id, e } = p || {}, r = rooms[s.room]; if (!r || !MSG_EMOJIS.includes(e)) return;
    const m = r.chat.find(x => x.id === String(id)); if (!m) return;
    if (!m.rx[e]) { if (Object.keys(m.rx).length >= 8) return; m.rx[e] = []; }
    const a = m.rx[e], i = a.indexOf(s.name); if (i < 0) a.push(s.name); else a.splice(i, 1);
    if (!a.length) delete m.rx[e];
    io.to(s.room).emit('msg-rx', { id: m.id, rx: m.rx });
  });
  s.on('msg-edit', (p, ack) => { // so o autor edita
    const { id, t } = p || {}, r = rooms[s.room]; if (!r) {if(typeof ack==='function')ack({ok:false});return;}
    const m = r.chat.find(x => x.id === String(id)), txt = String(t || '').trim().slice(0, 500);
    if (!m || m.bot || m.st || m.im || m.au || !txt || m.name !== s.name) {if(typeof ack==='function')ack({ok:false});return;}
    m.text = txt; m.edited = true; delete m.lt; io.to(s.room).emit('msg-edit', { id: m.id, text: txt }); if(typeof ack==='function')ack({ok:true,id:m.id});
  });
  s.on('msg-del', id => { // o autor ou o anfitriao apagam
    const r = rooms[s.room]; if (!r) return;
    const m = r.chat.find(x => x.id === String(id)); if (!m || ((m.bot||m.name !== s.name) && !isMod(r, s.id))) return;
    r.chat = r.chat.filter(x => x !== m); gcPhotos(r); io.to(s.room).emit('msg-del', m.id);
  });
  s.on('typing', () => { if (s.room && s.name) s.to(s.room).emit('typing', s.name); });
  s.on('react', e => {
    const r = rooms[s.room]; if (!r || !EMOJIS.includes(e)) return;
    r.stats.react[e] = (r.stats.react[e] || 0) + 1; io.to(s.room).emit('react', e); io.to(s.room).emit('react2', { id: s.id, e });
  });
  s.on('sfx', k => { if (s.room && typeof k === 'string' && SFX_RE.test(k)) io.to(s.room).emit('sfx', k); });
  s.on('count', () => { if (can(s)) io.to(s.room).emit('count'); });
  s.on('lag', on => s.room && s.to(s.room).emit('lag', { id: s.id, on: !!on }));
  s.on('player-sample', (sample, ack) => {
    if (typeof ack !== 'function' || !limit(s,'player-sample',12,10000)) return;
    const r = rooms[s.room], state = r?.state;
    if (!state?.src || r.sharer || !Number.isFinite(sample?.time)) return ack(null);
    const time = state.time + (state.playing ? (Date.now() - state.at) / 1000 : 0);
    const drift = Math.round(sample.time - time);
    const status = ['loading','error'].includes(sample.status) ? sample.status : Math.abs(drift) >= 4 ? 'drift' : 'ready';
    const report = {id:s.id,status,drift};
    ack(report);
    s.to(s.room).emit('player-report',report);
  });
  s.on('poll-streaming', (providers, ack) => {
    if (!rooms[s.room] || !limit(s,'poll-streaming',12,10000)) return;
    if (Array.isArray(providers)) {
      s.pollProviders = [...new Set(providers.slice(0,30).filter(name => typeof name === 'string' && name.length <= 60))];
      s.to(s.room).emit('poll-streaming-changed');
    }
    if (typeof ack === 'function') ack(roomStreaming(s.room));
  });
  s.on('poll-discover',async ack=>{
    if (typeof ack !== 'function' || !rooms[s.room] || !limit(s,'poll-discover',6,60000)) return;
    const code=s.room, r=rooms[code], coverage=roomStreaming(code);
    if (coverage.count!==coverage.total) return ack({error:'Espere todos confirmarem seus serviços.'});
    if (!coverage.common.length) return ack({error:'A sala não tem uma assinatura em comum.'});
    try {
      const movies=await integrations.sharedMovies(coverage.common);
      const after=roomStreaming(code);
      if (s.room!==code || rooms[code]!==r || after.count!==after.total ||
          after.common.slice().sort().join('|')!==coverage.common.slice().sort().join('|'))
        return ack({error:'As assinaturas em comum mudaram. Busque novamente.'});
      r.sharedMovies=new Map(movies.map(movie=>[movie.id,movie]));
      ack({movies});
    } catch (err) { ack({error:err instanceof integrations.ServiceError ? err.message : 'Não consegui buscar sugestões agora.'}); }
  });

  s.on('lock', v => {
    const r = rooms[s.room]; if (!r || r.host !== s.id) return;
    r.locked = !!v; io.to(s.room).emit('host', pub(r));
  });
  s.on('kick', id => {
    const r = rooms[s.room]; if (!r || !isMod(r, s.id) || id === s.id) return;
    const t = io.sockets.sockets.get(id);
    if (t && t.room === s.room) {
      if (t.id === r.host || (r.mods && r.mods.has(t.id) && r.host !== s.id)) return; // co-anfitriao nao expulsa o anfitriao nem outro co-anfitriao
      r.banned = r.banned || new Map();
      if (r.banned.size < 50) r.banned.set(ipOf(t), { name: String(t.name || '?').slice(0, 24), key: crypto.randomBytes(4).toString('hex') });
      t.emit('kicked'); t.disconnect(true); s.emit('bans', listBans(r));
    }
  });
  s.on('bans-get', () => { const r = rooms[s.room]; if (r && isMod(r, s.id)) s.emit('bans', listBans(r)); });
  s.on('unban', key => { // perdoar: o anfitriao libera de novo quem foi banido
    const r = rooms[s.room]; if (!r || !isMod(r, s.id) || !r.banned) return;
    for (const [ip, b] of r.banned) if (b.key === String(key)) r.banned.delete(ip);
    s.emit('bans', listBans(r));
  });
  s.on('room-info',async(value,ack)=>{
    ack=typeof ack==='function'?ack:()=>{};
    const r=rooms[s.room];if(!r||r.host!==s.id)return ack({error:'Somente o anfitrião pode personalizar a sala.'});
    if(!limit(s,'room-info',8,60000))return ack({error:'Aguarde antes de salvar novamente.'});
    if(!value||typeof value!=='object')return ack({error:'Dados inválidos.'});
    const next=roomInfo(value);
    if(r.club){try{const saved=await q('UPDATE clubs SET room_info=$2::jsonb WHERE id=$1 RETURNING id',[s.room.slice(4),JSON.stringify(next)]);if(!saved.rows.length)return ack({error:'Clube indisponível.'});}catch(e){return ack({error:'Não foi possível salvar. Tente novamente.'});}}
    if(!rooms[s.room]||rooms[s.room]!==r)return;
    r.info=next;io.to(s.room).emit('room-info',r.info);ack({ok:true});
  });
  s.on('set-public', v => { // so o anfitriao decide se a sala aparece na lista da pagina inicial
    const r = rooms[s.room]; if (!r || r.host !== s.id) return;
    if(r.club)return;
    r.public = !!v; io.to(s.room).emit('host', pub(r));
  });
  s.on('sync-to', id => { // leva uma pessoa (ou a si mesmo) para o ponto atual do filme
    const r = rooms[s.room], t = io.sockets.sockets.get(String(id));
    if (!r || !r.state || !r.state.src || !t || t.room !== s.room) return;
    if (t.id !== s.id && !can(s)) return;
    const st = r.state, time = st.playing ? st.time + (Date.now() - st.at) / 1000 : st.time;
    t.emit('ctl', { playing: !!st.playing, time, type: 'sync' });
  });
  s.on('make-host', id => {
    const r = rooms[s.room], t = io.sockets.sockets.get(id);
    if (r && r.host === s.id && t && t.room === s.room) { if (r.mods) r.mods.delete(id); r.host = id; io.to(s.room).emit('host', pub(r)); }
  });
  s.on('set-mod', (id, on) => { // so o anfitriao escolhe os co-anfitrioes (ate 4)
    const r = rooms[s.room], t = io.sockets.sockets.get(String(id));
    if (!r || r.host !== s.id || !t || t.room !== s.room || t.id === s.id) return;
    r.mods = r.mods || new Set();
    if (on) { if (r.mods.size >= 4) return; r.mods.add(t.id); } else r.mods.delete(t.id);
    io.to(s.room).emit('host', pub(r));
  });

  s.on('source', (src,options,ack) => {
    if (typeof options === 'function') ack = options;
    ack=typeof ack==='function'?ack:()=>{};
    if (!can(s)) return ack({error:'Controles reservados ao anfitrião.'});
    if(src?.kind==='veyra')return ack({error:'Atualize a página para assistir em grupo sem compartilhar o endereço pessoal do Veyra.'});
    src = cleanSrc(src, true); if (!src) return ack({error:'Fonte inválida ou não autorizada.'});
    const r = rooms[s.room];
    const now = Date.now(), prev = r.state;
    const resume = options?.resume === true && prev?.src && !r.sharer && (src.kind === 'url' || (src.kind==='veyra-title'&&prev.src.kind==='veyra-title'&&prev.src.type===src.type&&prev.src.id===src.id));
    const time = resume ? prev.time + (prev.playing ? (now - prev.at) / 1000 : 0) : 0;
    r.state = { src, playing: !!(resume && prev.playing), time, at: now };
    r.stats.watched.push(['veyra','veyra-title'].includes(src.kind) ? {kind:'veyra'} : src);
    s.to(s.room).emit('source', src);
    const ctl = resume ? {playing:r.state.playing,time,type:'sync'} : null;
    if (ctl) s.to(s.room).emit('ctl',ctl);
    ack({ok:true,src,ctl});
  });
  s.on('ctl', c => {
    if (!can(s) || !c || typeof c !== 'object' || !rooms[s.room]?.state?.src || rooms[s.room].sharer) return;
    const r = rooms[s.room], now = Date.now(), playing = !!c.playing, time = Math.max(0, Math.min(+c.time || 0, 1e6));
    // dois comandos opostos quase juntos: vale o primeiro
    if (r.lastCtl && r.lastCtl.by !== s.id && now - r.lastCtl.at < 250 && r.lastCtl.playing !== playing) return;
    r.lastCtl = { by: s.id, at: now, playing };
    r.state = Object.assign(r.state || {}, { playing, time, at: now });
    s.to(s.room).emit('ctl', { playing, time, type: String(c.type || '').slice(0, 8) });
  });

  s.on('suggest', t => {
    const r = rooms[s.room]; t = String(t || '').trim().slice(0, 80);
    if (!r || !t || r.poll.length >= 12) return;
    r.poll.push({ id: Date.now() + Math.random().toString(36).slice(2, 5), title: t, by: s.name, voters: [] });
    io.to(s.room).emit('poll', pl(r));
  });
  s.on('suggest-movie', async (mid, cb) => { // "quero assistir": o titulo e a capa vem do OMDb, nunca do navegador
    cb = typeof cb === 'function' ? cb : () => {};
    const r = rooms[s.room], id = Number(mid);
    if (!r) return cb({ error: 'Entre numa sala primeiro.' });
    if (!Number.isInteger(id) || id < 1 || id > 1e9) return cb({ error: 'Filme inválido.' });
    const dup = r.poll.find(x => x.mid === id);
    if (dup) { if (!dup.voters.includes(s.id)) dup.voters.push(s.id); io.to(s.room).emit('poll', pl(r)); return cb({ ok: true, dup: true }); }
    if (r.poll.length >= 12) return cb({ error: 'A lista já tem 12 filmes. Peça ao anfitrião para limpar.' });
    let o=r.sharedMovies?.get(id) || laVoice.titles.get(id);
    if(omdbOn()&&!r.sharedMovies?.has(id))try{const details=await catalogDetails(id);o=o?{...details,title:o.title}:details;}catch(_){}
    if(!o)return cb({error:'Não consegui consultar o título agora. Tente de novo ou adicione pelo nome.'});
    if (!o.title || o.id !== id) return cb({ error: 'Filme não encontrado.' });
    const rr = rooms[s.room]; if (rr !== r) return cb({error:'Você saiu da sala.'}); if(rr.poll.length >= 12)return cb({error:'A lista já tem 12 filmes.'}); const existing=rr.poll.find(x=>x.mid===id); if(existing){if(!existing.voters.includes(s.id))existing.voters.push(s.id);io.to(s.room).emit('poll',pl(rr));return cb({ok:true,dup:true});}
    rr.poll.push({ id: Date.now() + Math.random().toString(36).slice(2, 5), mid: id, title: o.title, year: o.year, poster: o.poster, by: s.name, voters: [s.id] });
    io.to(s.room).emit('poll', pl(rr)); cb({ ok: true });
  });
  s.on('vote', id => {
    const r = rooms[s.room]; if (!r) return;
    const o = r.poll.find(x => x.id === id); if (!o) return;
    const i = o.voters.indexOf(s.id); if (i < 0) o.voters.push(s.id); else o.voters.splice(i, 1);
    io.to(s.room).emit('poll', pl(r));
  });
  s.on('poll-clear', () => { const r = rooms[s.room]; if (r && isMod(r, s.id)) { r.poll = []; io.to(s.room).emit('poll', []); } });

  const live = x => x.voters.filter(id => { const t = io.sockets.sockets.get(id); return t && t.room === s.room; }).length;
  const playFrom = (r, i) => {
    const [it] = r.queue.splice(i, 1), src = it.src;
    r.state = { src, playing: false, time: 0, at: Date.now() };
    r.stats.watched.push(src); io.to(s.room).emit('source', src); io.to(s.room).emit('queue', ql(r));
  };
  s.on('jam-add', async id => {
    const r = rooms[s.room], room = s.room; id = String((id && id.id) || id || '');
    if (!r || !/^[\w-]{11}$/.test(id)) return;
    r.jam = r.jam || { q: [], cur: null, skips: new Set() };
    if (r.jam.q.length >= JAM_MAX) return s.emit('jam-err', 'A fila do Jam está cheia (' + JAM_MAX + ' músicas).');
    const title = await ytTitle(id);
    if (!title) return s.emit('jam-err', 'Não consegui validar esse link (vídeo privado, bloqueado ou fora do ar).');
    if (rooms[room] !== r || r.jam.q.length >= JAM_MAX) return;
    const it = { qid: Math.random().toString(36).slice(2, 9), id, title, by: s.name, byId: s.id };
    if (!r.jam.cur) { r.jam.q.push(it); jamNext(r); } else r.jam.q.push(it);
    jamPush(room);
  });
  s.on('jam-remove', qid => {
    const r = rooms[s.room], j = r && r.jam; if (!j) return;
    const it = j.q.find(x => x.qid === String(qid));
    if (!it || (it.byId !== s.id && !isMod(r, s.id))) return;
    j.q = j.q.filter(x => x !== it); jamPush(s.room);
  });
  s.on('jam-ended', p => { // a musica acabou (ou nao tocou): qualquer pessoa avisa; so a primeira conta
    const r = rooms[s.room], j = r && r.jam; if (!j || !j.cur || !p || j.cur.qid !== String(p.qid)) return;
    if (r.locked && !isMod(r, s.id)) return; // com controles bloqueados, so o anfitriao avanca
    if (!p.err && j.cur.playing && j.cur.pos + (Date.now() - j.cur.at) / 1000 < 5) return; // fim "cedo demais" nao vale
    jamNext(r); jamPush(s.room);
  });
  s.on('jam-skip', qid => { // anfitriao pula direto; os outros votam (maioria da sala)
    const r = rooms[s.room], j = r && r.jam; if (!j || !j.cur || j.cur.qid !== String(qid)) return;
    if (!isMod(r, s.id)) { j.skips.add(s.id); if (j.skips.size < Math.max(1, Math.ceil(users(s.room).length / 2))) return jamPush(s.room); }
    jamNext(r); jamPush(s.room);
  });
  s.on('jam-ctl', p => { // tocar/pausar para todos
    const r = rooms[s.room], j = r && r.jam; if (!j || !j.cur || !can(s) || !p || typeof p !== 'object') return;
    j.cur.playing = !!p.playing; j.cur.pos = Math.max(0, Math.min(+p.pos || 0, 1e5)); j.cur.at = Date.now();
    jamPush(s.room);
  });
  s.on('jam-play', qid => { // tocar agora uma musica da fila
    const r = rooms[s.room], j = r && r.jam; if (!j || !can(s)) return;
    const it = j.q.find(x => x.qid === String(qid)); if (!it) return;
    j.q = j.q.filter(x => x !== it); j.q.unshift(it); jamNext(r); jamPush(s.room);
  });
  s.on('queue-add', (src,ack) => {
    ack=typeof ack==='function'?ack:()=>{};
    const r = rooms[s.room]; src = cleanSrc(src, false);
    if (!r || !src || r.queue.length >= QUEUE_MAX) return ack({error:'Fonte inválida, sala indisponível ou fila cheia.'});
    const it = { qid: Math.random().toString(36).slice(2, 9), src, title: srcTitle(src), by: s.name, byId: s.id, voters: [] };
    r.queue.push(it); io.to(s.room).emit('queue', ql(r));ack({ok:true});
    if (src.kind === 'yt') ytTitle(src.id).then(t => { if (t && r.queue.includes(it)) { it.title = t; io.to(s.room).emit('queue', ql(r)); } });
  });
  s.on('queue-add-many', ids => { // playlist do YouTube: o navegador le a lista e manda so os codigos (validados aqui)
    const r = rooms[s.room], room = s.room; if (!r || !Array.isArray(ids)) return;
    const seen = new Set(r.queue.filter(x => x.src.kind === 'yt').map(x => x.src.id)), fresh = [];
    for (const raw of ids.slice(0, 200)) { const id = String(raw); if (/^[\w-]{11}$/.test(id) && !seen.has(id)) { seen.add(id); fresh.push(id); } }
    const items = fresh.slice(0, Math.max(0, QUEUE_MAX - r.queue.length)).map(id => ({ qid: Math.random().toString(36).slice(2, 9), src: { kind: 'yt', id }, title: 'Vídeo do YouTube', by: s.name, byId: s.id, voters: [] }));
    if (!items.length) return;
    r.queue.push(...items); io.to(room).emit('queue', ql(r));
    (async () => { // nomes dos videos, 4 de cada vez, aparecendo na fila aos poucos
      for (let i = 0; i < items.length; i += 4) {
        await Promise.all(items.slice(i, i + 4).map(async it => { const t = await ytTitle(it.src.id); if (t) it.title = t; }));
        if (rooms[room] !== r) return; io.to(room).emit('queue', ql(r));
      }
    })();
  });
  s.on('queue-clear', () => { const r = rooms[s.room]; if (r && isMod(r, s.id) && r.queue.length) { r.queue = []; io.to(s.room).emit('queue', ql(r)); } });
  s.on('queue-vote', qid => {
    const r = rooms[s.room], it = r && r.queue.find(x => x.qid === qid); if (!it) return;
    const i = it.voters.indexOf(s.id); if (i < 0) it.voters.push(s.id); else it.voters.splice(i, 1);
    io.to(s.room).emit('queue', ql(r));
  });
  s.on('queue-move', ({ qid, dir } = {}) => {
    const r = rooms[s.room]; if (!r || !can(s)) return;
    const i = r.queue.findIndex(x => x.qid === qid), j = i + (dir === 'up' ? -1 : dir === 'down' ? 1 : 0);
    if (i < 0 || j < 0 || j >= r.queue.length || i === j) return;
    [r.queue[i], r.queue[j]] = [r.queue[j], r.queue[i]]; io.to(s.room).emit('queue', ql(r));
  });
  s.on('queue-remove', qid => {
    const r = rooms[s.room]; if (!r) return;
    const i = r.queue.findIndex(x => x.qid === qid); if (i < 0) return;
    if (!isMod(r, s.id) && r.queue[i].byId !== s.id) return; // so o anfitriao ou quem adicionou
    r.queue.splice(i, 1); io.to(s.room).emit('queue', ql(r));
  });
  s.on('queue-play', qid => {
    const r = rooms[s.room]; if (!r || !can(s)) return;
    const i = r.queue.findIndex(x => x.qid === qid); if (i >= 0) playFrom(r, i);
  });
  s.on('queue-next', () => { // toca o mais votado; empate ou sem votos: o primeiro da fila
    const r = rooms[s.room]; if (!r || !can(s) || !r.queue.length) return;
    let best = 0, bv = -1; r.queue.forEach((x, i) => { const v = live(x); if (v > bv) { bv = v; best = i; } });
    playFrom(r, best);
  });

  s.on('room-ready', on => {
    const r = rooms[s.room]; if (!r || typeof on !== 'boolean' || !limit(s,'ready',12,10000)) return;
    r.readyUsers ||= new Set(); if (on) r.readyUsers.add(s.id); else r.readyUsers.delete(s.id);
    io.to(s.room).emit('room-ready', readyView(r,s.room));
  });
  s.on('break', ({ secs, label } = {}) => {
    const r = rooms[s.room]; if (!r || !can(s)) return;
    const duration=Math.max(0,Math.min(Math.round(Number(secs)||0),7200)); if(!duration)return;
    startRoomBreak(r,s.room,duration,label==='Intervalo'?'Intervalo':'Sessão começa em');
  });
  s.on('break-cancel', () => {
    const r=rooms[s.room]; if(!r||!can(s)||!r.breakState)return;
    delete r.breakState; io.to(s.room).emit('break-cancel');
  });
  s.on('go321', () => {
    const r=rooms[s.room]; if(!r||!can(s)||!limit(s,'go321',2,10000))return;
    startRoomCount(r,s.room,s.id);
  });
  s.on('puzzle-start', choice => {
    const r = rooms[s.room];
    const {revision, cover, size = 3} = choice ?? {};
    if (!r || (r.puzzle?.revision ?? 0)!==revision || (r.puzzle && !r.puzzle.solved && !isMod(r,s.id)) ||
        typeof cover!=='string' || !puzzles.sizes.includes(size) || !limit(s,'puzzle-start',4,10000)) return;
    const artwork = puzzles.images.has(cover) ? null : integrations.museumItem(cover);
    if (!artwork && !puzzles.images.has(cover)) return s.emit('puzzle-error','Não foi possível abrir esta obra. Escolha outra imagem.');
    const tiles = Array.from({length: size * size}, (_, index) => index);
    for (let index = tiles.length - 1; index > 0; index--) {
      const other = crypto.randomInt(index + 1);
      [tiles[index], tiles[other]] = [tiles[other], tiles[index]];
    }
    const round = revision + 1;
    r.puzzle = {cover, ...(artwork ? {artwork} : {}), size, tiles, round, revision: round, placed: Array(tiles.length).fill(false), count: 0, solved: false};
    r.puzzleVotes?.clear();
    io.to(s.room).emit('puzzle-votes',[]);
    io.to(s.room).emit('puzzle', r.puzzle);
  });
  s.on('puzzle-vote',choice=>{
    const r=rooms[s.room];
    const {cover,size,round}=choice ?? {};
    if (!r || round!==(r.puzzle?.round ?? 0) || typeof cover!=='string' ||
        !puzzles.sizes.includes(size) || !limit(s,'puzzle-vote',10,10000)) return;
    const title=(puzzles.images.get(cover) ?? integrations.museumItem(cover))?.title;
    if (!title) return;
    r.puzzleVotes ??= new Map();
    r.puzzleVotes.set(s.id,{cover,size,title});
    io.to(s.room).emit('puzzle-votes',puzzleVoteView(r,s.room));
  });
  s.on('puzzle-preview',move=>{
    const puzzle=rooms[s.room]?.puzzle;
    if (!puzzle || puzzle.solved || move?.round!==puzzle.round || !limit(s,'puzzle-preview',14,2000)) return;
    const {piece,slot}=move;
    if (!Number.isInteger(piece) || puzzle.placed[piece]!==false ||
        (slot!==null && (!Number.isInteger(slot) || puzzle.placed[slot]===undefined))) return;
    s.to(s.room).volatile.emit('puzzle-preview',{id:s.id,name:s.name,round:puzzle.round,piece,slot});
  });
  s.on('puzzle-place', move => {
    const puzzle = rooms[s.room]?.puzzle;
    if (!puzzle || puzzle.solved || move?.round !== puzzle.round ||
        !limit(s, 'puzzle-place', 20, 5000)) return;
    const {piece, slot} = move;
    if (!Number.isInteger(piece) || piece !== slot || puzzle.placed[piece] !== false) return;
    puzzle.placed[piece] = true;
    puzzle.count++;
    puzzle.revision++;
    puzzle.solved = puzzle.count === puzzle.tiles.length;
    io.to(s.room).emit('puzzle', puzzle);
  });
  s.on('cinema-team',(team,ack)=>{
    const r=rooms[s.room];
    if (typeof ack!=='function' || !r || !['Pipoca','Claquete'].includes(team)) return;
    if (r.cinema?.quick===r.quick && r.quick?.answer===null) return ack({ok:false});
    r.cinemaTeams ??= new Map();
    r.cinemaTeams.set(s.id,team);
    ack({ok:true});
  });
  s.on('cinema-quiz', ack=>{
    if (typeof ack!=='function') return;
    const r=rooms[s.room];
    if (!r || !isMod(r,s.id) || !limit(s,'cinema-quiz',8,60000)) return ack({error:'Só o anfitrião ou coanfitrião pode abrir a próxima rodada.'});
    if (r.quick?.answer===null && r.quick.scored) return ack({error:'Revele a resposta do palpite atual antes de continuar.'});
    const i=((r.cinemaIndex ?? -1)+1)%voiceChat.QUIZZES.length;
    const quiz=voiceChat.QUIZZES[i];
    r.cinemaIndex=i;
    r.quick={q:quiz.q,opts:quiz.opts.slice(),votes:{},scored:true,answer:null};
    const live=io.sockets.adapter.rooms.get(s.room);
    const teams=new Map([...(r.cinemaTeams ?? [])].filter(([id])=>live?.has(id)));
    r.cinema={quick:r.quick,answer:quiz.answer,teams};
    r.teamScore ??= {Pipoca:0,Claquete:0};
    io.to(s.room).emit('quick',qv(r));
    ack({ok:true});
  });
  s.on('quick-new', q => {
    const r = rooms[s.room]; if (!r || !q || !Array.isArray(q.opts)) return;
    if ((q.scored && !isMod(r,s.id)) || (r.cinema?.quick===r.quick && r.quick?.answer===null)) return;
    const opts = q.opts.slice(0, 6).map(x => String(x).slice(0, 40)).filter(Boolean);
    if (opts.length < 2) return;
    r.quick = { q: String(q.q).slice(0, 100), opts, votes: {}, scored: !!q.scored, answer: null };
    io.to(s.room).emit('quick', qv(r));
  });
  s.on('quick-vote', i => {
    const r = rooms[s.room]; if (!r || !r.quick || r.quick.answer !== null || !Number.isInteger(i) || r.quick.opts[i] === undefined) return;
    r.quick.votes[s.id] = i; io.to(s.room).emit('quick', qv(r));
  });
  s.on('quick-reveal', i => {
    const r = rooms[s.room]; if (!r || !r.quick || !isMod(r, s.id) || r.quick.answer !== null) return;
    const answer=r.cinema?.quick===r.quick ? r.cinema.answer : i;
    if (Number.isInteger(answer)) revealRoomQuick(r,s.room,answer);
  });
  s.on('recap', () => {
    const r = rooms[s.room]; if (r && isMod(r, s.id)) io.to(s.room).emit('recap', { stats: r.stats, score: r.score });
  });

  /* ---------- transmissao de tela/arquivo: so uma pessoa por vez ---------- */
  s.on('share-start', (options, ack) => {
    if (typeof options === 'function') { ack=options; options=null; }
    const r = rooms[s.room], reply = typeof ack === 'function' ? ack : () => {};
    if (!r || (r.sharer && r.sharer !== s.id) || !can(s)) {
      reply({ok:false}); return s.emit('share-denied');
    }
    if (r.livekitRoom) livekit.end(r.livekitRoom);
    r.sharer = s.id;
    r.livekitRoom = livekit.enabled && options?.livekit === true ? livekit.newRoom() : null;
    const transport = r.livekitRoom ? 'livekit' : 'p2p';
    reply({ok:true,transport}); s.to(s.room).emit('share-active', {id:s.id,transport});
  });
  s.on('livekit-share-token', async (request, ack) => {
    if (typeof ack !== 'function') return;
    const r=rooms[s.room], lkRoom=r?.livekitRoom, sharer=r?.sharer;
    if (!lkRoom || !sharer || request?.sharer!==sharer || !s.rooms.has(s.room) || !limit(s,'livekit-token',8,60000)) return ack({ok:false});
    try {
      const auth=await livekit.token(lkRoom,s.id,s.id===sharer);
      if (!s.connected || rooms[s.room]!==r || r.livekitRoom!==lkRoom) return ack({ok:false});
      ack({ok:true,...auth});
    } catch (_) { ack({ok:false}); }
  });
  s.on('share-stop', () => {
    const r = rooms[s.room];
    if (r && r.sharer === s.id) { livekit.end(r.livekitRoom); r.livekitRoom=null; r.sharer = null; s.to(s.room).emit('share-stop'); }
  });
  s.on('astat', ok => { // quem assiste avisa quem transmite se o som esta chegando
    const r = rooms[s.room]; if (!r || !r.sharer || r.sharer === s.id) return;
    const t = io.sockets.sockets.get(r.sharer); if (t) t.emit('astat', { id: s.id, ok: !!ok });
  });
  s.on('signal', ({ to, data } = {}) => {
    const r = rooms[s.room], t = io.sockets.sockets.get(to);
    if (!r || r.livekitRoom || !t || t.room !== s.room || !data || typeof data !== 'object') return;
    if (r.sharer !== s.id && r.sharer !== to) return;
    if (data.sdp && data.sdp.type === 'offer' && r.sharer !== s.id) return; // so quem transmite pode ofertar
    t.emit('signal', { from: s.id, data });
  });

  /* ---------- voz ---------- */
  s.on('voice-join', () => {
    const r = rooms[s.room]; if (!r) return;
    if (r.voice.size >= MAX_VOICE && !r.voice.has(s.id)) return s.emit('voice-full');
    const list = [...r.voice].filter(id => id !== s.id); r.voice.add(s.id);
    s.emit('voice-list', list); s.emit('cam-list', [...(r.cams || [])]); s.to(s.room).emit('voice-state', { id: s.id, on: true });
  });
  s.on('voice-leave', () => {
    const r = rooms[s.room]; if (!r) return;
    if (r.puzzleVotes?.delete(s.id)) io.to(s.room).emit('puzzle-votes',puzzleVoteView(r,s.room));
    r.cinemaTeams?.delete(s.id);
    s.to(s.room).emit('poll-streaming-changed');
    r.voice.delete(s.id); if (r.cams) r.cams.delete(s.id); s.to(s.room).emit('voice-state', { id: s.id, on: false });
  });
  s.on('vsignal', ({ to, data } = {}) => {
    const r = rooms[s.room], t = io.sockets.sockets.get(to);
    if (!r || !t || t.room !== s.room || !data || typeof data !== 'object' || !r.voice.has(s.id)) return;
    t.emit('vsignal', { from: s.id, data });
  });

  /* ---------- roleta, camera e desenho ---------- */
  s.on('roulette', () => { // sorteia entre os filmes sugeridos; o servidor escolhe para todos verem o mesmo resultado
    const r = rooms[s.room]; if (!r || !can(s) || r.poll.length < 2) return;
    if (r.spinUntil && Date.now() < r.spinUntil) return;
    r.spinUntil = Date.now() + 9000;
    io.to(s.room).emit('roulette', { items: r.poll.map(o => o.title), idx: crypto.randomInt(r.poll.length), by: s.name });
  });
  s.on('cam', on => { // so avisa que a camera ligou/desligou; o video vai direto entre as pessoas (WebRTC)
    const r = rooms[s.room]; if (!r || !r.voice.has(s.id)) return;
    r.cams = r.cams || new Set(); if (on) r.cams.add(s.id); else r.cams.delete(s.id);
    s.to(s.room).emit('cam', { id: s.id, on: !!on });
  });
  s.on('draw', d => { // traco na tela: valida tudo e repassa
    if (!s.room || !rooms[s.room] || !d || typeof d !== 'object' || !Array.isArray(d.p) || !d.p.length || d.p.length > 30) return;
    const p = [];
    for (const q of d.p) {
      if (!Array.isArray(q)) return;
      const x = Number(q[0]), y = Number(q[1]);
      if (!(x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) return;
      p.push([Math.round(x), Math.round(y)]);
    }
    s.to(s.room).emit('draw', { id: s.id, sid: (Number(d.sid) | 0) % 1000000, c: /^#[0-9a-f]{6}$/i.test(d.c) ? d.c : '#ffffff', w: Math.min(12, Math.max(1, Number(d.w) || 4)), p });
  });
  s.on('draw-clear', () => { if (s.room && rooms[s.room]) s.to(s.room).emit('draw-clear', s.id); });

  s.on('invite', async uname => { // convida um amigo (online e visivel) para a sala em que estou
    if (!pool || !s.user || !s.room || !rooms[s.room]) return;
    const name = String(uname || '').slice(0, 20).toLowerCase(); if (!/^[a-z0-9_]{3,20}$/.test(name)) return;
    try {
      const t = (await q('SELECT id, username, invisible FROM users WHERE username_lc = $1', [name])).rows[0];
      if (!t || t.invisible || !limit(s, 'inv' + t.id, 2, 60000)) return;
      const [a, b] = pair(s.user.id, t.id);
      if (!(await q("SELECT 1 FROM friendships WHERE a = $1 AND b = $2 AND status = 'accepted'", [a, b])).rows.length) return;
      if ((await q('SELECT 1 FROM blocks WHERE (blocker = $1 AND blocked = $2) OR (blocker = $2 AND blocked = $1)', [s.user.id, t.id])).rows.length) return;
      const ss = sockOf(t.id).filter(k => k.room !== s.room);
      ss.forEach(k => k.emit('invite', { from: s.user.username, room: s.room }));
      const sent=ss.length||await push.send(t.id,'room',s.room);
      s.emit('invite-sent', { username: t.username, n: sent });
    } catch (e) {}
  });
  s.on('disconnect', reason => {
    if (s.user && presence.has(s.user.id)) { const st = presence.get(s.user.id); st.delete(s); if (!st.size) presence.delete(s.user.id); }
    if (pool && s.user) {
      if (s.hid) pool.query('UPDATE history SET left_at = now() WHERE id = $1', [s.hid]).catch(() => {});
      if (s.msgs) pool.query('UPDATE users SET msg_count = msg_count + $1 WHERE id = $2', [s.msgs, s.user.id]).catch(() => {});
    }
    if (!s.room) return;
    s.to(s.room).emit('user-left', s.id);
    const r = rooms[s.room], left = users(s.room);
    if (!r) return;
    if (r.livekitRoom) {
      if (r.sharer === s.id || !left.length) { livekit.end(r.livekitRoom); r.livekitRoom=null; }
      else livekit.remove(r.livekitRoom,s.id);
    }
    if (!left.length) {
      // Keep the room for a short network interruption, not an explicit leave.
      // Stale peer IDs must never inherit privileges or an active media stream.
      if (!stopping && ['transport close','transport error','ping timeout'].includes(reason)) {
        r.voice.clear(); r.cams?.clear(); r.readyUsers?.clear(); r.mods?.clear();
        r.sharer=null; r.host=null;
        const code=s.room;
        r.reconnectTimer=setTimeout(()=>{
          if(rooms[code]===r&&!users(code).length){delete rooms[code];dropSnap(code);}
        },60000).unref();
      } else { delete rooms[s.room]; if (!stopping) dropSnap(s.room); }
      return;
    }
    r.voice.delete(s.id); if (r.cams) r.cams.delete(s.id);
    r.readyUsers?.delete(s.id); io.to(s.room).emit('room-ready', readyView(r,s.room));
    if (r.sharer === s.id) { r.sharer = null; s.to(s.room).emit('share-stop'); }
    const wasMod = !!(r.mods && r.mods.delete(s.id));
    if (r.host === s.id) { // o anfitriao saiu: um co-anfitriao herda a sala (senao, o primeiro que sobrou)
      const nx = left.find(u => r.mods && r.mods.has(u.id)) || left[0];
      if (r.mods) r.mods.delete(nx.id);
      r.host = nx.id; io.to(s.room).emit('host', pub(r));
    } else if (wasMod) io.to(s.room).emit('host', pub(r));
  });
});


  server.flushRooms = flushRooms;
  return server;
}

if (require.main === module) {
  let pool = null;
  const url = process.env.DATABASE_URL;
  if (url && Pool) {
    const dbUrl = new URL(url);
    const ca = process.env.DATABASE_CA_CERT;
    let ssl = ['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) ? false : { rejectUnauthorized: false };
    if (ca && dbUrl.hostname.endsWith('.aivencloud.com')) {
      // pg-connection-string replaces explicit SSL options when these URL parameters are present.
      // Use the Aiven project CA, validating both the certificate chain and the server hostname.
      for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) dbUrl.searchParams.delete(key);
      ssl = { ca, rejectUnauthorized: true };
    }
    pool = new Pool({ connectionString: dbUrl.toString(), ssl, max: 5 });
    pool.on('error', e => console.error('pg:', e.message));
  } else console.log('Contas desativadas (sem DATABASE_URL ou sem o pacote pg).');
  const PORT = process.env.PORT || 3000;
  build(pool).listen(PORT, () => console.log('Cine Sofá rodando em http://localhost:' + PORT));
}
module.exports = build;
