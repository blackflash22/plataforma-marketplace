import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createSecurity} from '../security.mjs';

function setup({production=false}={}){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,password_hash TEXT);CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER NOT NULL);INSERT INTO users VALUES('u','teste@exemplo.com','oldhash')");
 let current=Date.parse('2026-11-28T12:00:00Z');const logs=[];
 const security=createSecurity(db,{now:()=>current,production,resetLogger:s=>logs.push(s)});
 const request=async(path,method,payload,user,headers={})=>{
  const req=Readable.from(payload?[Buffer.from(JSON.stringify(payload))]:[]);
  req.method=method;req.headers=headers;req.socket={remoteAddress:'127.0.0.1'};
  let status=0,data,headerValues={};
  const res={setHeader(k,v){headerValues[k]=v},writeHead(n){status=n},end(v){data=JSON.parse(v)}};
  if(path==='/api/auth/forgot-password'||path==='/api/auth/reset-password')await security.resetHandler(req,res,path,{hashPassword:s=>'HASHED:'+s});
  else await security.sessionsHandler(req,res,path,user?{id:user}:null);
  return {status,data,headers:headerValues};
 };
 return {db,security,request,logs,advance:ms=>{current+=ms},time:()=>current};
}
test('recuperação com token de uso único, expiração e revogação de sessão',async()=>{
 const f=setup();
 try{
  const first=await f.request('/api/auth/forgot-password','POST',{email:'teste@exemplo.com'});
  assert.equal(first.status,200);
  assert.equal(f.logs.length,1);
  const token=f.logs[0].match(/token=([a-f0-9]{64})/)[1];
  const wrong=await f.request('/api/auth/reset-password','POST',{token:'f'.repeat(64),password:'novaSenha123456'});
  assert.equal(wrong.status,400);
  f.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('hashsession','u',f.time()+100000);
  const success=await f.request('/api/auth/reset-password','POST',{token,password:'novaSenha123456'});
  assert.equal(success.status,200);
  assert.equal(f.db.prepare("SELECT password_hash FROM users WHERE id='u'").get().password_hash,'HASHED:novaSenha123456');
  assert.equal(f.db.prepare("SELECT COUNT(*) n FROM sessions").get().n,0);
  const replay=await f.request('/api/auth/reset-password','POST',{token,password:'outraSenha123456'});
  assert.equal(replay.status,400);
  const unknown=await f.request('/api/auth/forgot-password','POST',{email:'naoexiste@exemplo.com'});
  assert.equal(unknown.status,200);
  assert.equal(unknown.data.notice,first.data.notice);
 }finally{f.db.close()}
});
test('recuperação expira, modo produção não emite token e limitador impede abuso',async()=>{
 const f=setup();
 try{
  await f.request('/api/auth/forgot-password','POST',{email:'teste@exemplo.com'});
  const token=f.logs[0].match(/token=([a-f0-9]{64})/)[1];
  f.advance(16*60000);
  assert.equal((await f.request('/api/auth/reset-password','POST',{token,password:'senhaDezesseis123'})).status,400);
  const cross={method:'POST',headers:{origin:'https://evil.example',host:'localhost:3000'}};
  assert.equal(f.security.sameOrigin(cross),false);
  assert.equal(f.security.sameOrigin({method:'POST',headers:{origin:'http://localhost:3000',host:'localhost:3000'}}),true);
  assert.equal(f.security.sameOrigin({method:'POST',headers:{host:'localhost:3000','sec-fetch-site':'cross-site'}}),false);
  const limiter={socket:{remoteAddress:'192.0.2.1'}};
  assert.equal(f.security.limit(limiter,'test',2,60000),false);
  assert.equal(f.security.limit(limiter,'test',2,60000),false);
  assert.equal(f.security.limit(limiter,'test',2,60000),true);
  f.advance(60001);
  assert.equal(f.security.limit(limiter,'test',2,60000),false);
 }finally{f.db.close()}
 const prod=setup({production:true});
 try{
  assert.equal((await prod.request('/api/auth/forgot-password','POST',{email:'teste@exemplo.com'})).status,200);
  assert.equal(prod.logs.length,0);
  assert.equal((await prod.request('/api/auth/reset-password','POST',{token:'a'.repeat(64),password:'novaSenha123456'})).status,503);
 }finally{prod.db.close()}
});
test('encerrar todas as sessões depende de autenticação',async()=>{
 const f=setup();
 try{
  f.db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('abc','u',f.time()+500000);
  assert.equal((await f.request('/api/auth/revoke-sessions','POST',{},null)).status,401);
  assert.equal((await f.request('/api/auth/sessions','GET',null,'u')).data.sessions.length,1);
  const out=await f.request('/api/auth/revoke-sessions','POST',{},'u');
  assert.equal(out.status,200);
  assert.match(out.headers['Set-Cookie'],/Max-Age=0/);
  assert.equal((await f.request('/api/auth/sessions','GET',null,'u')).data.sessions.length,0);
 }finally{f.db.close()}
});

test('produção sem provedor de e-mail: reset bloqueado; com provedor: envia link e permite trocar',async()=>{
 // sem mailer configurado
 const sem=setup({production:true});
 const r1=await sem.request('/api/auth/forgot-password','POST',{email:'teste@exemplo.com'});
 assert.equal(r1.status,200);
 assert.equal(sem.logs.length,0); // nada de link em log em produção
 const r2=await sem.request('/api/auth/reset-password','POST',{token:'a'.repeat(64),password:'novaSenha123456'});
 assert.equal(r2.status,503);
 // com mailer configurado (envio simulado em memória)
 const enviados=[];
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT,password_hash TEXT,name TEXT);CREATE TABLE sessions(token_hash TEXT PRIMARY KEY,user_id TEXT,expires INTEGER NOT NULL);INSERT INTO users VALUES('u','teste@exemplo.com','oldhash','Teste')");
 const mailer={configured:true,send:async m=>{enviados.push(m);return{ok:true}}};
 const sec=createSecurity(db,{production:true,mailer});
 const req=Readable.from([Buffer.from(JSON.stringify({email:'teste@exemplo.com'}))]);
 req.method='POST';req.headers={host:'app.exemplo.com'};req.socket={remoteAddress:'1.1.1.1'};
 let status=0;const res={writeHead(n){status=n},end(){}};
 await sec.resetHandler(req,res,'/api/auth/forgot-password',{hashPassword:s=>'H:'+s});
 await new Promise(r=>setTimeout(r,10)); // send é assíncrono
 assert.equal(status,200);
 assert.equal(enviados.length,1);
 assert.match(enviados[0].html,/reset\.html\?token=[a-f0-9]{64}/);
 assert.equal(enviados[0].to,'teste@exemplo.com');
 const token=enviados[0].html.match(/token=([a-f0-9]{64})/)[1];
 const req2=Readable.from([Buffer.from(JSON.stringify({token,password:'novaSenha123456'}))]);
 req2.method='POST';req2.headers={host:'app.exemplo.com'};req2.socket={remoteAddress:'1.1.1.1'};
 let status2=0;const res2={writeHead(n){status2=n},end(){}};
 await sec.resetHandler(req2,res2,'/api/auth/reset-password',{hashPassword:s=>'H:'+s});
 assert.equal(status2,200);
 assert.equal(db.prepare("SELECT password_hash FROM users WHERE id='u'").get().password_hash,'H:novaSenha123456');
});
