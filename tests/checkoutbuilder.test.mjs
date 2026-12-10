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
test('versões do checkout: criar, publicar preservando a anterior, excluir só rascunho',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO users VALUES('dono')");
 db.exec("CREATE TABLE product_offers(id TEXT PRIMARY KEY,product_id TEXT,name TEXT,price_cents INTEGER,billing TEXT,position INTEGER DEFAULT 0)");db.exec("CREATE TABLE product_bumps(product_id TEXT,bump_product_id TEXT)");db.exec("CREATE TABLE product_pixels(id TEXT PRIMARY KEY,product_id TEXT,provider TEXT,pixel_id TEXT)");
 db.exec("CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,slug TEXT);INSERT INTO products VALUES('p1','dono','Curso','curso-x')");
 const p=setupPainel(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body});
 const req=(m,b)=>({method:m,_body:b||{},headers:{},url:'/api/painel/checkouts?product_id=p1'});
 const me={id:'dono'};
 let res={};await p(req('POST',{product_id:'p1',name:'Black Friday',config:{checkout_title:'Oferta BF',components:{garantia_dias:7}}}),res,'/api/painel/checkouts',me);
 assert.equal(res.status,201);
 const v1=res.data.id;
 res={};await p(req('POST',{product_id:'p1',name:'Padrão nova',config:{checkout_title:'Nova padrão'}}),res,'/api/painel/checkouts',me);
 const v2=res.data.id;
 // Publica v1 como padrão
 res={};await p(req('POST',{product_id:'p1'}),res,'/api/painel/checkouts/'+v1+'/publicar',me);
 assert.equal(res.status,200);
 // Publica v2: v1 continua gravada (última versão válida preservada)
 res={};await p(req('POST',{product_id:'p1'}),res,'/api/painel/checkouts/'+v2+'/publicar',me);
 assert.equal(res.status,200);
 let vs=db.prepare('SELECT id,is_default,status FROM checkout_versions ORDER BY created_at').all();
 assert.equal(vs.length,2);
 assert.equal(db.prepare('SELECT id FROM checkout_versions WHERE is_default=1').get().id,v2);
 // A padrão não pode ser excluída; a outra pode
 res={};await p(req('DELETE',{product_id:'p1'}),res,'/api/painel/checkouts/'+v2,me);
 assert.equal(res.status,409);
 res={};await p(req('DELETE',{product_id:'p1'}),res,'/api/painel/checkouts/'+v1,me);
 assert.equal(res.status,200);
 // Config inválida não vira versão
 res={};await p(req('POST',{product_id:'p1',name:'Torta',config:{components:{garantia_dias:999}}}),res,'/api/painel/checkouts',me);
 assert.equal(res.status,400);
});
