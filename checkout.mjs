// Precificação do checkout (oferta, cupom, order bump, parcelamento) e assinaturas de demonstração. Nenhuma cobrança real.
import {randomBytes} from 'node:crypto';
import {tabelaParcelas,opcaoParcela} from './parcelas.mjs';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t))return;if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
export function setupCheckout(db,{mailer=null}={}){
 addCol(db,'orders','offer_name','TEXT');addCol(db,'orders','billing','TEXT');addCol(db,'orders','coupon_code','TEXT');addCol(db,'orders','discount_cents','INTEGER NOT NULL DEFAULT 0');addCol(db,'orders','bump_cents','INTEGER NOT NULL DEFAULT 0');
 addCol(db,'orders','installments_n','INTEGER NOT NULL DEFAULT 1');addCol(db,'orders','installment_cents','INTEGER');addCol(db,'orders','payment_method','TEXT');
 addCol(db,'orders','buyer_address','TEXT');addCol(db,'orders','buyer_instagram','TEXT');
 addCol(db,'product_coupons','starts_at','TEXT');addCol(db,'product_coupons','ends_at','TEXT');addCol(db,'product_coupons','max_uses','INTEGER');addCol(db,'product_coupons','uses_count','INTEGER NOT NULL DEFAULT 0');
 db.exec('CREATE TABLE IF NOT EXISTS coupon_offers(coupon_id TEXT NOT NULL REFERENCES product_coupons(id),offer_id TEXT NOT NULL REFERENCES product_offers(id),PRIMARY KEY(coupon_id,offer_id))');
 db.exec('CREATE TABLE IF NOT EXISTS product_bumps(product_id TEXT NOT NULL REFERENCES products(id),bump_product_id TEXT NOT NULL REFERENCES products(id),PRIMARY KEY(product_id,bump_product_id))');
 addCol(db,'product_bumps','offer_id','TEXT');addCol(db,'product_bumps','custom_title','TEXT');addCol(db,'product_bumps','description','TEXT');addCol(db,'product_bumps','cta','TEXT');addCol(db,'product_bumps','show_image','INTEGER NOT NULL DEFAULT 0');addCol(db,'product_bumps','position','INTEGER NOT NULL DEFAULT 0');
 db.exec('CREATE TABLE IF NOT EXISTS email_logs(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),order_id TEXT REFERENCES orders(id),recipient TEXT NOT NULL,kind TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,language TEXT NOT NULL DEFAULT "pt-BR",created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec('CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),product_id TEXT NOT NULL REFERENCES products(id),buyer_email TEXT NOT NULL,billing TEXT NOT NULL,amount_cents INTEGER NOT NULL,status TEXT NOT NULL,next_charge_at TEXT,canceled_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 function precificar(p,b){
  let base=p.price_cents,offer=null;
  if(b.offer_id!==undefined&&b.offer_id!==null&&b.offer_id!==''){
   offer=db.prepare('SELECT * FROM product_offers WHERE id=? AND product_id=?').get(String(b.offer_id),p.id);
   if(!offer)return {error:'Oferta inválida para este produto'};base=offer.price_cents;
  }
  let discount=0,code=null;
  const raw=String(b.coupon||'').trim().toUpperCase().slice(0,40);
  if(raw){
   const c=db.prepare('SELECT * FROM product_coupons WHERE product_id=? AND code=?').get(p.id,raw);
   if(!c||!c.active)return {error:'Cupom inválido ou inativo'};
   const agora=new Date().toISOString();
   if(c.starts_at&&agora<c.starts_at)return {error:'Cupom fora da vigência'};
   if(c.ends_at&&agora>c.ends_at)return {error:'Este cupom expirou'};
   if(c.max_uses!==null&&c.max_uses!==undefined&&c.uses_count>=c.max_uses)return {error:'Cupom esgotado'};
   const esc=db.prepare('SELECT offer_id FROM coupon_offers WHERE coupon_id=?').all(c.id);
   if(esc.length&&(!offer||!esc.some(r=>r.offer_id===offer.id)))return {error:'Cupom não vale para esta oferta'};
   discount=Math.round(base*c.percent_off/100);code=c.code;
  }
  let bump=0;const ids=Array.isArray(b.bump_ids)?b.bump_ids.slice(0,5).map(String):[];
  for(const id of new Set(ids)){const r=db.prepare('SELECT pb.offer_id,bp.price_cents FROM product_bumps pb JOIN products bp ON bp.id=pb.bump_product_id WHERE pb.product_id=? AND pb.bump_product_id=?').get(p.id,id);if(!r)return {error:'Order bump inválido'};if(r.offer_id){const o=db.prepare('SELECT price_cents FROM product_offers WHERE id=?').get(r.offer_id);bump+=o?o.price_cents:r.price_cents}else bump+=r.price_cents}
  const amount=base-discount+bump;if(amount<100)return {error:'Valor final inválido'};
  return {amount,offer,billing:offer?offer.billing:'unico',code,discount,bump};
 }
 function registrarAssinatura(orderId,p,mail,calc){
  if(calc.billing!=='mensal'&&calc.billing!=='anual')return null;
  const dias=calc.billing==='mensal'?30:365,id=uid();
  db.prepare('INSERT INTO subscriptions(id,order_id,product_id,buyer_email,billing,amount_cents,status,next_charge_at) VALUES(?,?,?,?,?,?,?,?)').run(id,orderId,p.id,mail,calc.billing,calc.amount-calc.bump,'demo_ativa',new Date(Date.now()+dias*864e5).toISOString());return id;
 }
 const ASSUNTOS={'pt-BR':{confirmacao:'Compra confirmada: ',venda:'Nova venda: ',afiliado:'Comissão a caminho: '},'en-US':{confirmacao:'Purchase confirmed: ',venda:'New sale: ',afiliado:'Commission on the way: '},'es-ES':{confirmacao:'Compra confirmada: ',venda:'Nueva venta: ',afiliado:'Comisión en camino: '}};
 function registrarEmails({orderId,p,calc,buyerName,buyerEmail,producerEmail,affiliateEmail,simular=false}){
  const lang=ASSUNTOS[p.email_language]?p.email_language:'pt-BR',a=ASSUNTOS[lang],valor=(calc.amount/100).toFixed(2).replace('.',',');
  // Fluxos de demonstração (pedido demo, upsell simulado) NUNCA disparam e-mail real:
  // o endereço do comprador é fornecido pelo cliente HTTP e poderia virar vetor de spam.
  const real=!simular&&mailer&&mailer.configured;
  const corpo=txt=>real?txt:txt+'\n\n[SIMULAÇÃO] Nenhum e-mail real foi enviado e nenhum pagamento foi processado.';
  const ins=db.prepare('INSERT INTO email_logs(id,product_id,order_id,recipient,kind,subject,body,language) VALUES(?,?,?,?,?,?,?,?)');
  const fila=[[buyerEmail,'confirmacao_compra',a.confirmacao+p.title,corpo('Olá, '+buyerName+'! Seu pedido de "'+p.title+'" foi registrado no valor de R$ '+valor+'.')]];
  if(producerEmail)fila.push([producerEmail,'aviso_venda',a.venda+p.title,corpo('Venda de "'+p.title+'" para '+buyerEmail+' no valor de R$ '+valor+(calc.code?' com cupom '+calc.code:'')+'.')]);
  if(affiliateEmail)fila.push([affiliateEmail,'aviso_afiliado',a.afiliado+p.title,corpo('Uma venda de "'+p.title+'" saiu pelo seu link de afiliado.')]);
  for(const[to,kind,subject,body]of fila){
   ins.run(uid(),p.id,orderId,to,kind,subject,body,lang);
   if(real)mailer.send({to,subject,text:body}).then(r=>{if(!r.ok)console.info('[e-mail] '+kind+' para '+to+' falhou: '+r.error)});
  }
 }
 // Consome um uso do cupom de forma atômica (limite de usos com reserva concorrente).
 function consumirCupom(p,code){
  if(!code)return true;
  return db.prepare('UPDATE product_coupons SET uses_count=uses_count+1 WHERE product_id=? AND code=? AND active=1 AND (max_uses IS NULL OR uses_count<max_uses)').run(p.id,code).changes>0;
 }
 // Formas de pagamento habilitadas no produto (padrão: cartão e Pix).
 function metodosPagamento(p){
  try{const a=JSON.parse(p.pay_methods||'');if(Array.isArray(a)){const v=a.filter(x=>['cartao','pix','boleto'].includes(x));if(v.length)return v}}catch{}
  return ['cartao','pix'];
 }
 // Valida os dados do comprador conforme as configurações de pagamento do produto.
 function validarComprador(p,b){
  const m=String(b.payment_method||'cartao');
  if(!metodosPagamento(p).includes(m))return 'Forma de pagamento indisponível para este produto';
  if(p.repeat_email&&String(b.buyer_email2||'').trim().toLowerCase()!==String(b.buyer_email||'').trim().toLowerCase())return 'Os e-mails informados não conferem';
  if(p.collect_address)for(const k of ['address_cep','address_street','address_number','address_city','address_state'])if(!String(b[k]||'').trim())return 'Endereço incompleto: preencha todos os campos';
  if(p.collect_instagram&&!String(b.instagram||'').trim())return 'Informe seu Instagram';
  return null;
 }
 // Cotação de parcelas para um valor (centavos). Planos mensais são recorrentes: não parcelam.
 function cotarParcelas(amountCents,billing){
  if(billing==='mensal')return {billing,opcoes:[]};
  return {billing,opcoes:tabelaParcelas(amountCents)};
 }
 // Valida e aplica o parcelamento escolhido no pedido (recalcula no servidor, nunca confia no cliente).
 function aplicarParcelamento(calc,n){
  const num=parseInt(n)||1;
  if(num<=1||calc.billing==='mensal')return {total:calc.amount,n:1,cada:calc.amount};
  const op=opcaoParcela(calc.amount,num);
  if(!op)return {error:'Número de parcelas indisponível para este valor'};
  return {total:op.total,n:op.n,cada:op.cada};
 }
 return {precificar,cotarParcelas,aplicarParcelamento,metodosPagamento,validarComprador,consumirCupom,registrarAssinatura,registrarEmails};
}
