import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupEntitlements} from '../entitlements.mjs';

function base(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT)');
 db.exec("INSERT INTO users VALUES('u1','aluna@ex.com')");
 db.exec('CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT)');
 db.exec("INSERT INTO products(id,owner_id,title) VALUES('pm','dono','Mensal'),('pa','dono','Anual'),('pv','dono','Vitalicio')");
 db.exec('CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT)');
 db.exec("INSERT INTO courses VALUES('c1','dono','Curso')");
 db.exec('CREATE TABLE enrollments(course_id TEXT,user_id TEXT,expires_at TEXT,PRIMARY KEY(course_id,user_id))');
 db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,offer_id TEXT,buyer_email TEXT,amount_cents INTEGER,status TEXT)");
 const e=setupEntitlements(db);
 db.prepare("INSERT INTO product_courses VALUES('pm','c1')").run();
 db.prepare("INSERT INTO product_courses VALUES('pa','c1')").run();
 db.prepare("INSERT INTO product_courses VALUES('pv','c1')").run();
 return {db,e};
}
const pago=(db,id,prod,valor=4900)=>db.prepare("INSERT INTO orders VALUES(?,?,NULL,'aluna@ex.com',?,'pending_provider')").run(id,prod,valor);

test('pagamento de produto com duração define expiração conforme o plano',()=>{
 const {db,e}=base();
 db.prepare('UPDATE products SET duration_days=30 WHERE id=?').run('pm');
 pago(db,'o1','pm');
 const r=e.applyVerifiedPayment({provider:'teste',eventId:'ev1',orderId:'o1',amountCents:4900,currency:'BRL',paymentReference:'ref1'});
 assert.equal(r.granted,1);
 const exp=db.prepare('SELECT expires_at FROM enrollments WHERE course_id=? AND user_id=?').get('c1','u1').expires_at;
 assert.ok(exp,'expiração deve existir');
 const dias=(new Date(exp.replace(' ','T')+'Z')-Date.now())/86400000;
 assert.ok(dias>29&&dias<=30,'esperado ~30 dias, veio '+dias);
});

test('renovação estende o prazo a partir do vencimento atual',()=>{
 const {db,e}=base();
 db.prepare('UPDATE products SET duration_days=30 WHERE id=?').run('pm');
 db.prepare("INSERT INTO enrollments VALUES('c1','u1',datetime('now','+10 days'))").run();
 pago(db,'o2','pm');
 e.applyVerifiedPayment({provider:'teste',eventId:'ev2',orderId:'o2',amountCents:4900,currency:'BRL',paymentReference:'ref2'});
 const exp=db.prepare('SELECT expires_at FROM enrollments').get().expires_at;
 const dias=(new Date(exp.replace(' ','T')+'Z')-Date.now())/86400000;
 assert.ok(dias>39&&dias<=40,'esperado ~40 dias (10 restantes + 30), veio '+dias);
});

test('produto vitalício remove validade e matrícula vencida bloqueia acesso',()=>{
 const {db,e}=base();
 pago(db,'o3','pv');
 e.applyVerifiedPayment({provider:'teste',eventId:'ev3',orderId:'o3',amountCents:4900,currency:'BRL',paymentReference:'ref3'});
 assert.equal(db.prepare('SELECT expires_at FROM enrollments').get().expires_at,null);
 db.prepare("UPDATE enrollments SET expires_at=datetime('now','-1 day')").run();
 const bloqueado=db.prepare("SELECT 1 FROM enrollments WHERE course_id='c1' AND user_id='u1' AND (expires_at IS NULL OR expires_at>datetime('now'))").get();
 assert.equal(bloqueado,undefined);
});

test('provisionamento ao criar conta aplica a duração do produto pago',()=>{
 const {db,e}=base();
 db.prepare('UPDATE products SET duration_days=365 WHERE id=?').run('pa');
 db.prepare("INSERT INTO orders VALUES('o4','pa',NULL,'aluna@ex.com',4900,'paid')").run();
 const n=e.provisionPaidEntitlementsForUser('u1');
 assert.equal(n,1);
 const exp=db.prepare('SELECT expires_at FROM enrollments').get().expires_at;
 const dias=(new Date(exp.replace(' ','T')+'Z')-Date.now())/86400000;
 assert.ok(dias>364&&dias<=365,'esperado ~365 dias, veio '+dias);
});
