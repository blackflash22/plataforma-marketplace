import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,copyFileSync,mkdirSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';

async function freePort(){
 const server=createServer();
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 await new Promise(resolve=>server.close(resolve));return port;
}
test('anti-compartilhamento: no máximo 3 sessões ativas; a mais antiga cai no 4o login',{timeout:20000},async()=>{
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-sessoes-'));
 const files=readdirSync(origin).filter(n=>n.endsWith('.mjs')),assets=join(origin,'public');
 for(const file of files)copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(assets)){const src=join(assets,file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 try{
  let ready=false;
  for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
  assert.equal(ready,true,'servidor de teste inicializou');
  const unique='sessoes-'+Date.now()+'@example.com';
  let r=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({name:'Teste Sessões',email:unique,password:'senhaMuitoForte123'})});
  assert.equal(r.status,201);
  const primeira=r.headers.get('set-cookie').split(';')[0];
  const H=()=>({'Content-Type':'application/json',Origin:base});
  // três logins adicionais (4 sessões no total, incluindo a do register)
  const cookies=[primeira];
  for(let i=0;i<3;i++){
   await delay(20); // garante ordem de expires
   r=await fetch(base+'/api/login',{method:'POST',headers:H(),body:JSON.stringify({email:unique,password:'senhaMuitoForte123'})});
   assert.equal(r.status,200);
   cookies.push(r.headers.get('set-cookie').split(';')[0]);
  }
  // só as 3 mais recentes seguem ativas
  r=await fetch(base+'/api/auth/sessions',{headers:{Cookie:cookies[3]}});
  assert.equal(r.status,200);
  assert.equal((await r.json()).sessions.length,3);
  // a sessão mais antiga (do register) foi derrubada
  r=await fetch(base+'/api/me',{headers:{Cookie:primeira}});
  assert.equal(r.status,401);
  // a mais recente continua válida
  r=await fetch(base+'/api/me',{headers:{Cookie:cookies[3]}});
  assert.equal(r.status,200);
 }finally{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})}
});
