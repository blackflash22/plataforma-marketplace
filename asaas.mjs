import {randomBytes,timingSafeEqual} from 'node:crypto';

const respond=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const read=async(req,max=16000)=>new Promise((resolve,reject)=>{let body='';req.on('data',c=>{body+=c;if(body.length>max){reject(Error('Payload muito grande'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(body||'{}'))}catch{reject(Error('JSON inválido'))}});req.on('error',reject)});
const uid=()=>randomBytes(16).toString('hex');
const equal=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&x.length>0&&timingSafeEqual(x,y)};
const cents=n=>Math.round(Number(n)*100);
const amount=n=>Number((n/100).toFixed(2));
const validateWallet=x=>/^[-a-zA-Z0-9_]{8,100}$/.test(String(x||''));
function config(env){
 return {key:env.ASAAS_SANDBOX_API_KEY||'',hook:env.ASAAS_SANDBOX_WEBHOOK_TOKEN||'',base:'https://api-sandbox.asaas.com/v3',enabled:env.ASAAS_MODE==='sandbox'};
}

export function createAsaasGateway(db,entitlements,{env=process.env,fetcher=fetch}={}){
 const cfg=config(env);
 db.exec("CREATE TABLE IF NOT EXISTS receiver_wallets(user_id TEXT PRIMARY KEY REFERENCES users(id),wallet_id TEXT NOT NULL)");
 db.exec("CREATE TABLE IF NOT EXISTS payment_attempts(order_id TEXT PRIMARY KEY REFERENCES orders(id),provider_payment_id TEXT UNIQUE,status TEXT NOT NULL DEFAULT 'initiating',created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 function ready(){return cfg.enabled&&cfg.key.length>=10&&cfg.hook.length>=24}
 async function asaas(path,method='GET',payload){
  if(!ready())throw Error('Asaas Sandbox não configurado');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetcher(cfg.base+path,{method,signal:controller.signal,headers:{'access_token':cfg.key,'Content-Type':'application/json','accept':'application/json','User-Agent':'PlataformaMVP/0.1'},body:payload?JSON.stringify(payload):undefined});
   const data=await response.json();
   if(!response.ok)throw Error('Asaas '+response.status+': '+JSON.stringify(data?.errors||data?.message||'falha').slice(0,220));
   return data;
  }finally{clearTimeout(timer)}
 }
 async function handle(req,res,path,user){
  if(path==='/api/payments/sandbox/status'&&req.method==='GET')return respond(res,200,{provider:'asaas',mode:'sandbox',configured:ready(),acceptsRealPayments:false,splitRequiresWallets:true});
  if(path==='/api/payments/sandbox/wallet'&&req.method==='POST'){
   if(!user)return respond(res,401,{error:'Login obrigatório'});
   const b=await read(req),wallet=String(b.wallet_id||'').trim();
   if(!validateWallet(wallet))return respond(res,400,{error:'walletId inválido'});
   db.prepare('INSERT INTO receiver_wallets(user_id,wallet_id) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET wallet_id=excluded.wallet_id').run(user.id,wallet);
   return respond(res,200,{ok:true,sandboxOnly:true});
  }
  if(path==='/api/payments/sandbox/checkout'&&req.method==='POST'){
   if(!user)return respond(res,401,{error:'Faça login como comprador antes de pagar'});
   if(!ready())return respond(res,503,{error:'Asaas Sandbox indisponível: configure as credenciais de teste no servidor'});
   const b=await read(req),p=db.prepare('SELECT * FROM products WHERE id=?').get(String(b.product_id||'')),ref=String(b.ref||'');
   if(!p)return respond(res,404,{error:'Produto inválido'});
   if(p.owner_id===user.id)return respond(res,400,{error:'Não é permitido comprar o próprio produto nesta simulação'});
   const wallet=db.prepare('SELECT wallet_id FROM receiver_wallets WHERE user_id=?').get(p.owner_id)?.wallet_id;
   if(!wallet)return respond(res,409,{error:'Produtor ainda não configurou walletId Sandbox para split'});
   const affiliate=ref?db.prepare('SELECT affiliate_id FROM affiliate_links WHERE product_id=? AND code=?').get(p.id,ref):null;
   let affiliateId=affiliate?.affiliate_id;
   if(affiliateId===p.owner_id)affiliateId=null;
   const affiliateWallet=affiliateId?db.prepare('SELECT wallet_id FROM receiver_wallets WHERE user_id=?').get(affiliateId)?.wallet_id:null;
   if(affiliateId&&!affiliateWallet)return respond(res,409,{error:'Afiliado ainda não configurou walletId Sandbox'});
   if(affiliateId&&affiliateWallet===wallet)return respond(res,409,{error:'Carteiras de produtor e afiliado não podem coincidir'});
   const fee=Math.round(p.price_cents*.08),af=affiliateId?Math.round(p.price_cents*p.affiliate_pct/100):0,net=p.price_cents-fee-af;
   if(net<=0)return respond(res,409,{error:'Distribuição excede o valor da venda'});
   const cpf=String(b.cpf_cnpj||'').replace(/\D/g,'');
   if(![11,14].includes(cpf.length))return respond(res,400,{error:'Informe CPF ou CNPJ válido para cadastro no sandbox'});
   const orderId=uid();
   db.prepare("INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status) VALUES(?,?,?,?,?,?,?,?,?,'pending_provider')").run(orderId,p.id,affiliateId||null,user.name,user.email,p.price_cents,fee,af,net);
   db.prepare('INSERT INTO payment_attempts(order_id,status) VALUES(?,?)').run(orderId,'initiating');
   try{
    const customer=await asaas('/customers','POST',{name:user.name,email:user.email,cpfCnpj:cpf,externalReference:'buyer-'+user.id});
    if(!customer.id)throw Error('Asaas não retornou customer.id');
    const split=[{walletId:wallet,fixedValue:amount(net)}];
    if(affiliateId)split.push({walletId:affiliateWallet,fixedValue:amount(af)});
    // Se tarifa PSP + splits excederem netValue, a plataforma precisa ajustar preço/taxas.
    const due=new Date(Date.now()+86400000).toISOString().slice(0,10);
    const payment=await asaas('/payments','POST',{customer:customer.id,billingType:'UNDEFINED',value:amount(p.price_cents),dueDate:due,externalReference:orderId,description:p.title.slice(0,90),split});
    if(!payment.id||typeof payment.invoiceUrl!=='string'||!payment.invoiceUrl.startsWith('https://'))throw Error('Asaas não retornou cobrança e URL verificáveis');
    db.prepare("UPDATE payment_attempts SET provider_payment_id=?,status='pending' WHERE order_id=?").run(payment.id,orderId);
    return respond(res,201,{order_id:orderId,status:'pending_provider',mode:'sandbox',invoice_url:payment.invoiceUrl,notice:'Cobrança de TESTE. Não use pagamento real.'});
   }catch(e){
    db.prepare("UPDATE payment_attempts SET status='creation_failed' WHERE order_id=?").run(orderId);
    // Em caso de timeout de criação, conciliar pelo externalReference antes de criar nova cobrança.
    return respond(res,502,{order_id:orderId,error:'Falha ou resultado incerto da cobrança Sandbox. Não repita até conciliar no Asaas.',details:String(e.message).slice(0,180)});
   }
  }
  if(path==='/api/webhooks/asaas/sandbox'&&req.method==='POST'){
   if(!ready())return respond(res,503,{error:'Webhook Sandbox desativado'});
   const token=req.headers['asaas-access-token'];
   if(!equal(token,cfg.hook))return respond(res,401,{error:'Autenticação inválida'});
   const payload=await read(req,65000),event=String(payload.event||''),paymentId=String(payload.payment?.id||''),eventId=String(payload.id||'');
   if(!eventId||!paymentId)return respond(res,400,{error:'Evento incompleto'});
   if(!['PAYMENT_CONFIRMED','PAYMENT_RECEIVED'].includes(event))return respond(res,200,{ignored:true});
   const attempt=db.prepare('SELECT * FROM payment_attempts WHERE provider_payment_id=?').get(paymentId);
   if(!attempt)return respond(res,200,{ignored:true,reason:'Cobrança desconhecida'});
   const p=await asaas('/payments/'+encodeURIComponent(paymentId));
   if(p.id!==paymentId||p.externalReference!==attempt.order_id||!['CONFIRMED','RECEIVED'].includes(p.status))return respond(res,409,{error:'Cobrança não confirmada por consulta independente'});
   const order=db.prepare('SELECT amount_cents FROM orders WHERE id=?').get(attempt.order_id);
   if(!order||cents(p.value)!==order.amount_cents)return respond(res,409,{error:'Valor divergente'});
   const result=entitlements.applyVerifiedPayment({provider:'asaas-sandbox',eventId,orderId:attempt.order_id,amountCents:order.amount_cents,currency:'BRL',paymentReference:paymentId});
   db.prepare("UPDATE payment_attempts SET status='confirmed' WHERE order_id=?").run(attempt.order_id);
   return respond(res,200,{ok:true,duplicate:!!result.duplicate,granted:result.granted});
  }
  return respond(res,404,{error:'Rota não encontrada'});
 }
 return {handle,ready};
}
