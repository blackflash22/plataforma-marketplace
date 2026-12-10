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

test('B12: dedupe por efeito/destinatário — varreduras repetidas não reenviam',async()=>{
 const {db,h}=base();
 db.prepare("UPDATE products SET recovery_agent=1 WHERE id='p1'").run();
 await h.handler(req('POST',{product_id:'p1',buyer_email:'ana@ex.com'}),{},'/api/checkout-session',null);
 db.prepare("UPDATE checkout_sessions SET updated_at=datetime('now','-31 minutes')").run();
 let res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,1);
 // segunda e terceira varredura: nenhum e-mail novo
 res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,1,'dedupe suprime reenvio');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM recovery_jobs WHERE state='enviado'").get().n,1);
});

test('B12: aprovação cancela trabalho pendente de recuperação',async()=>{
 const {db,h}=base();
 db.prepare("UPDATE products SET recovery_agent=1 WHERE id='p1'").run();
 await h.handler(req('POST',{product_id:'p1',buyer_email:'bia@ex.com'}),{},'/api/checkout-session',null);
 db.prepare("UPDATE checkout_sessions SET updated_at=datetime('now','-31 minutes')").run();
 // compra aprovada antes de qualquer varredura
 h.marcarConvertida('p1','bia@ex.com');
 const res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,0,'nenhum contato após aprovação');
 assert.equal(db.prepare("SELECT COUNT(*) n FROM recovery_jobs WHERE state='pendente'").get().n,0,'nada pendente');
 // job pendente com vencimento futuro também é cancelado
 db.prepare("UPDATE checkout_sessions SET status='iniciado',updated_at=datetime('now','-31 minutes')").run();
 db.prepare("INSERT INTO recovery_jobs(id,session_id,kind,dedupe_key,due_at) SELECT 'j1',id,'agente_carrinho','k1',datetime('now','+30 minutes') FROM checkout_sessions").run();
 h.marcarConvertida('p1','bia@ex.com');
 assert.equal(db.prepare("SELECT state FROM recovery_jobs WHERE id='j1'").get().state,'cancelado');
 db.prepare("UPDATE recovery_jobs SET due_at=datetime('now','-1 minute') WHERE id='j1'").run();
 await h.handler(req('GET'),{},'/api/painel/recuperacao',me);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,0,'job cancelado não envia mesmo vencido');
});

test('B12: sem autorização de contato o job é suprimido',async()=>{
 const {db,h}=base();
 db.prepare("UPDATE products SET recovery_agent=1 WHERE id='p1'").run();
 await h.handler(req('POST',{product_id:'p1',buyer_email:'cris@ex.com',contact_optin:false}),{},'/api/checkout-session',null);
 db.prepare("UPDATE checkout_sessions SET updated_at=datetime('now','-31 minutes')").run();
 const res={};await h.handler(req('GET'),res,'/api/painel/recuperacao',me);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM email_logs').get().n,0,'sem opt-in não envia');
 assert.equal(db.prepare("SELECT state FROM recovery_jobs").get().state,'suprimido');
 assert.equal(res.data.sessoes[0].contact_optin,0,'painel mostra a autorização');
 assert.ok(Array.isArray(res.data.jobs));
});
