import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupPosVenda} from '../posvenda.mjs';

function base(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT)');
 db.exec("INSERT INTO users VALUES('u1','prod@ex.com')");
 db.exec('CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,price_cents INTEGER,hidden INTEGER NOT NULL DEFAULT 0,thank_you TEXT,image_url TEXT)');
 db.exec("INSERT INTO products(id,owner_id,title,price_cents,hidden) VALUES('p1','u1','Principal',4990,0),('p2','u1','Upsell X',10000,0)");
 db.exec('CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,affiliate_id TEXT,buyer_name TEXT,buyer_email TEXT,amount_cents INTEGER,platform_fee_cents INTEGER,affiliate_fee_cents INTEGER,producer_net_cents INTEGER,status TEXT,offer_name TEXT)');
 const h=setupPosVenda(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,registrarEmails:()=>{}});
 db.prepare("INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status,thankyou_key) VALUES('o1','p1',NULL,'Ana Silva','ana@ex.com',4990,399,0,4591,'demo_approved','segredo')").run();
 db.prepare("UPDATE products SET upsell_product_id='p2',upsell_discount_pct=50 WHERE id='p1'").run();
 return {db,h};
}
const url=k=>new URL('http://x/api/obrigado/o1'+(k?'?key='+k:''));
const req=(m,b)=>({method:m,_body:b});

test('página de obrigado exige a chave do pedido',async()=>{
 const {h}=base(),res={};
 await h(req('GET'),res,'/api/obrigado/o1',url('errada'));
 assert.equal(res.status,404);
 const ok={};await h(req('GET'),ok,'/api/obrigado/o1',url('segredo'));
 assert.equal(ok.status,200);
 assert.equal(ok.data.pedido.comprador,'Ana');
 assert.equal(ok.data.upsell.final_cents,5000);
 assert.equal(ok.data.upsell.discount_pct,50);
});

test('upsell de 1 clique cria pedido com desconto e é idempotente',async()=>{
 const {db,h}=base(),res={};
 await h(req('POST',{key:'segredo'}),res,'/api/obrigado/o1/upsell',url());
 assert.equal(res.status,201);
 assert.equal(res.data.amount_cents,5000);
 const filho=db.prepare("SELECT * FROM orders WHERE parent_order_id='o1'").get();
 assert.equal(filho.status,'demo_approved');
 assert.equal(filho.buyer_email,'ana@ex.com');
 const dup={};await h(req('POST',{key:'segredo'}),dup,'/api/obrigado/o1/upsell',url());
 assert.equal(dup.status,409);
});

test('upsell recusa chave errada e produto sem upsell',async()=>{
 const {db,h}=base(),res={};
 await h(req('POST',{key:'nope'}),res,'/api/obrigado/o1/upsell',url());
 assert.equal(res.status,404);
 db.prepare('UPDATE products SET upsell_product_id=NULL WHERE id=?').run('p1');
 const res2={};await h(req('POST',{key:'segredo'}),res2,'/api/obrigado/o1/upsell',url());
 assert.equal(res2.status,400);
});
