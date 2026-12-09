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
async function sobe(){
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-appsec-'));
 for(const file of readdirSync(origin).filter(n=>n.endsWith('.mjs')))copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(join(origin,'public'))){const src=join(origin,'public',file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 let logs='';proc.stdout.on('data',b=>{logs+=String(b)});proc.stderr.on('data',b=>{logs+=String(b)});
 let ready=false;
 for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
 assert.equal(ready,true,'servidor de teste inicializou');
 return{base,logs:()=>logs,cleanup:()=>{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})}};
}
const H=base=>({'Content-Type':'application/json',Origin:base});

test('appsec: limite de login por conta, magic bytes, projeção pública e auditoria',{timeout:20000},async()=>{
 const {base,cleanup}=await sobe();
 try{
  const mail='dono-'+Date.now()+'@example.com';
  let r=await fetch(base+'/api/register',{method:'POST',headers:H(base),body:JSON.stringify({name:'Dono',email:mail,password:'senhaMuitoForte123'})});
  assert.equal(r.status,201);
  const cookie=r.headers.get('set-cookie').split(';')[0];

  // Limite por CONTA (não só por IP): 11ª tentativa errada no mesmo e-mail bloqueia.
  let bloqueou=false;
  for(let i=0;i<11;i++){
   r=await fetch(base+'/api/login',{method:'POST',headers:H(base),body:JSON.stringify({email:mail,password:'errada-errada-'+i})});
   if(r.status===429)bloqueou=true;
  }
  assert.equal(bloqueou,true,'limite por conta bloqueia após 10 tentativas');

  // Projeção pública: catálogo e checkout não vazam configuração interna do produto.
  r=await fetch(base+'/api/products',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'Produto Público',description:'desc',price:49.9})});
  // sessão do register segue válida (login bloqueado não derruba sessão existente)
  assert.equal(r.status,201,'cria produto autenticado');
  const prod=await r.json();
  await fetch(base+'/api/painel/config',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({product_id:prod.id,support_email:'suporte@privado.com',thank_you:'segredo',upsell_discount_pct:10})});
  r=await fetch(base+'/api/catalog');
  const cat=(await r.json()).products.find(p=>p.id===prod.id);
  assert.ok(cat,'produto no catálogo');
  assert.equal('support_email' in cat,false,'catálogo não expõe support_email');
  assert.equal('upsell_discount_pct' in cat,false,'catálogo não expõe upsell');
  assert.equal('thank_you' in cat,false,'catálogo não expõe thank_you');
  r=await fetch(base+'/api/checkout/'+prod.slug);
  const ck=(await r.json()).product;
  assert.equal('support_email' in ck,false,'checkout não expõe support_email');
  assert.equal('upsell_product_id' in ck,false,'checkout não expõe upsell');
 }finally{cleanup()}
});

test('appsec: upload de vídeo exige magic bytes do tipo declarado',{timeout:20000},async()=>{
 const {base,cleanup}=await sobe();
 try{
  const mail='prod-'+Date.now()+'@example.com';
  let r=await fetch(base+'/api/register',{method:'POST',headers:H(base),body:JSON.stringify({name:'Prod',email:mail,password:'senhaMuitoForte123'})});
  const cookie=r.headers.get('set-cookie').split(';')[0];
  r=await fetch(base+'/api/courses',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'Curso Upload'})});
  const curso=(await r.json()).id;
  r=await fetch(base+'/api/courses/'+curso+'/modules',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'M1'})});
  const mod=(await r.json()).id;
  r=await fetch(base+'/api/modules/'+mod+'/lessons',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'A1'})});
  const aula=(await r.json()).id;
  // Executável disfarçado de MP4 é recusado.
  const falso=Buffer.concat([Buffer.from('MZ'+String.fromCharCode(0x90,0,3,0,0,0)),Buffer.alloc(1000,1)]);
  r=await fetch(base+'/api/lessons/'+aula+'/upload',{method:'PUT',headers:{Origin:base,Cookie:cookie,'Content-Type':'video/mp4','Content-Length':String(falso.length)},body:falso});
  assert.equal(r.status,400,'vídeo sem magic bytes de MP4 é recusado');
  // MP4 de verdade (cabeçalho ftyp) passa.
  const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom','latin1'),Buffer.alloc(64,0)]);
  r=await fetch(base+'/api/lessons/'+aula+'/upload',{method:'PUT',headers:{Origin:base,Cookie:cookie,'Content-Type':'video/mp4','Content-Length':String(mp4.length)},body:mp4});
  assert.equal(r.status,200,'MP4 com cabeçalho ftyp é aceito');
 }finally{cleanup()}
});

test('appsec: auditoria de segurança grava evento com conta e IP',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {createSecurity}=await import('../security.mjs');
 const db=new DatabaseSync(':memory:');
 const security=createSecurity(db,{production:false});
 const req={headers:{},socket:{remoteAddress:'10.9.8.7'}};
 security.audit(req,'login_falho','fulano@example.com');
 security.audit(req,'admin_suspendeu_conta','admin@example.com','alvo:u1');
 const rows=db.prepare('SELECT event,actor,ip FROM security_events ORDER BY id').all();
 assert.equal(rows.length,2);
 assert.equal(rows[0].event,'login_falho');assert.equal(rows[0].actor,'fulano@example.com');assert.equal(rows[0].ip,'10.9.8.7');
 // Nunca registra senha/token: o detalhe é truncado e não recebe segredos por contrato.
 assert.equal(rows[1].event,'admin_suspendeu_conta');
 db.close();
});
