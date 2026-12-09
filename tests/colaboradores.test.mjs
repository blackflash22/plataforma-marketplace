import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupColaboradores} from '../colaboradores.mjs';

test('colaboradores: convite, aceite, acesso por papel e revogação',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users VALUES('dono','Dono','dono@x.com'),('fin','Fina','fina@x.com'),('sup','Sueli','su@x.com')");
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO products VALUES('p1','dono','Curso')");
 db.exec("CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO courses VALUES('c1','dono','Curso A')");
 db.exec('CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id))');
 db.exec("INSERT INTO enrollments VALUES('c1','sup')");
 db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,amount_cents INTEGER,producer_net_cents INTEGER,status TEXT)");
 db.prepare("INSERT INTO orders(id,product_id,amount_cents,producer_net_cents,status) VALUES('o1','p1',10000,8700,'paid')").run();
 const c=setupColaboradores(db,{uid:()=>Math.random().toString(36).slice(2,14),json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body});
 const req=(m,b)=>({method:m,_body:b||{},headers:{},url:'/api/colab/financeiro?owner_id=dono'});
 const dono={id:'dono'},fin={id:'fin'},sup={id:'sup'};
 let res={};await c(req('POST',{email:'fina@x.com',role:'financeiro'}),res,'/api/painel/colaboradores',dono);
 assert.equal(res.status,201);
 res={};await c(req('POST',{email:'fina@x.com',role:'financeiro'}),res,'/api/painel/colaboradores',dono);
 assert.equal(res.status,409);
 res={};await c(req('POST',{email:'dono@x.com',role:'admin'}),res,'/api/painel/colaboradores',dono);
 assert.equal(res.status,400); // não convida a si mesmo
 // antes de aceitar, sem acesso
 res={};await c(req('GET'),res,'/api/colab/financeiro',fin);
 assert.equal(res.status,403);
 res={};await c(req('GET'),res,'/api/colab/convites',fin);
 const cid=res.data.convites[0].id;
 res={};await c(req('POST',{id:cid,accept:true}),res,'/api/colab/convites',fin);
 assert.equal(res.status,200);
 res={};await c(req('GET'),res,'/api/colab/financeiro',fin);
 assert.equal(res.data.saldo.disponivel_cents,8700);
 // papel financeiro não vê alunos
 res={};await c(req('GET'),res,'/api/colab/alunos',fin);
 assert.equal(res.status,403);
 // suporte vê alunos, não financeiro
 await c(req('POST',{email:'su@x.com',role:'suporte'}),res,'/api/painel/colaboradores',dono);
 res={};await c(req('GET'),res,'/api/colab/convites',sup);
 await c(req('POST',{id:res.data.convites[0].id,accept:true}),res,'/api/colab/convites',sup);
 res={};await c(req('GET'),res,'/api/colab/alunos',sup);
 assert.equal(res.data.alunos.length,1);
 res={};await c(req('GET'),res,'/api/colab/financeiro',sup);
 assert.equal(res.status,403);
 // revogação corta o acesso
 res={};await c(req('DELETE',{user_id:'fin'}),res,'/api/painel/colaboradores',dono);
 assert.equal(res.status,200);
 res={};await c(req('GET'),res,'/api/colab/financeiro',fin);
 assert.equal(res.status,403);
});
