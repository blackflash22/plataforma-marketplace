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
function baseFunil(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT)');
 db.exec("INSERT INTO users VALUES('u1','prod@ex.com')");
 db.exec('CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,price_cents INTEGER,hidden INTEGER NOT NULL DEFAULT 0,thank_you TEXT,image_url TEXT)');
 db.exec("INSERT INTO products(id,owner_id,title,price_cents,hidden) VALUES('p1','u1','Principal',4990,0),('pU','u1','Mentoria',20000,0),('pD','u1','Versão Light',8000,0)");
 db.exec('CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,affiliate_id TEXT,buyer_name TEXT,buyer_email TEXT,amount_cents INTEGER,platform_fee_cents INTEGER,affiliate_fee_cents INTEGER,producer_net_cents INTEGER,status TEXT,offer_name TEXT)');
 const h=setupPosVenda(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,registrarEmails:()=>{}});
 db.prepare("INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status,thankyou_key) VALUES('o1','p1',NULL,'Ana Silva','ana@ex.com',4990,399,0,4591,'demo_approved','segredo')").run();
 db.prepare("INSERT INTO funnel_steps(id,product_id,kind,target_product_id,discount_pct,position) VALUES('s1','p1','upsell','pU',10,0),('s2','p1','downsell','pD',50,1)").run();
 return {db,h};
}
test('funil: recusa do upsell mostra o downsell; recusa não cancela o pedido principal',async()=>{
 const {db,h}=baseFunil();
 const g={};await h(req('GET'),g,'/api/obrigado/o1',url('segredo'));
 assert.equal(g.data.funil.step_id,'s1');
 assert.equal(g.data.funil.final_cents,18000); // 20000 - 10%
 assert.equal(g.data.upsell,null); // funil tem precedência sobre o upsell único
 const r={};await h(req('POST',{key:'segredo',step_id:'s1',action:'decline'}),r,'/api/obrigado/o1/funil',url());
 assert.equal(r.status,200);
 assert.equal(r.data.next.step_id,'s2');
 assert.equal(r.data.next.final_cents,4000); // 8000 - 50%
 const principal=db.prepare("SELECT status FROM orders WHERE id='o1'").get();
 assert.equal(principal.status,'demo_approved'); // pedido principal intacto
 const r2={};await h(req('POST',{key:'segredo',step_id:'s2',action:'decline'}),r2,'/api/obrigado/o1/funil',url());
 assert.equal(r2.data.next,null);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM orders WHERE parent_order_id='o1'").get().n,0);
});
test('funil: aceite cria pedido filho com desconto, é idempotente e anti-ciclo',async()=>{
 const {db,h}=baseFunil();
 const r={};await h(req('POST',{key:'segredo',step_id:'s1',action:'accept'}),r,'/api/obrigado/o1/funil',url());
 assert.equal(r.status,201);
 assert.equal(r.data.child.amount_cents,18000);
 const filho=db.prepare("SELECT * FROM orders WHERE parent_order_id='o1'").get();
 assert.equal(filho.product_id,'pU');
 assert.equal(filho.funnel_step_id,'s1');
 // Depois do aceite, o próximo passo é o downsell; reenviar o mesmo passo dá 409
 assert.equal(r.data.next.step_id,'s2');
 const dup={};await h(req('POST',{key:'segredo',step_id:'s1',action:'accept'}),dup,'/api/obrigado/o1/funil',url());
 assert.equal(dup.status,409);
 // Anti-ciclo: passo cujo destino já foi comprado no funil é pulado
 db.prepare("INSERT INTO funnel_steps(id,product_id,kind,target_product_id,discount_pct,position) VALUES('s3','p1','upsell','pU',0,2)").run();
 const g={};await h(req('GET'),g,'/api/obrigado/o1',url('segredo'));
 assert.equal(g.data.funil.step_id,'s2'); // s3 (pU já comprado) não aparece antes de s2... s2 não respondida vem primeiro
 const r2={};await h(req('POST',{key:'segredo',step_id:'s2',action:'decline'}),r2,'/api/obrigado/o1/funil',url());
 assert.equal(r2.data.next,null); // s3 foi pulado pelo anti-ciclo
});
test('funil: passo fora de ordem ou de outro produto é recusado',async()=>{
 const {h}=baseFunil();
 const r={};await h(req('POST',{key:'segredo',step_id:'s2',action:'accept'}),r,'/api/obrigado/o1/funil',url());
 assert.equal(r.status,409); // s2 não é o passo atual (s1 vem antes)
 const r2={};await h(req('POST',{key:'segredo',step_id:'inexistente',action:'accept'}),r2,'/api/obrigado/o1/funil',url());
 assert.equal(r2.status,404);
 const r3={};await h(req('POST',{key:'errada',step_id:'s1',action:'accept'}),r3,'/api/obrigado/o1/funil',url());
 assert.equal(r3.status,404);
});
