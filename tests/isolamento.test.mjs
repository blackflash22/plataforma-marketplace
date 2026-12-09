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

test('conta nova começa em branco e produtor não alcança dados de outro produtor', {timeout:20000}, async()=>{
 const {registrar,api,cleanup}=await boot();
 try{
  const prodA=await registrar('produtor-a'),prodB=await registrar('produtor-b'),aluno=await registrar('aluno-sem-matricula');

  // Conta nova em branco: sem cursos, sem matrículas, sem produtos.
  let r=await api(prodB,'GET','/api/courses');
  assert.equal(r.status,200);assert.deepEqual(r.data.courses,[],'cursos de conta nova vazios');assert.deepEqual(r.data.enrolled,[],'matrículas de conta nova vazias');
  r=await api(prodB,'GET','/api/products');
  assert.equal(r.status,200);assert.deepEqual(r.data.products,[],'produtos de conta nova vazios');

  // Produtor A cria e personaliza um curso (título, descrição e capa editáveis).
  r=await api(prodA,'POST','/api/courses',{title:'Curso do Produtor A',description:'Conteúdo próprio'});
  assert.equal(r.status,201);const cursoA=r.data.id;
  r=await api(prodA,'PATCH','/api/courses/'+cursoA,{title:'Curso A Renovado',description:'Nova descrição',cover_url:'/media/img/capa-a.jpg'});
  assert.equal(r.status,200,'dono edita título, descrição e capa');
  r=await api(prodA,'GET','/api/courses/'+cursoA+'/structure');
  assert.equal(r.data.course.title,'Curso A Renovado');assert.equal(r.data.course.description,'Nova descrição');assert.equal(r.data.course.cover_url,'/media/img/capa-a.jpg');

  // Isolamento: B não vê o curso de A na própria lista nem alcança nada dele.
  r=await api(prodB,'GET','/api/courses');
  assert.deepEqual(r.data.courses,[],'B não lista curso de A');
  r=await api(prodB,'GET','/api/courses/'+cursoA+'/structure');
  assert.equal(r.status,403,'B não abre estrutura do curso de A');
  r=await api(prodB,'PATCH','/api/courses/'+cursoA,{cover_url:'/media/img/invasao.jpg'});
  assert.equal(r.status,403,'B não edita capa do curso de A');
  r=await api(prodB,'PATCH','/api/courses/'+cursoA,{title:'Invasão',description:'Invasão'});
  assert.equal(r.status,403,'B não edita texto do curso de A');
  r=await api(prodB,'PUT','/api/membros/curso/'+cursoA+'/config',{watermark:false});
  assert.equal(r.status,403,'B não muda config do curso de A');
  r=await api(prodB,'GET','/api/membros/curso/'+cursoA);
  assert.equal(r.status,403,'B não lê área de membros do curso de A');

  // Aluno sem matrícula também não acessa o conteúdo.
  r=await api(aluno,'GET','/api/courses/'+cursoA+'/structure');
  assert.equal(r.status,403,'aluno sem matrícula não abre o curso');

  // Config de membros só vale para o dono.
  r=await api(prodA,'PUT','/api/membros/curso/'+cursoA+'/config',{watermark:false,support_email:'ajuda@a.com',terms:'Termos A'});
  assert.equal(r.status,200,'dono salva configurações do próprio curso');

  // O curso de A permanece intacto após as tentativas de B.
  r=await api(prodA,'GET','/api/courses/'+cursoA+'/structure');
  assert.equal(r.data.course.title,'Curso A Renovado');assert.equal(r.data.course.cover_url,'/media/img/capa-a.jpg');
 }finally{cleanup()}
});
