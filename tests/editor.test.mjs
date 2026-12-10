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

// Sobe o app inteiro em pasta temporária e devolve helpers de chamada autenticada.
async function boot(){
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-iso-'));
 for(const file of readdirSync(origin).filter(n=>n.endsWith('.mjs')))copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(join(origin,'public'))){const src=join(origin,'public',file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 let logs='';proc.stdout.on('data',b=>{logs+=String(b)});proc.stderr.on('data',b=>{logs+=String(b)});
 let ready=false;
 for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
 assert.equal(ready,true,'servidor de teste inicializou');
 const cleanup=()=>{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})};
 const registrar=async rotulo=>{
  const mail=rotulo+'-'+Date.now()+'@example.com';
  const r=await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({name:rotulo,email:mail,password:'senhaMuitoForte123'})});
  assert.equal(r.status,201,'registro de '+rotulo);
  return r.headers.get('set-cookie').split(';')[0];
 };
 const api=async(cookie,method,path,body)=>{
  const r=await fetch(base+path,{method,headers:{Cookie:cookie,'Content-Type':'application/json',Origin:base},body:body?JSON.stringify(body):undefined});
  let data=null;try{data=await r.json()}catch{}
  return {status:r.status,data};
 };
 return {base,registrar,api,cleanup};
}


test('capa do curso: upload pelo dono, validação de conteúdo e isolamento', {timeout:20000}, async()=>{
 const {base,registrar,api,cleanup}=await boot();
 try{
  const dono=await registrar('dono-capa'),outro=await registrar('outro-capa');
  let r=await api(dono,'POST','/api/courses',{title:'Curso Capa',description:'x'});
  assert.equal(r.status,201);const curso=r.data.id;

  // PNG mínimo válido (magic bytes 89504e47).
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(200,7)]);
  const up=await fetch(base+'/api/courses/'+curso+'/capa',{method:'PUT',headers:{Cookie:dono,'Content-Type':'image/png',Origin:base},body:png});
  assert.equal(up.status,201,'upload de PNG válido');
  const {url}=await up.json();
  assert.match(url,/^\/media\/capa\/[a-f0-9]{24}\.png$/);

  // A capa ficou salva no curso e é servida publicamente.
  r=await api(dono,'GET','/api/courses/'+curso+'/structure');
  assert.equal(r.data.course.cover_url,url);
  const img=await fetch(base+url);
  assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/png');
  const buf=Buffer.from(await img.arrayBuffer());
  assert.equal(buf.length,png.length,'bytes servidos são os enviados');

  // Conteúdo falso (não é PNG de verdade) é rejeitado.
  const fake=await fetch(base+'/api/courses/'+curso+'/capa',{method:'PUT',headers:{Cookie:dono,'Content-Type':'image/png',Origin:base},body:Buffer.alloc(200,1)});
  assert.equal(fake.status,400,'magic bytes incorretos rejeitados');
  // Tipo não suportado.
  const gif=await fetch(base+'/api/courses/'+curso+'/capa',{method:'PUT',headers:{Cookie:dono,'Content-Type':'image/gif',Origin:base},body:png});
  assert.equal(gif.status,415,'GIF rejeitado');
  // Outro produtor não envia capa.
  const inv=await fetch(base+'/api/courses/'+curso+'/capa',{method:'PUT',headers:{Cookie:outro,'Content-Type':'image/png',Origin:base},body:png});
  assert.equal(inv.status,403,'outro produtor não envia capa');
 }finally{cleanup()}
});
