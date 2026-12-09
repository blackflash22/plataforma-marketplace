import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupMembros} from '../membros.mjs';

function mk(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users(id,name,email) VALUES('dono','Dono','dono@x.com'),('aluno','Aluno','aluno@x.com'),('fora','Fora','fora@x.com')");
 db.exec("CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,description TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);INSERT INTO courses(id,owner_id,title,description) VALUES('c1','dono','Curso X','')");
 db.exec("CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT,title TEXT,position INTEGER DEFAULT 0);INSERT INTO course_modules(id,course_id,title) VALUES('m1','c1','Mod 1')");
 db.exec("CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT,title TEXT,position INTEGER DEFAULT 0);INSERT INTO lessons(id,module_id,title) VALUES('a1','m1','Aula 1')");
 db.exec("CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id));INSERT INTO enrollments(course_id,user_id) VALUES('c1','aluno')");
 const mem=setupMembros(db,{uid:()=>Math.random().toString(36).slice(2,14),json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,limit:()=>false});
 return {db,mem};
}
const req=(m,b)=>({method:m,_body:b||{},headers:{}});

test('termos do curso: configuração do dono, exigência de aceite e aceite do aluno',async()=>{
 const {mem}=mk();
 const dono={id:'dono'},aluno={id:'aluno'},fora={id:'fora'};
 let res={};await mem(req('PUT',{terms:'Termos de uso do curso.',watermark:true,support_email:'ajuda@prod.com'}),res,'/api/membros/curso/c1/config',['','api','membros','curso','c1','config'],dono);
 assert.equal(res.status,200);
 res={};await mem(req('GET'),res,'/api/membros/curso/c1',['','api','membros','curso','c1'],aluno);
 assert.equal(res.data.aceito,false);assert.equal(res.data.watermark,true);assert.equal(res.data.suporte,'ajuda@prod.com');
 res={};await mem(req('POST'),res,'/api/membros/curso/c1/aceitar-termos',['','api','membros','curso','c1','aceitar-termos'],aluno);
 assert.equal(res.data.aceito,true);
 res={};await mem(req('GET'),res,'/api/membros/curso/c1',['','api','membros','curso','c1'],aluno);
 assert.equal(res.data.aceito,true);
 res={};await mem(req('GET'),res,'/api/membros/curso/c1',['','api','membros','curso','c1'],fora);
 assert.equal(res.status,403);
 res={};await mem(req('PUT',{terms:'x'}),res,'/api/membros/curso/c1/config',['','api','membros','curso','c1','config'],aluno);
 assert.equal(res.status,403);
});

test('comentários por aula: aluno comenta, dono modera, sem acesso não entra',async()=>{
 const {mem}=mk();
 const dono={id:'dono'},aluno={id:'aluno'},fora={id:'fora'};
 const P=['','api','membros','aula','a1','comentarios'];
 let res={};await mem(req('POST',{body:'Ótima aula!'}),res,'/api/membros/aula/a1/comentarios',P,aluno);
 assert.equal(res.status,201);const cid=res.data.id;
 res={};await mem(req('GET'),res,'/api/membros/aula/a1/comentarios',P,dono);
 assert.equal(res.data.comentarios.length,1);assert.equal(res.data.comentarios[0].name,'Aluno');assert.equal(res.data.produtor,true);
 res={};await mem(req('DELETE',{id:cid}),res,'/api/membros/aula/a1/comentarios',P,fora);
 assert.equal(res.status,403);
 res={};await mem(req('DELETE',{id:cid}),res,'/api/membros/aula/a1/comentarios',P,dono);
 assert.equal(res.status,200);
 res={};await mem(req('GET'),res,'/api/membros/aula/a1/comentarios',P,aluno);
 assert.equal(res.data.comentarios.length,0);
 res={};await mem(req('POST',{body:'oi'}),res,'/api/membros/aula/a1/comentarios',P,fora);
 assert.equal(res.status,403);
});
