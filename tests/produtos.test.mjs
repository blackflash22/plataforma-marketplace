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


test('produto: edição pelo dono, validações e contagem de entrega configurada', {timeout:20000}, async()=>{
 const {registrar,api,cleanup}=await boot();
 try{
  const dono=await registrar('dono-prod'),outro=await registrar('outro-prod');
  let r=await api(dono,'POST','/api/products',{title:'Produto Teste',description:'Desc',price:49.9,affiliate_pct:20,duration_days:30});
  assert.equal(r.status,201,'produto criado');const pid=r.data.id;

  // GET expõe os contadores de entrega (OFE-01): sem vínculo, tudo zero.
  r=await api(dono,'GET','/api/products');
  let p=r.data.products.find(x=>x.id===pid);
  assert.equal(p.cursos_vinculados,0);assert.equal(p.ofertas_com_curso,0);

  // Edição pelo dono: título, preço, comissão e duração.
  r=await api(dono,'PATCH','/api/products/'+pid,{title:'Produto Editado',price:59.9,affiliate_pct:10,duration_days:60});
  assert.equal(r.status,200,'dono edita o próprio produto');
  r=await api(dono,'GET','/api/products');
  p=r.data.products.find(x=>x.id===pid);
  assert.equal(p.title,'Produto Editado');assert.equal(p.price_cents,5990);assert.equal(p.affiliate_pct,10);assert.equal(p.duration_days,60);

  // Duração vitalícia: null limpa o prazo.
  r=await api(dono,'PATCH','/api/products/'+pid,{duration_days:null});
  assert.equal(r.status,200);
  r=await api(dono,'GET','/api/products');
  assert.equal(r.data.products.find(x=>x.id===pid).duration_days,null);

  // Validações: preço baixo, duração fora da lista e comissão fora de 0-80.
  r=await api(dono,'PATCH','/api/products/'+pid,{price:0.5});
  assert.equal(r.status,400,'preço abaixo de R$1 rejeitado');
  r=await api(dono,'PATCH','/api/products/'+pid,{duration_days:45});
  assert.equal(r.status,400,'duração fora da lista rejeitada');
  r=await api(dono,'PATCH','/api/products/'+pid,{affiliate_pct:99});
  assert.equal(r.status,400,'comissão acima de 80% rejeitada');
  r=await api(dono,'PATCH','/api/products/'+pid,{title:'ab'});
  assert.equal(r.status,400,'título curto rejeitado');

  // Isolamento: outro produtor não edita nem vê o produto.
  r=await api(outro,'PATCH','/api/products/'+pid,{title:'Invasão'});
  assert.equal(r.status,404,'outro produtor não edita');
  r=await api(outro,'GET','/api/products');
  assert.equal(r.data.products.length,0,'outro produtor não lista');

  // Vínculo com curso aparece no contador de entrega.
  r=await api(dono,'POST','/api/courses',{title:'Curso Entrega',description:'x'});
  const curso=r.data.id;
  r=await api(dono,'POST','/api/product-courses',{product_id:pid,course_id:curso});
  assert.equal(r.status,200);
  r=await api(dono,'GET','/api/products');
  assert.equal(r.data.products.find(x=>x.id===pid).cursos_vinculados,1,'entrega configurada conta no GET');
 }finally{cleanup()}
});
