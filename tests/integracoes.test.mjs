import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupIntegracoes} from '../integracoes.mjs';

function base(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO users VALUES('u1')");
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,slug TEXT,price_cents INTEGER,kind TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);INSERT INTO products(id,owner_id,title,slug,price_cents,kind) VALUES('p1','u1','Curso X','curso-x',4990,'unico')");
 db.exec('CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,buyer_email TEXT,amount_cents INTEGER,status TEXT,offer_name TEXT,billing TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec("INSERT INTO orders(id,product_id,buyer_email,amount_cents,status,offer_name,billing) VALUES('o1','p1','ana@ex.com',4990,'demo_approved',NULL,'unico')");
 db.exec('CREATE TABLE subscriptions(id TEXT PRIMARY KEY,order_id TEXT,product_id TEXT,buyer_email TEXT,billing TEXT,amount_cents INTEGER,status TEXT,next_charge_at TEXT,canceled_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 return setupIntegracoes(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,limit:()=>false});
}
const req=(m,b,h)=>({method:m,_body:b||{},headers:h||{}});
const me={id:'u1'};

test('webhook CRUD com validação de URL e entregas simuladas',async()=>{
 const i=base();
 let res={};await i.painel(req('POST',{name:'Meu hook',url:'http://inseguro.com'}),res,'/api/painel/webhooks',me);
 assert.equal(res.status,400);
 res={};await i.painel(req('POST',{name:'Meu hook',url:'https://meusistema.com/hook'}),res,'/api/painel/webhooks',me);
 assert.equal(res.status,201);
 i.dispatch('u1','p1','venda_aprovada',{order_id:'o1',amount_cents:4990});
 res={};await i.painel(req('GET'),res,'/api/painel/webhooks',me);
 assert.equal(res.data.webhooks[0].entregas,1);
 const wid=res.data.webhooks[0].id;
 res={};await i.painel(req('GET'),res,'/api/painel/webhooks/'+wid+'/entregas',me);
 assert.equal(res.data.entregas[0].event,'venda_aprovada');
 assert.equal(res.data.entregas[0].status,'simulado');
});

test('API key: cria uma vez, lê vendas só do dono, revoga',async()=>{
 const i=base();
 let res={};await i.painel(req('POST',{name:'integração ERP'}),res,'/api/painel/apikeys',me);
 assert.equal(res.status,201);
 const key=res.data.key;
 res={};await i.publica(req('GET',{},{}),res,'/api/v1/vendas');
 assert.equal(res.status,401);
 res={};await i.publica(req('GET',{},{'x-api-key':key}),res,'/api/v1/vendas');
 assert.equal(res.status,200);
 assert.equal(res.data.vendas.length,1);
 assert.equal(res.data.vendas[0].produto,'Curso X');
 res={};await i.painel(req('GET'),res,'/api/painel/apikeys',me);
 await i.painel(req('DELETE'),{},'/api/painel/apikeys/'+res.data.chaves[0].id,me);
 res={};await i.publica(req('GET',{},{'x-api-key':key}),res,'/api/v1/vendas');
 assert.equal(res.status,401);
});
test('outbox: dedupe de efeito econômico — mesmo pedido não dispara o mesmo evento 2x',async()=>{
 const i=base();
 let res={};await i.painel(req('POST',{name:'Hook',url:'https://meusistema.com/hook'}),res,'/api/painel/webhooks',me);
 assert.equal(res.status,201);
 i.dispatch('u1','p1','venda_aprovada',{order_id:'o1',amount_cents:4990});
 i.dispatch('u1','p1','venda_aprovada',{order_id:'o1',amount_cents:4990}); // replay do PSP
 i.dispatch('u1','p1','venda_upsell',{order_id:'o1',amount_cents:1000}); // evento diferente, mesmo pedido: entra
 i.dispatch('u1','p1','venda_aprovada',{order_id:'o2',amount_cents:4990}); // pedido diferente: entra
 res={};await i.painel(req('GET'),res,'/api/painel/webhooks',me);
 assert.equal(res.data.webhooks[0].entregas,3);
});
