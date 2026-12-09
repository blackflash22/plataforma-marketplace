import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupPainel} from '../painel.mjs';

test('componentes do checkout: validação e persistência',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO users VALUES('dono')");
 db.exec("CREATE TABLE product_offers(id TEXT PRIMARY KEY,product_id TEXT,name TEXT,price_cents INTEGER,billing TEXT,position INTEGER DEFAULT 0)");db.exec("CREATE TABLE product_bumps(product_id TEXT,bump_product_id TEXT)");db.exec("CREATE TABLE product_pixels(id TEXT PRIMARY KEY,product_id TEXT,provider TEXT,pixel_id TEXT)");db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);INSERT INTO products VALUES('p1','dono','Curso')");
 const p=setupPainel(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body});
 const req=(m,b)=>({method:m,_body:b||{},headers:{},url:'/api/painel/config?product_id=p1'});
 const me={id:'dono'};
 let res={};
 await p(req('POST',{product_id:'p1',components:{garantia_dias:7,selo_seguro:true,contagem_minutos:15,cor_destaque:'#ff6600',depoimentos:[{nome:'Ana',texto:'Adorei'}],faq:[{pergunta:'Tem certificado?',resposta:'Sim'}]}}),res,'/api/painel/config',me);
 assert.equal(res.status,200);
 res={};await p(req('GET'),res,'/api/painel/config',me);
 const c=res.data.config.components;
 assert.equal(c.garantia_dias,7);assert.equal(c.selo_seguro,true);assert.equal(c.contagem_minutos,15);assert.equal(c.cor_destaque,'#ff6600');
 assert.equal(c.depoimentos[0].nome,'Ana');assert.equal(c.faq[0].pergunta,'Tem certificado?');
 res={};await p(req('POST',{product_id:'p1',components:{garantia_dias:999}}),res,'/api/painel/config',me);
 assert.equal(res.status,400);
 res={};await p(req('POST',{product_id:'p1',components:{cor_destaque:'red'}}),res,'/api/painel/config',me);
 assert.equal(res.status,400);
 res={};await p(req('POST',{product_id:'p1',components:{depoimentos:[{nome:'',texto:''}]}}),res,'/api/painel/config',me);
 assert.equal(res.status,200); // linhas vazias são descartadas
 res={};await p(req('GET'),res,'/api/painel/config',me);
 assert.equal(res.data.config.components.depoimentos.length,0);
});
