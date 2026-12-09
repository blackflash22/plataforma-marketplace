import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Readable} from 'node:stream';
import {createCieloGateway} from '../cielo.mjs';

function mk(env={},fetcher){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,buyer_name TEXT,buyer_email TEXT,amount_cents INTEGER,status TEXT);INSERT INTO orders VALUES('o1','Comprador','c@x.com',19700,'demo_approved')");
 db.exec("CREATE TABLE payment_attempts(order_id TEXT PRIMARY KEY,provider_payment_id TEXT UNIQUE,status TEXT NOT NULL DEFAULT 'initiating',created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const g=createCieloGateway(db,{env:{CIELO_SANDBOX:'true',...env},fetcher});
 const call=async(path,method,payload,user)=>{const req=Readable.from(payload?[Buffer.from(JSON.stringify(payload))]:[]);req.method=method;req.headers={};req.socket={};let status=0,data;const res={writeHead(n){status=n},end(v){data=JSON.parse(v)}};await g.handle(req,res,path,user);return{status,data}};
 return{call,db};
}

test('sem credenciais: status informa e cobrança é 503, nada é cobrado',async()=>{
 const f=mk();
 const s=await f.call('/api/payments/cielo/status','GET');
 assert.equal(s.status,200);assert.equal(s.data.configured,false);assert.equal(s.data.acceptsRealPayments,false);
 const c=await f.call('/api/payments/cielo/checkout','POST',{order_id:'o1'},{id:'u'});
 assert.equal(c.status,503);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM payment_attempts').get().n,0);
});

test('sandbox com credenciais e fetch simulado: cria cobrança Pix e registra tentativa',async()=>{
 const sent=[];
 const fetcher=async(url,opts)=>{sent.push({url,body:JSON.parse(opts.body)});return{ok:true,json:async()=>({Payment:{PaymentId:'pay-123',Status:12,QrCodeString:'pixcopiaecola'}})}};
 const f=mk({CIELO_MERCHANT_ID:'mid-0123456789',CIELO_MERCHANT_KEY:'mkey-0123456789'},fetcher);
 const c=await f.call('/api/payments/cielo/checkout','POST',{order_id:'o1',method:'pix'},{id:'u'});
 assert.equal(c.status,200);
 assert.equal(c.data.sandbox,true);
 assert.equal(c.data.payment_id,'pay-123');
 assert.equal(c.data.pix_copy_paste,'pixcopiaecola');
 assert.match(sent[0].url,/apisandbox\.cieloecommerce\.cielo\.com\.br\/1\/sales\//);
 assert.equal(sent[0].body.Payment.Type,'Pix');
 assert.equal(sent[0].body.Payment.Amount,19700);
 assert.equal(f.db.prepare('SELECT provider_payment_id FROM payment_attempts WHERE order_id=?').get('o1').provider_payment_id,'pay-123');
});

test('pedido pago não cobra de novo; falha da Cielo vira 502 sem derrubar',async()=>{
 const f=mk({CIELO_MERCHANT_ID:'mid-0123456789',CIELO_MERCHANT_KEY:'mkey-0123456789'},async()=>({ok:false,status:400,json:async()=>([{Message:'cartão inválido'}])}));
 f.db.prepare("UPDATE orders SET status='paid' WHERE id='o1'").run();
 const c=await f.call('/api/payments/cielo/checkout','POST',{order_id:'o1'},{id:'u'});
 assert.equal(c.status,409);
 f.db.prepare("UPDATE orders SET status='demo_approved' WHERE id='o1'").run();
 const c2=await f.call('/api/payments/cielo/checkout','POST',{order_id:'o1'},{id:'u'});
 assert.equal(c2.status,502);
});
