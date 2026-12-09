import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,copyFileSync,mkdirSync,readdirSync,rmSync,existsSync,statSync} from 'node:fs';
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
test('fluxo HTTP local: navegação, autenticação, CSRF, sessões e recuperação', {timeout:15000}, async()=>{
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-e2e-'));
 const files=readdirSync(origin).filter(n=>n.endsWith('.mjs')),assets=join(origin,'public');
 for(const file of files)copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(assets)){const src=join(assets,file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 let logs='';proc.stdout.on('data',b=>{logs+=String(b)});proc.stderr.on('data',b=>{logs+=String(b)});
 const cleanup=()=>{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})};
 try{
  let ready=false;
  for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
  assert.equal(ready,true,'servidor de teste inicializou');
  for(const path of ['/','/app.js','/style.css','/student.html','/students.html','/analytics.html','/reset.html','/reset.js'])assert.equal((await fetch(base+path)).status,200,path);
  let r=await fetch(base+'/api/me');assert.equal(r.status,401);
  r=await fetch(base+'/api/login',{method:'POST',headers:{Origin:'https://bad.example','Content-Type':'application/json'},body:'{}'});
  assert.equal(r.status,403);
  const unique='seguranca-'+Date.now()+'@example.com';
  r=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({name:'Teste Integração',email:unique,password:'senhaMuitoForte123'})});
  assert.equal(r.status,201);
  const cookie=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'/api/me',{headers:{Cookie:cookie}});
  assert.equal(r.status,200);
  const logged=await r.json();assert.equal(logged.user.email,unique);
  r=await fetch(base+'/api/auth/sessions',{headers:{Cookie:cookie}});
  assert.equal(r.status,200);assert.equal((await r.json()).sessions.length,1);
  r=await fetch(base+'/api/auth/forgot-password',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:unique})});
  assert.equal(r.status,200);
  for(let i=0;i<25&&!logs.includes('token=');i++)await delay(30);
  const token=logs.match(/token=([a-f0-9]{64})/)?.[1];
  assert.ok(token,'link local gerado apenas no terminal');
  r=await fetch(base+'/api/auth/reset-password',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({token,password:'novaSenhaSegura12345'})});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/me',{headers:{Cookie:cookie}});assert.equal(r.status,401);
  r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:unique,password:'novaSenhaSegura12345'})});
  assert.equal(r.status,200);
  const updated=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'/api/auth/revoke-sessions',{method:'POST',headers:{Cookie:updated,Origin:base}});
  assert.equal(r.status,200);
  r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:unique,password:'novaSenhaSegura12345'})});
  const produtor=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'/api/courses',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({title:'Curso Convite Teste'})});
  assert.equal(r.status,201);
  const curso=(await r.json()).id;
  const convidado='convidado-'+Date.now()+'@example.com';
  r=await fetch(base+'/api/courses/invite',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({course_id:curso,email:convidado,name:'Convidado Teste'})});
  assert.equal(r.status,200);
  const inv1=await r.json();assert.equal(inv1.created,true,'primeiro convite cria a conta');
  r=await fetch(base+'/api/courses/invite',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({course_id:curso,email:convidado})});
  const inv2=await r.json();assert.equal(inv2.created,false,'segundo convite usa a conta existente');
  r=await fetch(base+'/api/courses/invite',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({course_id:curso,email:'invalido'})});
  assert.equal(r.status,400,'e-mail inválido recusado');
  r=await fetch(base+'/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({current:'errada-errada',password:'senhaTrocada45678'})});
  assert.equal(r.status,400,'troca sem a senha atual correta é recusada');
  r=await fetch(base+'/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json',Origin:base,Cookie:produtor},body:JSON.stringify({current:'novaSenhaSegura12345',password:'senhaTrocada45678'})});
  assert.equal(r.status,200,'troca de senha autenticada com a senha atual');
  r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({email:unique,password:'senhaTrocada45678'})});
  assert.equal(r.status,200,'login com a senha trocada');
  r=await fetch(base+'/api/me',{headers:{Cookie:updated}});assert.equal(r.status,401);
 }finally{cleanup()}
});
