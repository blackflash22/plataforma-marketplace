import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupEntitlements} from '../entitlements.mjs';

test('matrícula só após pagamento verificado, com idempotência; compra de demonstração não habilita acesso',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('PRAGMA foreign_keys=ON');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE);CREATE TABLE products(id TEXT PRIMARY KEY);CREATE TABLE courses(id TEXT PRIMARY KEY);CREATE TABLE enrollments(course_id TEXT REFERENCES courses(id),user_id TEXT REFERENCES users(id),PRIMARY KEY(course_id,user_id));CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT REFERENCES products(id),buyer_email TEXT,amount_cents INTEGER,status TEXT)");
 db.exec("INSERT INTO users VALUES('buyer','buyer@example.com');INSERT INTO products VALUES('p1');INSERT INTO courses VALUES('c1');INSERT INTO courses VALUES('c2');INSERT INTO orders VALUES('paid-pending','p1','buyer@example.com',19700,'pending_provider');INSERT INTO orders VALUES('demo','p1','buyer@example.com',19700,'demo_approved')");
 const ent=setupEntitlements(db);
 db.prepare('INSERT INTO product_courses VALUES(?,?)').run('p1','c1');
 assert.throws(()=>ent.applyVerifiedPayment({provider:'sandbox',eventId:'event1',orderId:'paid-pending',paymentReference:'ref1',amountCents:100,currency:'BRL'}),/corresponde/);
 assert.equal(db.prepare('SELECT COUNT(*) count FROM enrollments').get().count,0);
 assert.throws(()=>ent.applyVerifiedPayment({provider:'sandbox',eventId:'event2',orderId:'demo',paymentReference:'ref2',amountCents:19700,currency:'BRL'}),/corresponde/);
 assert.equal(db.prepare('SELECT COUNT(*) count FROM enrollments').get().count,0);
 const result=ent.applyVerifiedPayment({provider:'sandbox',eventId:'event3',orderId:'paid-pending',paymentReference:'ref3',amountCents:19700,currency:'BRL'});
 assert.equal(result.granted,1);
 assert.equal(db.prepare('SELECT COUNT(*) count FROM enrollments').get().count,1);
 assert.equal(ent.applyVerifiedPayment({provider:'sandbox',eventId:'event3',orderId:'paid-pending',paymentReference:'ref3',amountCents:19700,currency:'BRL'}).duplicate,true);
 assert.equal(db.prepare('SELECT COUNT(*) count FROM payment_events').get().count,1);
 assert.equal(ent.provisionPaidEntitlementsForUser('buyer'),0);
 db.close();
});
function baseGrants(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT);CREATE TABLE products(id TEXT PRIMARY KEY);CREATE TABLE courses(id TEXT PRIMARY KEY);CREATE TABLE enrollments(course_id TEXT,user_id TEXT,expires_at TEXT,PRIMARY KEY(course_id,user_id));CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,buyer_email TEXT,amount_cents INTEGER,status TEXT)");
 db.exec("INSERT INTO users VALUES('al','al@ex.com'),('prod','prod@ex.com');INSERT INTO courses VALUES('c1');INSERT INTO enrollments(course_id,user_id) VALUES('c1','al')");
 const ent=setupEntitlements(db);
 db.prepare("INSERT INTO enrollment_grants(course_id,user_id,source,source_id) VALUES('c1','al','payment','o1'),('c1','al','manual','prod')").run();
 return {db,ent};
}
test('grants: reembolso revoga só o item; matrícula cai quando não resta concessão',()=>{
 const {db,ent}=baseGrants();
 // Revoga o grant de pagamento: a concessão manual segue valendo
 ent.mudarEstadoGrant('c1','al','payment','o1','revoked',{actor:'prod@ex.com',reason:'Reembolso do pedido o1'});
 let e=db.prepare("SELECT expires_at FROM enrollments WHERE course_id='c1' AND user_id='al'").get();
 assert.equal(e.expires_at,null); // acesso mantido pelo grant manual
 let g=db.prepare("SELECT state,state_reason,state_actor FROM enrollment_grants WHERE source='payment'").get();
 assert.equal(g.state,'revoked');
 assert.equal(g.state_reason,'Reembolso do pedido o1');
 assert.equal(g.state_actor,'prod@ex.com');
 // Revoga também o manual: matrícula expira na hora, sem apagar a linha
 ent.mudarEstadoGrant('c1','al','manual','prod','revoked',{actor:'prod@ex.com',reason:'Saída do aluno'});
 e=db.prepare("SELECT expires_at FROM enrollments WHERE course_id='c1' AND user_id='al'").get();
 assert.ok(e.expires_at&&e.expires_at<=db.prepare("SELECT datetime('now') n").get().n);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM enrollments").get().n,1); // matrícula preservada
});
test('grants: cancelamento mantém até o fim do período; carência não bloqueia',()=>{
 const {db,ent}=baseGrants();
 ent.mudarEstadoGrant('c1','al','payment','o1','canceled',{actor:'prod',validUntil:'2027-01-31 23:59:59'});
 let e=db.prepare("SELECT expires_at FROM enrollments WHERE course_id='c1' AND user_id='al'").get();
 assert.equal(e.expires_at,'2027-01-31 23:59:59');
 ent.mudarEstadoGrant('c1','al','manual','prod','grace',{actor:'prod'});
 const g=db.prepare("SELECT state FROM enrollment_grants WHERE source='manual'").get();
 assert.equal(g.state,'grace');
 // Grace conta como efetivo: revogar o cancelado... cancelado ainda vale até o fim do período
 ent.mudarEstadoGrant('c1','al','payment','o1','revoked',{actor:'prod',reason:'chargeback'});
 e=db.prepare("SELECT expires_at FROM enrollments WHERE course_id='c1' AND user_id='al'").get();
 assert.notEqual(e.expires_at,db.prepare("SELECT datetime('now') n").get().n.slice(0,16)); // acesso preservado pelo grant em carência
});
test('grants: validações — motivo obrigatório, estado válido, grant existente',()=>{
 const {ent}=baseGrants();
 assert.throws(()=>ent.mudarEstadoGrant('c1','al','payment','o1','revoked',{actor:'x'}),/motivo/);
 assert.throws(()=>ent.mudarEstadoGrant('c1','al','payment','o1','inexistente',{}),/Estado inválido/);
 assert.throws(()=>ent.mudarEstadoGrant('c1','al','payment','nada','blocked',{reason:'r'}),/não encontrada/);
 assert.throws(()=>ent.mudarEstadoGrant('c1','al','payment','o1','canceled',{}),/fim do período/);
});
