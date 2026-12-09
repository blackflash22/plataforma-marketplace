import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupGrupos} from '../grupos.mjs';
import {setupEntitlements} from '../entitlements.mjs';

function mk(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);INSERT INTO users(id,name,email) VALUES('dono','Dono','dono@x.com'),('a1','Ana','ana@x.com'),('a2','Bia','bia@x.com')");
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO products VALUES('p1','dono','Prod')");
 db.exec("CREATE TABLE product_offers(id TEXT PRIMARY KEY,product_id TEXT,name TEXT,price_cents INTEGER,billing TEXT,position INTEGER DEFAULT 0);INSERT INTO product_offers(id,product_id,name,price_cents,billing) VALUES('of1','p1','Anual',30000,'anual'),('of2','p1','Mensal',5990,'mensal')");
 db.exec("CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO courses VALUES('c1','dono','Base'),('c2','dono','Avançado')");
 db.exec("CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT,title TEXT)");
 db.exec("CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT)");
 db.exec('CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id))');
 db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,buyer_email TEXT,amount_cents INTEGER,status TEXT)");
 const g=setupGrupos(db,{uid:()=>Math.random().toString(36).slice(2,14),json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body});
 const e=setupEntitlements(db);
 return {db,g,e};
}
const req=(m,b)=>({method:m,_body:b||{},headers:{},url:'/api/painel/oferta-cursos?offer_id=of1'});
const dono={id:'dono'};

test('grupo de alunos: criar, adicionar membros, liberar e revogar curso',async()=>{
 const {db,g}=mk();
 let res={};await g(req('POST',{name:'Turma Janeiro'}),res,'/api/painel/grupos',dono);
 assert.equal(res.status,201);const gid=res.data.id;
 res={};await g(req('POST',{email:'ana@x.com'}),res,'/api/painel/grupos/'+gid+'/membros',dono);
 assert.equal(res.status,200);
 res={};await g(req('POST',{email:'bia@x.com'}),res,'/api/painel/grupos/'+gid+'/membros',dono);
 assert.equal(res.status,200);
 res={};await g(req('POST',{email:'ninguem@x.com'}),res,'/api/painel/grupos/'+gid+'/membros',dono);
 assert.equal(res.status,404);
 res={};await g(req('POST',{course_id:'c1'}),res,'/api/painel/grupos/'+gid+'/curso',dono);
 assert.equal(res.data.liberados,2);
 assert.ok(db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='a1'").get());
 assert.ok(db.prepare("SELECT 1 FROM enrollment_grants WHERE source='group' AND source_id=?").get(gid));
 // remover um membro e revogar o curso: a revogação vale para toda concessão feita pelo grupo, inclusive de ex-membros
 res={};await g(req('DELETE',{user_id:'a2'}),res,'/api/painel/grupos/'+gid+'/membros',dono);
 assert.equal(res.status,200);
 res={};await g(req('DELETE',{course_id:'c1'}),res,'/api/painel/grupos/'+gid+'/curso',dono);
 assert.equal(res.data.revogados,2);
 assert.ok(!db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='a1'").get());
 assert.ok(!db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='a2'").get());
 // dono de outro grupo não mexe
 res={};await g(req('GET'),res,'/api/painel/grupos/'+gid+'/membros',{id:'a1'});
 assert.equal(res.status,403);
});

test('liberação por oferta: pagamento concede só os cursos da oferta comprada',async()=>{
 const {db,g,e}=mk();
 // produto libera c1 por padrão; oferta of1 libera c2
 db.prepare('INSERT INTO product_courses(product_id,course_id) VALUES(?,?)').run('p1','c1');
 let res={};await g(req('PUT',{offer_id:'of1',course_ids:['c2']}),res,'/api/painel/oferta-cursos',dono);
 assert.equal(res.status,200);assert.equal(res.data.vinculados,1);
 res={};await g(req('GET',null),res,'/api/painel/oferta-cursos',dono);
 assert.equal(res.data.cursos.find(c=>c.id==='c2').vinculado,true);
 // pedido da oferta of1 -> só c2
 db.prepare("INSERT INTO orders(id,product_id,buyer_email,amount_cents,status,offer_id) VALUES('o1','p1','ana@x.com',30000,'pending_provider','of1')").run();
 let r=e.applyVerifiedPayment({provider:'asaas',eventId:'ev1',orderId:'o1',amountCents:30000,currency:'BRL',paymentReference:'ref1'});
 assert.equal(r.granted,1);
 assert.ok(db.prepare("SELECT 1 FROM enrollments WHERE course_id='c2' AND user_id='a1'").get());
 assert.ok(!db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='a1'").get());
 // pedido sem oferta -> cursos do produto
 db.prepare("INSERT INTO orders(id,product_id,buyer_email,amount_cents,status) VALUES('o2','p1','bia@x.com',5990,'pending_provider')").run();
 r=e.applyVerifiedPayment({provider:'asaas',eventId:'ev2',orderId:'o2',amountCents:5990,currency:'BRL',paymentReference:'ref2'});
 assert.equal(r.granted,1);
 assert.ok(db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='a2'").get());
 // provisionamento tardio (conta criada depois da compra) respeita a oferta
 db.prepare("INSERT INTO orders(id,product_id,buyer_email,amount_cents,status,offer_id) VALUES('o3','p1','novo@x.com',30000,'pending_provider','of1')").run();
 e.applyVerifiedPayment({provider:'asaas',eventId:'ev3',orderId:'o3',amountCents:30000,currency:'BRL',paymentReference:'ref3'});
 db.prepare("INSERT INTO users(id,name,email) VALUES('a3','Novo','novo@x.com')").run();
 const n=e.provisionPaidEntitlementsForUser('a3');
 assert.equal(n,1);
 assert.ok(db.prepare("SELECT 1 FROM enrollments WHERE course_id='c2' AND user_id='a3'").get());
});
