'use strict';
const fs = require('fs');
const { Pool } = require('pg');
const { decodeBackup, restoreBackup } = require('../backup');
(async ()=>{
  const [mode, file, confirm] = process.argv.slice(2);
  if (!['verify','restore'].includes(mode) || !file || (mode==='restore' && confirm!=='--empty-database')) throw new Error('Uso: node scripts/backup-restore.js verify arquivo.csbackup | restore arquivo.csbackup --empty-database');
  const pass = process.env.CINESOFA_BACKUP_PASSWORD;
  if (!pass) throw new Error('Defina CINESOFA_BACKUP_PASSWORD no seu terminal sem compartilhar a senha.');
  const decoded = await decodeBackup(fs.readFileSync(file),pass);
  const counts = Object.fromEntries(decoded.manifest.tables.map(t=>[t,decoded.records.filter(r=>r.table===t).length]));
  console.log('Arquivo autenticado e descriptografado. Criado em:',decoded.manifest.createdAt);
  console.log('Contagens por tabela:',counts);
  if (mode==='verify') return;
  const url=process.env.RESTORE_DATABASE_URL;
  if (!url || url===process.env.DATABASE_URL) throw new Error('Defina RESTORE_DATABASE_URL para uma base separada, inicializada e vazia.');
  const pool=new Pool({connectionString:url,max:1});
  try { await restoreBackup(pool,decoded); console.log('Restauração concluída. Usuários precisam entrar novamente.'); }
  finally { await pool.end(); }
})().catch(e=>{console.error('Falha:',e.message);process.exitCode=1;});
