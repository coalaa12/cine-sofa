'use strict';
const fs = require('fs/promises');
const path = require('path');
const { Pool } = require('pg');
const { createBackup, decodeBackup } = require('../backup');
(async () => {
  const raw = process.env.CINESOFA_BACKUP_DATABASE_URL, password = process.env.CINESOFA_BACKUP_PASSWORD;
  const dir = process.env.CINESOFA_BACKUP_DIR;
  if (!raw || !password || !dir || password.length<16 || password.length>256) throw new Error('Configure URL externa do banco, senha de backup (16+ caracteres) e pasta de destino.');
  const url = new URL(raw);
  if (!['postgres:','postgresql:'].includes(url.protocol)) throw new Error('URL PostgreSQL inválida.');
  // Conexão externa obrigatoriamente com verificação TLS.
  url.searchParams.delete('ssl'); url.searchParams.delete('sslrootcert'); url.searchParams.delete('sslcert'); url.searchParams.delete('sslkey');
  url.searchParams.set('sslmode','verify-full');
  const pool = new Pool({connectionString:url.toString(),ssl:{rejectUnauthorized:true},connectionTimeoutMillis:12000,max:1});
  try {
    const encrypted=await createBackup(pool,password);
    const verified=await decodeBackup(encrypted,password);
    await fs.mkdir(dir,{recursive:true,mode:0o700});
    const output=path.join(dir,'cine-sofa-'+new Date().toISOString().replace(/[:.]/g,'-')+'.csbackup');
    const temp=output+'.partial';
    try { await fs.writeFile(temp,encrypted,{flag:'wx',mode:0o600}); await fs.rename(temp,output); }
    catch(err){await fs.unlink(temp).catch(()=>{});throw err;}
    console.log('Backup criptografado e autenticado gravado:',output);
    console.log('Tabelas verificadas:',verified.manifest.tables.length,'Registros:',verified.records.length);
  } finally { await pool.end(); }
})().catch(()=>{console.error('Falha no backup. Confira conexão TLS, credenciais e acesso à pasta. Nenhuma senha foi exibida.');process.exitCode=1;});
