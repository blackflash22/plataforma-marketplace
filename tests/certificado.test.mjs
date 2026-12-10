import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupMembros} from '../membros.mjs';

function mk(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users(id,name,email) VALUES('dono','Dono Silva','dono@x.com'),('aluno','Aluna Maria','aluno@x.com'),('fora','Fora','fora@x.com')");
 db.exec("CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,description TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);INSERT INTO courses(id,owner_id,title) VALUES('c1','dono','Curso X')");
 db.exec("CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT,title TEXT,position INTEGER DEFAULT 0);INSERT INTO course_modules(id,course_id,title) VALUES('m1','c1','Mod 1')");
 db.exec("CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT,title TEXT,position INTEGER DEFAULT 0);INSERT INTO lessons(id,module_id,title) VALUES('a1','m1','Aula 1')");
 db.exec("CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id));INSERT INTO enrollments(course_id,user_id) VALUES('c1','aluno')");
 db.exec("CREATE TABLE user_brand(user_id TEXT PRIMARY KEY,brand_name TEXT);INSERT INTO user_brand(user_id,brand_name) VALUES('dono','Marca do Dono')");
 const mem=setupMembros(db,{uid:()=>Math.random().toString(36).slice(2,14),json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,limit:()=>false});
 return {db,mem};
}
const req=m=>({method:m,_body:{},headers:{}});
const resPdf=()=>({writeHead(s,h){this.status=s;this.headers=h},end(b){this.body=b}});
const P=id=>['','api','membros','curso',id,'certificado.pdf'];

test('certificado PDF: dono sempre emite; aluno só com 100%; sem matrícula não entra',async()=>{
 const {db,mem}=mk();
 const dono={id:'dono',name:'Dono Silva'},aluno={id:'aluno',name:'Aluna Maria'},fora={id:'fora',name:'Fora'};
 // dono emite mesmo sem progresso (prévia)
 let res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),dono);
 assert.equal(res.status,200);
 assert.equal(res.headers['Content-Type'],'application/pdf');
 assert.equal(res.body.subarray(0,5).toString(),'%PDF-');
 assert.match(res.body.toString('latin1'),/Curso X/);
 assert.match(res.body.toString('latin1'),/Marca do Dono/);
 // aluno matriculado sem conclusão: 403
 res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),aluno);
 assert.equal(res.status,403);
 // aluno conclui 100%: emite com o próprio nome
 db.prepare("INSERT INTO lesson_progress(user_id,lesson_id,position_seconds,completed) VALUES('aluno','a1',100,1)").run();
 res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),aluno);
 assert.equal(res.status,200);
 assert.match(res.body.toString('latin1'),/Aluna Maria/);
 // sem matrícula: 403
 res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),fora);
 assert.equal(res.status,403);
});

test('certificado versionado: código único por aluno/curso, edições do curso não invalidam, verificação pública sem login',async()=>{
 const {db,mem}=mk();
 const aluno={id:'aluno',name:'Aluna Maria'};
 db.prepare("INSERT INTO lesson_progress(user_id,lesson_id,position_seconds,completed) VALUES('aluno','a1',100,1)").run();
 let res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),aluno);
 assert.equal(res.status,200);
 const cert=db.prepare("SELECT * FROM certificates WHERE course_id='c1' AND user_id='aluno'").get();
 assert.ok(cert,'certificado gravado');
 assert.equal(cert.curriculum_version,1,'grade = nº de aulas publicadas na emissão');
 assert.ok(/^[0-9A-F]{12}$/.test(cert.code));
 // edição do curso (nova aula) não altera o certificado já emitido
 db.exec("INSERT INTO lessons(id,module_id,title,position) VALUES('a2','m1','Aula 2',1)");
 res=resPdf();await mem(req('GET'),res,'/api/membros/curso/c1/certificado.pdf',P('c1'),aluno);
 assert.equal(res.status,200);
 const cert2=db.prepare("SELECT * FROM certificates WHERE course_id='c1' AND user_id='aluno'").get();
 assert.equal(cert2.code,cert.code,'código persistente');
 assert.equal(cert2.curriculum_version,1,'grade da emissão preservada');
 // verificação pública: sem login, pelo código
 res={};await mem(req('GET'),res,'/api/certificado/'+cert.code,['','api','certificado',cert.code],null);
 assert.equal(res.status,200);
 assert.equal(res.data.valido,true);
 assert.equal(res.data.curso,'Curso X');
 assert.equal(res.data.aluno,'Aluna Maria');
 assert.equal(res.data.grade_curricular,'v1');
 // código errado: 404
 res={};await mem(req('GET'),res,'/api/certificado/NAOEXISTE123',['','api','certificado','NAOEXISTE123'],null);
 assert.equal(res.status,404);
 assert.equal(res.data.valido,false);
});
