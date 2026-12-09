import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupFinanceiro} from '../financeiro.mjs';

test('financeiro: saldo de vendas pagas e saque simulado com validação',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO users VALUES('dono'),('outro')");
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO products VALUES('p1','dono','Curso'),('p2','outro','Alheio')");
 db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,amount_cents INTEGER,producer_net_cents INTEGER,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 db.prepare("INSERT INTO orders(id,product_id,amount_cents,producer_net_cents,status) VALUES('o1','p1',10000,8700,'paid')").run();
 db.prepare("INSERT INTO orders(id,product_id,amount_cents,producer_net_cents,status) VALUES('o2','p1',5000,4350,'paid')").run();
 db.prepare("INSERT INTO orders(id,product_id,amount_cents,producer_net_cents,status) VALUES('o3','p1',9900,8600,'demo_approved')").run(); // demo não entra
 db.prepare("INSERT INTO orders(id,product_id,amount_cents,producer_net_cents,status) VALUES('o4','p2',7700,6700,'paid')").run(); // de outro produtor
 const f=setupFinanceiro(db,{uid:()=>Math.random().toString(36).slice(2,14),json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,limit:()=>false});
 const req=(m,b)=>({method:m,_body:b||{},headers:{}});
 const dono={id:'dono'};
 let res={};await f(req('GET'),res,'/api/painel/financeiro',dono);
 assert.equal(res.data.saldo.disponivel_cents,13050);
 assert.equal(res.data.saldo.vendas_pagas,2);
 res={};await f(req('POST',{amount_cents:500}),res,'/api/painel/financeiro/saque',dono);
 assert.equal(res.status,400); // abaixo do mínimo
 res={};await f(req('POST',{amount_cents:99999}),res,'/api/painel/financeiro/saque',dono);
 assert.equal(res.status,400); // saldo insuficiente
 res={};await f(req('POST',{amount_cents:5000}),res,'/api/painel/financeiro/saque',dono);
 assert.equal(res.status,201);assert.equal(res.data.status,'simulado');
 res={};await f(req('GET'),res,'/api/painel/financeiro',dono);
 assert.equal(res.data.saldo.disponivel_cents,8050);
 assert.equal(res.data.saldo.sacado_cents,5000);
 res={};await f(req('GET'),res,'/api/painel/financeiro',{id:'outro'});
 assert.equal(res.data.saldo.disponivel_cents,6700);
});
