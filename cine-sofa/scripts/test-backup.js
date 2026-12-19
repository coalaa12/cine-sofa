'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {createBackup,decodeBackup,restoreBackup,TABLES}=require('../backup');
test('encrypted synthetic snapshot, wrong password, tampered file, restore guard', async()=>{
  const fixture={users:[{id:1,username:'demo',email:'sample@example.invalid'}],stickers:[{id:5,user_id:1,data:'\\x010203'}]};
  let cursor, sent, occupied=false, writes=[];
  const pool={connect:async()=>({
    async query(sql, params=[]){
      if(sql.startsWith('DECLARE')){cursor=/"([a-z_]+)" t$/.exec(sql)[1];sent=false;}
      if(sql.startsWith('FETCH')){if(sent)return {rows:[]};sent=true;return {rows:(fixture[cursor]||[]).map(row=>({row:JSON.stringify(row)}))};}
      if(sql.startsWith('SELECT EXISTS'))return {rows:[{occupied}]};
      if(sql.startsWith('INSERT INTO'))writes.push(JSON.parse(params[0]));
      return {rows:[]};
    },release(){}
  })};
  const password='test-only-long-encryption-passphrase';
  const encrypted=await createBackup(pool,password);
  assert(!encrypted.includes(Buffer.from('sample@example.invalid')));
  const d=await decodeBackup(encrypted,password);
  assert.deepEqual(d.manifest.tables,TABLES);
  assert(!d.manifest.tables.includes('sessions'));
  assert.equal(d.records.find(x=>x.table==='stickers').row.data,'\\x010203');
  await assert.rejects(decodeBackup(encrypted,'bad password'));
  const altered=Buffer.from(encrypted);altered[altered.length-17]^=1;
  await assert.rejects(decodeBackup(altered,password));
  await restoreBackup(pool,d);
  assert.equal(writes.length,2);
  occupied=true;
  await assert.rejects(restoreBackup(pool,d),/não está vazia/);
  assert.equal(writes.length,2);
});
