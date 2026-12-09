import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupRecuperacao} from '../recuperacao.mjs';

function base(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT,hidden INTEGER NOT NULL DEFAULT 0)');
 db.exec("INSERT INTO products VALUES('p1','u1','Curso X',0)");
 db.exec('CREATE TABLE email_logs(id TEXT PRIMARY KEY,product_id TEXT,order_id TEXT,recipient TEXT,kind TEXT,subject TEXT,body TEXT,language TEXT)');
 const h=setupRecuperacao(db,{json:(res,st,d)=>{res.status=st;res.data=d},body:async req=>req._body,limit:()=>false});
 return {db,h};
}
const req=(m,b)=>({method:m,_body:b||{}});
const me={id:'u1'};

test('sessão de checkout pública e conversão apaga abandono',async()=>{
 const {db,h}=base(),res={};
 await h.handler(req('POST',{product_id:'p1',buyer_email:'ANA@ex.com',buyer_name:'Ana'}),res,'/api/checkout-session',null);
 assert.equal(res.status,201);
 assert.equal(db.prepare('SELECT status FROM checkout_sessions').get().status,'iniciado');
 h.marcarConvertida('p1','ana@ex.com');
 assert.equal(db.prepare('SELECT status FROM checkout_sessions').get().status,'convertido');
});

test('abandono após 30 min dispara e-mail simulado só com agente ligado',async()=>{
 const {db,h}=base();
 await h.handler(req('POST',{product_id:'p1',buyer_email:'ana@ex.com'}),{},'/api/checkout-session',null);
 db.prepare("UPDATE checkout_sessions SET updated_at=datetime('now','-31 minutes')").run();
 // sem agente: vira abandonado, sem e-mail
 let res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(res.data.sessoes[0].status,'abandonado');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,0);
 // com agente: e-mail de recuperação e status recuperado
 db.prepare("UPDATE products SET recovery_agent=1 WHERE id='p1'").run();
 db.prepare("UPDATE checkout_sessions SET status='iniciado',updated_at=datetime('now','-31 minutes')").run();
 res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(res.data.sessoes[0].status,'recuperado');
 assert.equal(db.prepare('SELECT kind FROM email_logs').get().kind,'recuperacao_carrinho');
});

test('toggle do agente exige dono e lista exige login',async()=>{
 const {h}=base();
 const res={};await h.handler(req('POST',{product_id:'p1',active:true}),res,'/api/painel/recuperacao/agente',null);
 assert.equal(res.status,401);
 const res2={};await h.handler(req('POST',{product_id:'p1',active:true}),res2,'/api/painel/recuperacao/agente',{id:'outro'});
 assert.equal(res2.status,403);
});
