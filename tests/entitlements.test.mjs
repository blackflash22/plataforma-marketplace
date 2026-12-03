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
