import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setupCourses} from '../courses.mjs';
import {setupLearning} from '../learning.mjs';

function mk(){
 const root=mkdtempSync(join(tmpdir(),'pub-'));
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users VALUES('dono','Dono','d@x.com'),('aluno','Aluno','a@x.com')");
 const courses=setupCourses(db,root);
 const learning=setupLearning(db);
 db.exec('CREATE TABLE IF NOT EXISTS enrollment_grants(course_id TEXT,user_id TEXT,source TEXT,source_id TEXT)');
 db.exec('ALTER TABLE lessons ADD COLUMN youtube_url TEXT');db.exec('ALTER TABLE lessons ADD COLUMN content_text TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_name TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_file TEXT');
 db.exec("INSERT INTO courses(id,owner_id,title) VALUES('c1','dono','Curso X');INSERT INTO course_modules(id,course_id,title,position) VALUES('m1','c1','Mod 1',0);INSERT INTO lessons(id,module_id,title,position,youtube_url,content_text) VALUES('a1','m1','Aula com video',0,'https://youtu.be/aaaaaaaaaaa','texto real'),('a2','m1','Aula placeholder',1,NULL,'AQUI VOCE VAI COLOCAR O LINK DO SEU GRUPO');INSERT INTO enrollments(course_id,user_id) VALUES('c1','aluno')");
 async function cursos(path,method,user,body){
  const input=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  input.method=method;input.headers={};
  let code=0,value;const res={writeHead(n){code=n},end(v){try{value=JSON.parse(v)}catch{value=v}}};
  await courses(input,res,path,user?{id:user}:null);
  return {code,value};
 }
 async function aprend(path,method,user,body){
  const url=new URL(path,'http://localhost');
  const input=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  input.method=method;
  let code=0,value;const res={writeHead(n){code=n},end(v){value=JSON.parse(v)}};
  await learning(input,res,url.pathname,url,user?{id:user}:null);
  return {code,value};
 }
 return {db,cursos,aprend,root};
}

test('publicação: aula nova nasce rascunho, aluno não vê, dono vê com status',async(t)=>{
 const {db,cursos,root}=mk();
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const criada=await cursos('/api/modules/m1/lessons','POST','dono',{title:'Aula nova'});
 assert.equal(criada.code,201);
 const lid=criada.value.id;
 assert.equal(db.prepare('SELECT status FROM lessons WHERE id=?').get(lid).status,'draft');
 const visaoAluno=await cursos('/api/courses/c1/structure','GET','aluno');
 assert.equal(visaoAluno.code,200);
 assert.ok(!visaoAluno.value.modules[0].lessons.some(l=>l.id===lid),'rascunho não aparece ao aluno');
 const visaoDono=await cursos('/api/courses/c1/structure','GET','dono');
 const aulaDono=visaoDono.value.modules[0].lessons.find(l=>l.id===lid);
 assert.equal(aulaDono.status,'draft','dono vê o status');
 assert.equal(visaoAluno.value.modules[0].lessons[0].status,undefined,'aluno não recebe campo status');
 db.close();
});

test('publicação: publicar sem conteúdo falha; com YouTube publica e aparece ao aluno',async(t)=>{
 const {cursos,root}=mk();
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const criada=await cursos('/api/modules/m1/lessons','POST','dono',{title:'Aula vazia'});
 const lid=criada.value.id;
 const falha=await cursos('/api/lessons/'+lid,'PATCH','dono',{status:'published'});
 assert.equal(falha.code,400,'não publica aula sem nenhum conteúdo');
 assert.match(falha.value.error,/vídeo|YouTube|texto|anexo/);
 await cursos('/api/lessons/'+lid,'PATCH','dono',{youtube_url:'https://youtu.be/ccccccccccc'});
 const ok=await cursos('/api/lessons/'+lid,'PATCH','dono',{status:'published'});
 assert.equal(ok.code,200);
 const visaoAluno=await cursos('/api/courses/c1/structure','GET','aluno');
 assert.ok(visaoAluno.value.modules[0].lessons.some(l=>l.id===lid),'publicada aparece ao aluno');
 // status inválido
 assert.equal((await cursos('/api/lessons/'+lid,'PATCH','dono',{status:'xyz'})).code,400);
 // despublicar esconde de novo
 assert.equal((await cursos('/api/lessons/'+lid,'PATCH','dono',{status:'draft'})).code,200);
 const depois=await cursos('/api/courses/c1/structure','GET','aluno');
 assert.ok(!depois.value.modules[0].lessons.some(l=>l.id===lid));
});

test('publicação: texto de configuração (placeholder) não aparece ao aluno e não vale como conteúdo',async(t)=>{
 const {db,cursos,root}=mk();
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 // a2 é legada (publicada) com texto placeholder
 const visaoAluno=await cursos('/api/courses/c1/structure','GET','aluno');
 const a2=visaoAluno.value.modules[0].lessons.find(l=>l.id==='a2');
 assert.ok(a2,'aula legada continua visível (sem mudança de dado)');
 assert.equal(a2.content_text,null,'placeholder não vaza ao aluno');
 const visaoDono=await cursos('/api/courses/c1/structure','GET','dono');
 assert.ok(visaoDono.value.modules[0].lessons.find(l=>l.id==='a2').content_text,'dono ainda vê o texto para corrigir');
 // despublicar e tentar republicar: placeholder não conta como conteúdo
 await cursos('/api/lessons/a2','PATCH','dono',{status:'draft'});
 const falha=await cursos('/api/lessons/a2','PATCH','dono',{status:'published'});
 assert.equal(falha.code,400,'placeholder não vale como conteúdo para publicar');
 db.close();
});

test('publicação: progresso e mídia de rascunho ficam inacessíveis ao aluno',async(t)=>{
 const {cursos,aprend,root}=mk();
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const criada=await cursos('/api/modules/m1/lessons','POST','dono',{title:'Rascunho',youtube_url:'https://youtu.be/ddddddddddd'});
 const lid=criada.value.id;
 assert.equal((await aprend('/api/learning/progress','PUT','aluno',{lesson_id:lid,position_seconds:5,completed:false})).code,404,'progresso em rascunho é 404 para aluno');
 assert.equal((await aprend('/api/learning/progress','PUT','dono',{lesson_id:lid,position_seconds:5,completed:false})).code,200,'dono pode testar');
 const midia=await cursos('/api/lessons/'+lid+'/midia','GET','aluno');
 assert.equal(midia.code,404,'mídia de rascunho não vaza');
 await cursos('/api/lessons/'+lid,'PATCH','dono',{status:'published'});
 assert.equal((await aprend('/api/learning/progress','PUT','aluno',{lesson_id:lid,position_seconds:5,completed:false})).code,200,'após publicar, aluno registra progresso');
});
