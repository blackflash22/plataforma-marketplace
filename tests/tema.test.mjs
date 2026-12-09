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
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-tema-'));
 for(const file of readdirSync(origin).filter(n=>n.endsWith('.mjs')))copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(join(origin,'public'))){const src=join(origin,'public',file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 let ready=false;
 for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
 assert.equal(ready,true,'servidor de teste inicializou');
 return{base,cleanup:()=>{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})}};
}

test('tema: alternância claro/escuro servida no produtor e no aluno',{timeout:20000},async()=>{
 const {base,cleanup}=await sobe();
 try{
  // tema.js existe, é JS externo (CSP não permite inline) e segue o padrão: sistema por padrão, escolha salva.
  let r=await fetch(base+'/tema.js');
  assert.equal(r.status,200,'/tema.js servido');
  assert.match(r.headers.get('content-type'),/javascript/);
  const js=await r.text();
  assert.match(js,/prefers-color-scheme/,'padrão segue o sistema');
  assert.match(js,/localStorage/,'escolha lembrada no navegador');
  assert.match(js,/dataset\.tema/,'aplica data-tema na raiz');

  // Painel do produtor e área do aluno carregam o toggle e têm os dois temas definidos.
  for(const pag of['/','/student.html','/marca.html','/courses.html','/vitrine.html']){
   r=await fetch(base+pag);
   assert.equal(r.status,200,pag+' servida');
  }
  for(const pag of['/','/student.html','/marca.html','/courses.html']){
   const html=await (await fetch(base+pag)).text();
   assert.ok(html.includes('/tema.js'),pag+' carrega tema.js');
  }
  const css=await (await fetch(base+'/style.css')).text();
  assert.ok(css.includes('[data-tema="escuro"]'),'style.css define o modo escuro do produtor');
  assert.ok(css.includes('color-scheme:dark'),'modo escuro declara color-scheme');
  const aluno=await (await fetch(base+'/student.html')).text();
  assert.ok(aluno.includes('[data-tema="claro"]'),'área do aluno define o modo claro');
  assert.ok(aluno.includes('--acc-txt'),'acento da marca ajustado para leitura no claro');
  const marca=await (await fetch(base+'/marca.html')).text();
  assert.ok(marca.includes('[data-tema="claro"]'),'Minha marca define o modo claro');
 }finally{cleanup()}
});
