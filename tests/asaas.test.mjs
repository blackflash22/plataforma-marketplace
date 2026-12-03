import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {setupEntitlements} from '../entitlements.mjs';
import {createAsaasGateway} from '../asaas.mjs';
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT UNIQUE);CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),title TEXT,price_cents INTEGER,affiliate_pct INTEGER);CREATE TABLE affiliate_links(product_id TEXT,affiliate_id TEXT,code TEXT);CREATE TABLE courses(id TEXT PRIMARY KEY);CREATE TABLE enrollments(course_id TEXT REFERENCES courses(id),user_id TEXT REFERENCES users(id),PRIMARY KEY(course_id,user_id));CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT REFERENCES products(id),affiliate_id TEXT,buyer_name TEXT,buyer_email TEXT,amount_cents INTEGER,platform_fee_cents INTEGER,affiliate_fee_cents INTEGER,producer_net_cents INTEGER,status TEXT)");
 db.exec("INSERT INTO users VALUES('owner','Owner','owner@test.local');INSERT INTO users VALUES('buyer','Buyer','buyer@test.local');INSERT INTO products VALUES('prod','owner','Sandbox Course',19700,20);INSERT INTO courses VALUES('course');");
 const ent=setupEntitlements(db);db.prepare('INSERT INTO product_courses VALUES(?,?)').run('prod','course');
 let checked={status:'PENDING',value:197,externalReference:'',id:'pay_1'};
 let calls=[];
 const gateway=createAsaasGateway(db,ent,{env:{ASAAS_MODE:'sandbox',ASAAS_SANDBOX_API_KEY:'sandbox-test-key-long',ASAAS_SANDBOX_WEBHOOK_TOKEN:'sandbox-test-hook-token-long-123456'},fetcher:async(url,args)=>{
  calls.push([url,args]);
  const data=url.endsWith('/customers')?{id:'cus_1'}:url.endsWith('/payments')?{id:'pay_1',invoiceUrl:'https://sandbox.example/charge'}:checked;
  return {ok:true,json:async()=>data};
 }});
 async function request(path,method,body,user,token){
  const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  req.method=method;req.headers=token?{'asaas-access-token':token}:{};
  let status=0,response=null;
  const res={writeHead(code){status=code},end(s){response=JSON.parse(s)}};
  await gateway.handle(req,res,path,user);
  return {status,response};
 }
 return {db,gateway,request,calls,checked};
}
test('Asaas sandbox adapter: no credentials -> disabled',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY);CREATE TABLE orders(id TEXT PRIMARY KEY)');
 const g=createAsaasGateway(db,{applyVerifiedPayment(){}},{env:{}});
 assert.equal(g.ready(),false);
 db.close();
});
test('sandbox: requires producer wallet, verifies provider, grants once',async()=>{
 const {db,request,calls,checked}=setup();
 try{
  let r=await request('/api/payments/sandbox/checkout','POST',{product_id:'prod',cpf_cnpj:'12345678909'},{id:'buyer',name:'Buyer',email:'buyer@test.local'});
  assert.equal(r.status,409);
  r=await request('/api/payments/sandbox/wallet','POST',{wallet_id:'wallet_prod_12345'},{id:'owner'});
  assert.equal(r.status,200);
  r=await request('/api/payments/sandbox/checkout','POST',{product_id:'prod',cpf_cnpj:'12345678909'},{id:'buyer',name:'Buyer',email:'buyer@test.local'});
  assert.equal(r.status,201,JSON.stringify(r.response));
  const orderId=r.response.order_id;
  const paymentBody=JSON.parse(calls.find(x=>x[0].endsWith('/payments'))[1].body);
  assert.equal(paymentBody.externalReference,orderId);
  assert.equal(paymentBody.split[0].fixedValue,181.24);
  checked.externalReference=orderId;
  const event={id:'evt_1',event:'PAYMENT_RECEIVED',payment:{id:'pay_1'}};
  r=await request('/api/webhooks/asaas/sandbox','POST',event,null,'wrong');
  assert.equal(r.status,401);
  r=await request('/api/webhooks/asaas/sandbox','POST',event,null,'sandbox-test-hook-token-long-123456');
  assert.equal(r.status,409);
  checked.status='RECEIVED';checked.value=191;
  r=await request('/api/webhooks/asaas/sandbox','POST',event,null,'sandbox-test-hook-token-long-123456');
  assert.equal(r.status,409);
  checked.value=197;
  r=await request('/api/webhooks/asaas/sandbox','POST',event,null,'sandbox-test-hook-token-long-123456');
  assert.equal(r.status,200,JSON.stringify(r.response));
  assert.equal(r.response.granted,1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM enrollments').get().n,1);
  r=await request('/api/webhooks/asaas/sandbox','POST',event,null,'sandbox-test-hook-token-long-123456');
  assert.equal(r.status,200);assert.equal(r.response.duplicate,true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM payment_events').get().n,1);
 }finally{db.close()}
});
