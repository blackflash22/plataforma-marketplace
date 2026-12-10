import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupCheckout} from '../checkout.mjs';
function base(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE products(id TEXT PRIMARY KEY,price_cents INTEGER)');
 db.exec('CREATE TABLE product_offers(id TEXT PRIMARY KEY,product_id TEXT,name TEXT,price_cents INTEGER,billing TEXT)');
 db.exec('CREATE TABLE product_coupons(id TEXT PRIMARY KEY,product_id TEXT,code TEXT,percent_off INTEGER,active INTEGER)');
 db.exec('CREATE TABLE orders(id TEXT PRIMARY KEY)');
 db.prepare('INSERT INTO products VALUES(?,?)').run('p1',4990);db.prepare('INSERT INTO products VALUES(?,?)').run('b1',1000);
 db.prepare('INSERT INTO product_offers VALUES(?,?,?,?,?)').run('o1','p1','Anual',30000,'anual');
 db.prepare('INSERT INTO product_coupons VALUES(?,?,?,?,?)').run('c1','p1','OFF15',15,1);db.prepare('INSERT INTO product_coupons VALUES(?,?,?,?,?)').run('c2','p1','OFF',50,0);
 const c=setupCheckout(db);db.prepare('INSERT INTO product_bumps(product_id,bump_product_id) VALUES(?,?)').run('p1','b1');return {db,c};
}
test('preço da oferta, cupom ativo e order bump',()=>{
 const {c}=base(),p={id:'p1',price_cents:4990};
 assert.equal(c.precificar(p,{}).amount,4990);
 assert.equal(c.precificar(p,{offer_id:'o1'}).amount,30000);
 const r=c.precificar(p,{offer_id:'o1',coupon:'off15',bump_ids:['b1']});
 assert.equal(r.discount,4500);assert.equal(r.amount,26500);assert.equal(r.billing,'anual');
});
test('rejeita cupom inativo, oferta de outro produto e bump não configurado',()=>{
 const {c}=base(),p={id:'p1',price_cents:4990};
 assert.ok(c.precificar(p,{coupon:'OFF'}).error);
 assert.ok(c.precificar(p,{offer_id:'zzz'}).error);
 assert.ok(c.precificar(p,{bump_ids:['p1']}).error);
});
test('assinatura só para planos recorrentes',()=>{
 const {db,c}=base(),p={id:'p1',price_cents:4990};
 db.prepare('INSERT INTO orders(id) VALUES(?)').run('ord1');
 assert.equal(c.registrarAssinatura('ord1',p,'a@b.com',{billing:'unico',amount:100,bump:0}),null);
 assert.ok(c.registrarAssinatura('ord1',p,'a@b.com',{billing:'mensal',amount:5990,bump:0}));
 assert.equal(db.prepare('SELECT status FROM subscriptions').get().status,'demo_ativa');
});
test('pedidos de demonstração nunca disparam e-mail real',async()=>{
 const {db}=base();
 let enviados=0;
 const mailerFalso={configured:true,send:async()=>{enviados++;return{ok:true}}};
 const c=setupCheckout(db,{mailer:mailerFalso});
 db.prepare('INSERT INTO orders(id) VALUES(?)').run('ord2');
 const p={id:'p1',title:'Produto X',email_language:'pt-BR'};
 c.registrarEmails({orderId:'ord2',p,calc:{amount:4990,code:null},buyerName:'Zé',buyerEmail:'vitima@qualquer.com',producerEmail:'prod@x.com',simular:true});
 await new Promise(r=>setTimeout(r,10));
 assert.equal(enviados,0,'pedido demo não pode enviar e-mail real');
 const corpos=db.prepare('SELECT kind,body FROM email_logs').all();
 assert.ok(corpos.length>=2,'e-mails demo ficam apenas registrados no log');
 assert.ok(corpos.every(x=>x.body.includes('SIMULAÇÃO')),'corpo marcado como simulação');
});
test('parcelamento: mensal não parcela; à vista/anual parcelam com validação no servidor',()=>{
 const {c}=base();
 assert.deepEqual(c.cotarParcelas(5990,'mensal').opcoes,[]);
 assert.equal(c.cotarParcelas(30000,'anual').opcoes.length,12);
 const calc={amount:30000,billing:'anual'};
 assert.deepEqual(c.aplicarParcelamento(calc,1),{total:30000,n:1,cada:30000});
 const p12=c.aplicarParcelamento(calc,12);
 assert.equal(p12.n,12);assert.ok(p12.cada>0);assert.equal(p12.total,p12.cada*12);
 assert.ok(c.aplicarParcelamento(calc,13).error);
 // mensal ignora parcelas mesmo se o cliente mandar n>1
 assert.deepEqual(c.aplicarParcelamento({amount:5990,billing:'mensal'},12),{total:5990,n:1,cada:5990});
});
test('configs de pagamento do produto: métodos, repetir e-mail, endereço e Instagram',()=>{
 const {c}=base();
 const p={id:'p1',pay_methods:'["pix"]',repeat_email:1,collect_address:1,collect_instagram:1};
 assert.deepEqual(c.metodosPagamento(p),['pix']);
 assert.deepEqual(c.metodosPagamento({pay_methods:'lixo'}),['cartao','pix']);
 assert.equal(c.validarComprador(p,{payment_method:'cartao'}),'Forma de pagamento indisponível para este produto');
 assert.equal(c.validarComprador(p,{payment_method:'pix',buyer_email:'a@b.com',buyer_email2:'a@c.com'}),'Os e-mails informados não conferem');
 assert.equal(c.validarComprador(p,{payment_method:'pix',buyer_email:'a@b.com',buyer_email2:'A@b.com'}),'Endereço incompleto: preencha todos os campos');
 assert.ok(c.validarComprador(p,{payment_method:'pix',buyer_email:'a@b.com',buyer_email2:'a@b.com',address_cep:'01001-000',address_street:'Rua X',address_number:'10',address_city:'SP',address_state:'SP'})==='Informe seu Instagram');
 assert.equal(c.validarComprador(p,{payment_method:'pix',buyer_email:'a@b.com',buyer_email2:'a@b.com',address_cep:'01001-000',address_street:'Rua X',address_number:'10',address_city:'SP',address_state:'SP',instagram:'@maria'}),null);
 // produto sem configs: comportamento antigo
 assert.equal(c.validarComprador({id:'p1'},{}),null);
});
test('cupom: vigência, escopo por oferta e limite de usos atômico',()=>{
 const {db,c}=base(),p={id:'p1',price_cents:4990};
 const ins=(code,st,en,max)=>db.prepare('INSERT INTO product_coupons(id,product_id,code,percent_off,active,starts_at,ends_at,max_uses) VALUES(?,?,?,?,1,?,?,?)').run('k'+code,'p1',code,10,st,en,max);
 ins('FUTURO','2999-01-01T00:00:00-03:00',null,null);
 ins('VENCIDO',null,'2020-01-01T23:59:59-03:00',null);
 ins('LIMITADO',null,null,1);
 ins('SOANUAL',null,null,null);
 db.prepare('INSERT INTO coupon_offers(coupon_id,offer_id) VALUES(?,?)').run('kSOANUAL','o1');
 assert.equal(c.precificar(p,{coupon:'FUTURO'}).error,'Cupom fora da vigência');
 assert.equal(c.precificar(p,{coupon:'VENCIDO'}).error,'Este cupom expirou');
 assert.equal(c.precificar(p,{coupon:'SOANUAL'}).error,'Cupom não vale para esta oferta'); // sem oferta = preço base, cupom restrito à o1
 assert.equal(c.precificar(p,{coupon:'SOANUAL',offer_id:'o1'}).discount,3000);
 assert.equal(c.precificar(p,{coupon:'LIMITADO'}).discount,499);
 assert.ok(c.consumirCupom(p,'LIMITADO'));
 assert.ok(!c.consumirCupom(p,'LIMITADO')); // esgotou no limite atômico
 assert.equal(c.precificar(p,{coupon:'LIMITADO'}).error,'Cupom esgotado');
 assert.ok(c.consumirCupom(p,null)); // sem cupom não bloqueia
});
test('order bump com oferta cobra o preço da oferta; sem oferta, o preço base',()=>{
 const {db,c}=base(),p={id:'p1',price_cents:4990};
 db.prepare("INSERT INTO product_offers VALUES('ob1','b1','Bump Black',700,'unico')").run();
 assert.equal(c.precificar(p,{bump_ids:['b1']}).amount,5990); // 4990 + 1000 (preço base do b1)
 db.prepare("UPDATE product_bumps SET offer_id='ob1' WHERE product_id='p1' AND bump_product_id='b1'").run();
 assert.equal(c.precificar(p,{bump_ids:['b1']}).amount,5690); // 4990 + 700 (oferta do bump)
});
