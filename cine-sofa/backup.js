'use strict';
const crypto = require('crypto');
const zlib = require('zlib');
const { promisify } = require('util');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip), scrypt = promisify(crypto.scrypt);
const MAGIC = Buffer.from('CINESOFA-BACKUP-1\n');
const MAX = 40 * 1024 * 1024;
// Dados duráveis da aplicação, em ordem de dependências. Sessões de login são excluídas de propósito.
const LEGACY_TABLES = Object.freeze(['users','events','room_snap','friendships','blocks','stickers','favorites','movies','ratings','history']);
const CLUB_TABLES = Object.freeze([...LEGACY_TABLES,'clubs','club_members']);
const AGENDA_TABLES = Object.freeze([...CLUB_TABLES,'club_sessions','club_session_rsvps']);
const TABLES = Object.freeze([...AGENDA_TABLES,'film_diary','club_posts']);
const quote = v => '"' + v.replace(/"/g,'""') + '"';
async function derive(password, salt) {
  return scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}
async function createBackup(pool, password) {
  if (typeof password !== 'string' || password.length < 16 || password.length > 256) throw new Error('Senha de backup inválida.');
  const db = await pool.connect();
  let length = 0, chunks = [];
  const add = x => { length += Buffer.byteLength(x); if (length > MAX) throw new Error('Backup excede o limite de exportação pelo painel. Use pg_dump.'); chunks.push(x); };
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SET LOCAL statement_timeout = '25s'");
    add(JSON.stringify({ format:'cine-sofa-logical-v1', createdAt:new Date().toISOString(), tables:TABLES })+'\n');
    for (const table of TABLES) {
      // Cursor mantém o snapshot consistente e busca somente um pequeno lote de cada vez.
      await db.query('DECLARE cs_backup_cursor NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM ' + quote(table) + ' t');
      while (true) {
        const {rows} = await db.query('FETCH FORWARD 20 FROM cs_backup_cursor');
        for (const row of rows) add(JSON.stringify({table}) .slice(0,-1) + ',"row":' + row.row + '}\n');
        if (rows.length < 20) break;
      }
      await db.query('CLOSE cs_backup_cursor');
    }
    await db.query('COMMIT');
  } catch (err) { await db.query('ROLLBACK').catch(()=>{}); throw err; }
  finally { db.release(); }
  const plain = Buffer.from(chunks.join(''), 'utf8'); chunks = [];
  const compressed = await gzip(plain,{level:6}); plain.fill(0);
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), header = Buffer.concat([MAGIC,salt,iv]);
  const key = await derive(password,salt);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(header);
    return Buffer.concat([header,cipher.update(compressed),cipher.final(),cipher.getAuthTag()]);
  } finally { key.fill(0); compressed.fill(0); }
}
async function decodeBackup(file, password) {
  const start = MAGIC.length, offset = start + 28;
  if (!Buffer.isBuffer(file) || file.length < offset+16 || file.length > MAX + 65536 || !file.subarray(0,start).equals(MAGIC)) throw new Error('Arquivo de backup inválido.');
  const key = await derive(password,file.subarray(start,start+16));
  let compressed;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm',key,file.subarray(start+16,offset));
    decipher.setAAD(file.subarray(0,offset)); decipher.setAuthTag(file.subarray(-16));
    compressed = Buffer.concat([decipher.update(file.subarray(offset,-16)),decipher.final()]);
  } catch (_) { throw new Error('Senha incorreta ou arquivo adulterado.'); }
  finally { key.fill(0); }
  const plain = await gunzip(compressed,{maxOutputLength:MAX}); compressed.fill(0);
  try {
    const lines = plain.toString('utf8').trimEnd().split('\n');
    const manifest = JSON.parse(lines.shift());
    if (manifest.format !== 'cine-sofa-logical-v1' || ![TABLES,AGENDA_TABLES,CLUB_TABLES,LEGACY_TABLES].some(t=>JSON.stringify(manifest.tables)===JSON.stringify(t))) throw new Error('Versão de backup não suportada.');
    const records = lines.map(line=>JSON.parse(line));
    for (const rec of records) if (!manifest.tables.includes(rec.table) || !rec.row || typeof rec.row!=='object' || Array.isArray(rec.row)) throw new Error('Registro de backup inválido.');
    return {manifest,records};
  } finally { plain.fill(0); }
}
// Restauração explícita para uma base já inicializada e vazia. Nunca apaga nem substitui dados.
async function restoreBackup(pool, data) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('LOCK TABLE ' + [...TABLES,'sessions'].map(quote).join(', ') + ' IN ACCESS EXCLUSIVE MODE');
    for (const table of [...TABLES,'sessions']) {
      const check = await db.query('SELECT EXISTS(SELECT 1 FROM '+ quote(table) + ') AS occupied');
      if (check.rows[0].occupied) throw new Error('A base de destino não está vazia; restauração abortada.');
    }
    for (const table of TABLES) {
      for (const rec of data.records.filter(r=>r.table===table)) {
        // json_populate_record respeita tipos existentes, inclusive bytea, timestamps e jsonb.
        await db.query('INSERT INTO '+ quote(table) +' SELECT * FROM json_populate_record(NULL::'+quote(table)+', $1::json)',[JSON.stringify(table==='users' ? {share_profile:false,profile_cover:'cinema',...rec.row} : table==='clubs' ? {is_public:false,cover:'cinema',...rec.row} : rec.row)]);
      }
    }
    for (const table of ['users','stickers','history']) {
      await db.query("SELECT setval(pg_get_serial_sequence($1,'id'), GREATEST(COALESCE(MAX(id),1),1), COUNT(*)>0) FROM "+quote(table),[table]);
    }
    await db.query('COMMIT');
  } catch (err) { await db.query('ROLLBACK').catch(()=>{}); throw err; }
  finally { db.release(); }
}
module.exports={createBackup,decodeBackup,restoreBackup,TABLES};
