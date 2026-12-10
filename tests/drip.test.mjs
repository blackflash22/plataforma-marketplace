import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setupCourses} from '../courses.mjs';

function mk(){
 const root=mkdtempSync(join(tmpdir(),'drip-'));
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users VALUES('dono','Dono','d@x.com'),('aluno','Aluno','a@x.com')");
 const handler=setupCourses(db,root);
 db.exec('ALTER TABLE lessons ADD COLUMN youtube_url TEXT');db.exec('ALTER TABLE lessons ADD COLUMN content_text TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_name TEXT');db.exec('ALTER TABLE lessons ADD COLUMN attachment_file TEXT');
 db.exec("INSERT INTO courses(id,owner_id,title) VALUES('c1','dono','Curso X');INSERT INTO course_modules(id,course_id,title,position) VALUES('m1','c1','Mod 1',0),('m2','c1','Mod 2',1);INSERT INTO lessons(id,module_id,title,position,youtube_url,content_text) VALUES('a1','m1','Aula 1',0,'https://youtu.be/aaaaaaaaaaa','texto 1'),('a2','m2','Aula 2',0,'https://youtu.be/bbbbbbbbbbb','texto 2');INSERT INTO enrollments(course_id,user_id) VALUES('c1','aluno')");
 return {db,handler,root};
}
const res=()=>({writeHead(s){this.status=s},end(b){try{this.data=JSON.parse(b)}catch{this.body=b}}});
const req=()=>({method:'GET',headers:{},on(){}});

test('drip: módulo com unlock_days fica bloqueado e sem conteúdo para o aluno; dono vê tudo',async()=>{
 const {db,handler,root}=mk();
 try{
  db.prepare("UPDATE course_modules SET unlock_days=7 WHERE id='m2'").run();
  // aluno: m1 liberado, m2 bloqueado e sem URL/conteúdo
  let r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'aluno'});
  assert.equal(r.status,200);
  assert.equal(r.data.owner,false);
  const [m1,m2]=r.data.modules;
  assert.equal(m1.locked,false);
  assert.equal(m2.locked,true);
  assert.ok(m2.unlocks_at,'data de liberação informada');
  assert.equal(m2.lessons[0].locked,true);
  assert.equal(m2.lessons[0].youtube_url,undefined,'URL do YouTube não vaza');
  assert.equal(m2.lessons[0].content_text,undefined,'texto não vaza');
  assert.ok(m1.lessons[0].youtube_url,'módulo liberado mantém conteúdo');
  // dono: vê tudo
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'dono'});
  assert.equal(r.status,200);
  assert.equal(r.data.modules[1].locked,false);
  assert.ok(r.data.modules[1].lessons[0].youtube_url);
  // sem drip (0 dias): aluno vê tudo
  db.prepare("UPDATE course_modules SET unlock_days=0 WHERE id='m2'").run();
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'aluno'});
  assert.equal(r.data.modules[1].locked,false);
  assert.ok(r.data.modules[1].lessons[0].youtube_url);
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('drip: matrícula nova ganha created_at automaticamente (trigger)',async()=>{
 const {db,root}=mk();
 try{
  const row=db.prepare("SELECT created_at FROM enrollments WHERE course_id='c1' AND user_id='aluno'").get();
  assert.ok(row.created_at,'created_at preenchido pelo trigger/backfill');
 }finally{rmSync(root,{recursive:true,force:true})}
});

test('release rules: release_at futuro bloqueia, expires_at passado marca expirado, validações no PATCH',async()=>{
 const {db,handler,root}=mk();
 try{
  // PATCH do dono: liberação futura em data civil (fuso do curso)
  const reqP=(body)=>{const r={method:'PATCH',headers:{},_body:body,on(ev,fn){if(ev==='data')fn(JSON.stringify(body));if(ev==='end')fn()}};return r};
  let r=res();await handler(reqP({release_at:'2999-01-01'}),r,'/api/modules/m1',{id:'dono'});
  assert.equal(r.status,200);
  const m1=db.prepare("SELECT release_at FROM course_modules WHERE id='m1'").get();
  assert.ok(m1.release_at>db.prepare("SELECT datetime('now') n").get().n,'armazenado em UTC futuro');
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'aluno'});
  assert.equal(r.data.modules[0].locked,true,'liberação futura bloqueia');
  // expiração no passado bloqueia e marca expirado
  r=res();await handler(reqP({release_at:null,expires_at:'2020-01-01'}),r,'/api/modules/m1',{id:'dono'});
  assert.equal(r.status,200);
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'aluno'});
  assert.equal(r.data.modules[0].locked,true);
  assert.equal(r.data.modules[0].expirado,true);
  // dono nunca bloqueia
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'dono'});
  assert.equal(r.data.modules[0].locked,false);
  // validações
  r=res();await handler(reqP({release_at:'15/12/2026'}),r,'/api/modules/m1',{id:'dono'});
  assert.equal(r.status,400);
  r=res();await handler(reqP({release_at:'2027-01-02',expires_at:'2027-01-01'}),r,'/api/modules/m1',{id:'dono'});
  assert.equal(r.status,400,'expiração antes da liberação');
  // limpa: libera
  r=res();await handler(reqP({release_at:null,expires_at:null}),r,'/api/modules/m1',{id:'dono'});
  assert.equal(r.status,200);
  r=res();await handler(req(),r,'/api/courses/c1/structure',{id:'aluno'});
  assert.equal(r.data.modules[0].locked,false);
 }finally{rmSync(root,{recursive:true,force:true})}
});
