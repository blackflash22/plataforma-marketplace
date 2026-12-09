import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PassThrough} from 'node:stream';
import {setupCourses} from '../courses.mjs';

function mk(){
 const root=mkdtempSync(join(tmpdir(),'midia-'));
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users VALUES('dono','Dono','d@x.com'),('aluno','Aluno','a@x.com'),('fora','Fora','f@x.com')");
 const handler=setupCourses(db,root);
 db.exec('ALTER TABLE lessons ADD COLUMN youtube_url TEXT');db.exec('ALTER TABLE lessons ADD COLUMN content_text TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_name TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_file TEXT');
 db.exec("INSERT INTO courses(id,owner_id,title) VALUES('c1','dono','Curso X');INSERT INTO course_modules(id,course_id,title,position) VALUES('m1','c1','Mod 1',0);INSERT INTO lessons(id,module_id,title,position,video_file,video_mime) VALUES('a1','m1','Aula 1',0,'v1.mp4','video/mp4');INSERT INTO enrollments(course_id,user_id) VALUES('c1','aluno')");
 mkdirSync(join(root,'data','videos'),{recursive:true});
 writeFileSync(join(root,'data','videos','v1.mp4'),Buffer.from('conteudo-falso-de-video'));
 return {db,handler,root};
}
const resJson=()=>({writeHead(s){this.status=s},end(b){try{this.data=JSON.parse(b)}catch{this.body=b}}});
const resStream=()=>{const p=new PassThrough();p.writeHead=function(s){this.status=s};return p};
const req=(method,url)=>({method,url:url||'',headers:{},on(){}});

test('midia: endpoint emite URLs assinadas e elas abrem o vídeo sem sessão; assinatura adulterada ou expirada falha',async()=>{
 const {handler,root}=mk();
 try{
  // aluno matriculado pede URLs assinadas
  let r=resJson();await handler(req('GET'),r,'/api/lessons/a1/midia',{id:'aluno'});
  assert.equal(r.status,200);
  assert.ok(r.data.video.includes('/api/lessons/a1/video?e='),'URL de vídeo assinada');
  assert.equal(r.data.anexo,null,'sem anexo não gera URL');
  // usuário fora do curso: 403
  r=resJson();await handler(req('GET'),r,'/api/lessons/a1/midia',{id:'fora'});
  assert.equal(r.status,403);
  // sem login: 401
  r=resJson();await handler(req('GET'),r,'/api/lessons/a1/midia',null);
  assert.equal(r.status,401);

  r=resJson();await handler(req('GET'),r,'/api/lessons/a1/midia',{id:'aluno'});
  const q=r.data.video.slice(r.data.video.indexOf('?'));

  // URL assinada abre o vídeo SEM sessão (bearer temporário)
  const p=resStream();
  const fim1=new Promise((ok,bad)=>{p.on('finish',ok);p.on('error',bad)});
  await handler(req('GET','/api/lessons/a1/video'+q),p,'/api/lessons/a1/video',null);
  assert.equal(p.status,200,'vídeo servido com assinatura válida');
  await fim1;

  // assinatura adulterada: 401
  r=resJson();await handler(req('GET','/api/lessons/a1/video'+q.replace('u=aluno','u=alunx')),r,'/api/lessons/a1/video',null);
  assert.equal(r.status,401);
  // expirada: 401
  const expirada=q.replace(/e=\d+/,'e=1');
  r=resJson();await handler(req('GET','/api/lessons/a1/video'+expirada),r,'/api/lessons/a1/video',null);
  assert.equal(r.status,401);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('midia: URL assinada do aluno não libera vídeo de aula fora da matrícula',async()=>{
 const {db,handler,root}=mk();
 try{
  // curso c2 do mesmo dono, sem matrícula do aluno
  db.exec("INSERT INTO courses(id,owner_id,title) VALUES('c2','dono','Curso Y');INSERT INTO course_modules(id,course_id,title,position) VALUES('m9','c2','Mod 9',0);INSERT INTO lessons(id,module_id,title,position,video_file,video_mime) VALUES('a9','m9','Aula 9',0,'v1.mp4','video/mp4')");
  // aluno não consegue nem emitir URL para a9
  const r=resJson();await handler(req('GET'),r,'/api/lessons/a9/midia',{id:'aluno'});
  assert.equal(r.status,403);
  // dono emite para si e abre sem sessão
  const rd=resJson();await handler(req('GET'),rd,'/api/lessons/a9/midia',{id:'dono'});
  assert.equal(rd.status,200);
  const q=rd.data.video.slice(rd.data.video.indexOf('?'));
  const p=resStream();
  const fim2=new Promise((ok,bad)=>{p.on('finish',ok);p.on('error',bad)});
  await handler(req('GET','/api/lessons/a9/video'+q),p,'/api/lessons/a9/video',null);
  assert.equal(p.status,200);
  await fim2;
 }finally{rmSync(root,{recursive:true,force:true})}
});
