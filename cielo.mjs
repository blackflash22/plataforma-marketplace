// Integração Cielo E-commerce (API 3.0) — preparada em modo sandbox.
// Só faz chamadas reais quando as credenciais chegarem por variável de ambiente:
//   CIELO_MERCHANT_ID   MerchantId da loja (app.cieloecommerce.cielo.com.br)
//   CIELO_MERCHANT_KEY  MerchantKey da loja
//   CIELO_SANDBOX       'true' (padrão) = apisandbox; 'false' = produção (só com credenciais)
// Sem credenciais: todos os endpoints de cobrança respondem 503 e nada é cobrado.
import {randomBytes} from 'node:crypto';

const respond=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const read=async(req,max=16000)=>new Promise((resolve,reject)=>{let body='';req.on('data',c=>{body+=c;if(body.length>max){reject(Error('Payload muito grande'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(body||'{}'))}catch{reject(Error('JSON inválido'))}});req.on('error',reject)});
const uid=()=>randomBytes(16).toString('hex');

export function createCieloGateway(db,{env=process.env,fetcher=fetch}={}){
 const sandbox=env.CIELO_SANDBOX!=='false';
 const base=sandbox?'https://apisandbox.cieloecommerce.cielo.com.br':'https://api.cieloecommerce.cielo.com.br';
 const mid=env.CIELO_MERCHANT_ID||'',mkey=env.CIELO_MERCHANT_KEY||'';
 const ready=()=>mid.length>=10&&mkey.length>=10;
 async function cielo(path,payload){
  if(!ready())throw Error('Cielo não configurada: aguardando credenciais (MerchantId/MerchantKey)');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const r=await fetcher(base+path,{method:'POST',signal:controller.signal,headers:{'MerchantId':mid,'MerchantKey':mkey,'Content-Type':'application/json','User-Agent':'PlataformaMarketplace/1.0'},body:JSON.stringify(payload)});
   const data=await r.json().catch(()=>({}));
   if(!r.ok)throw Error('Cielo '+r.status+': '+JSON.stringify(data).slice(0,220));
   return data;
  }finally{clearTimeout(timer)}
 }
 async function handle(req,res,path,user){
  if(path==='/api/payments/cielo/status'&&req.method==='GET')return respond(res,200,{provider:'cielo',mode:sandbox?'sandbox':'producao',configured:ready(),acceptsRealPayments:ready()&&!sandbox,note:ready()?(sandbox?'Sandbox ativo: cobranças de teste':'Produção: cobranças reais habilitadas'):'Aguardando MerchantId/MerchantKey por variável de ambiente'});
  if(path==='/api/payments/cielo/checkout'&&req.method==='POST'){
   if(!user)return respond(res,401,{error:'Faça login antes de pagar'});
   if(!ready())return respond(res,503,{error:'Cielo ainda não configurada. As credenciais entram por variável de ambiente quando o cadastro estiver pronto.'});
   const b=await read(req),orderId=String(b.order_id||'').trim();
   const order=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
   if(!order)return respond(res,404,{error:'Pedido não encontrado'});
   if(order.status==='paid')return respond(res,409,{error:'Pedido já pago'});
   try{
    const isPix=b.method==='pix';
    const payload={MerchantOrderId:order.id,Customer:{Name:order.buyer_name||'Comprador',Email:order.buyer_email||''},Payment:Object.assign({Type:isPix?'Pix':'CreditCard',Amount:order.amount_cents,Installments:1},isPix?{}:{CreditCard:{CardNumber:String(b.card_number||''),Holder:String(b.holder||''),ExpirationDate:String(b.card_exp||''),SecurityCode:String(b.card_cvv||''),Brand:String(b.card_brand||'Visa')}})};
    const sale=await cielo('/1/sales/',payload);
    const pay=sale.Payment||{};
    db.prepare('INSERT INTO payment_attempts(order_id,provider_payment_id,status) VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET provider_payment_id=excluded.provider_payment_id,status=excluded.status').run(order.id,pay.PaymentId||uid(),String(pay.Status||'iniciado'));
    return respond(res,200,{ok:true,sandbox,payment_id:pay.PaymentId||null,status:pay.Status??null,pix_qrcode:pay.QrCodeBase64Image||null,pix_copy_paste:pay.QrCodeString||null,note:sandbox?'Cobrança de TESTE (sandbox Cielo)':'Cobrança enviada à Cielo'});
   }catch(e){return respond(res,502,{error:'Falha ao cobrar: '+e.message.slice(0,180)})}
  }
  return respond(res,404,{error:'Rota Cielo desconhecida'});
 }
 return {handle,ready};
}
