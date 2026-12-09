// Página de obrigado e upsell de 1 clique (demonstração, sem pagamento real).
// Espelha a Kiwify: após a compra o comprador cai numa página de obrigado que pode
// oferecer outro produto do produtor com desconto, aceito com um clique.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
export function setupPosVenda(db,{json,body,registrarEmails,dispatch}){
 addCol(db,'products','support_email','TEXT');
 addCol(db,'products','sales_page','TEXT');
 addCol(db,'products','producer_display_name','TEXT');
 addCol(db,'products','upsell_product_id','TEXT');
 addCol(db,'products','upsell_discount_pct','INTEGER NOT NULL DEFAULT 0');
 addCol(db,'products','upsell_accept_text','TEXT');
 addCol(db,'products','upsell_decline_text','TEXT');
 db.exec('CREATE TABLE IF NOT EXISTS product_pixels(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),provider TEXT NOT NULL,pixel_id TEXT NOT NULL,domain TEXT,fire_on_pix INTEGER NOT NULL DEFAULT 0,fire_on_boleto INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(product_id,provider))');
 addCol(db,'orders','parent_order_id','TEXT');
 addCol(db,'orders','thankyou_key','TEXT');
 const lookup=(id,key)=>{
  const o=db.prepare('SELECT o.*,p.title,p.thank_you,p.support_email,p.producer_display_name,p.upsell_product_id,p.upsell_discount_pct,p.upsell_accept_text,p.upsell_decline_text,p.owner_id FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id=?').get(String(id||''));
  if(!o||!o.thankyou_key||o.thankyou_key!==String(key||''))return null;
  return o;
 };
 return async function posvenda(req,res,path,url){
  const m=req.method,parts=path.split('/').filter(Boolean),id=parts[2];
  if(id&&m==='GET'){
   const o=lookup(id,url.searchParams.get('key'));
   if(!o)return json(res,404,{error:'Página de obrigado não encontrada'});
   let upsell=null;
   if(o.upsell_product_id){
    const up=db.prepare('SELECT id,title,price_cents,image_url FROM products WHERE id=? AND hidden=0').get(o.upsell_product_id);
    const taken=db.prepare('SELECT 1 FROM orders WHERE parent_order_id=?').get(o.id);
    if(up&&!taken){const desc=Math.round(up.price_cents*o.upsell_discount_pct/100);upsell={title:up.title,image_url:up.image_url,price_cents:up.price_cents,final_cents:up.price_cents-desc,discount_pct:o.upsell_discount_pct,accept_text:o.upsell_accept_text||'Sim, eu aceito essa oferta especial!',decline_text:o.upsell_decline_text||'Não, eu gostaria de recusar essa oferta'}}
   }
   const pixels=db.prepare('SELECT provider,pixel_id,fire_on_pix,fire_on_boleto FROM product_pixels WHERE product_id=?').all(o.product_id);
   return json(res,200,{pixels,pedido:{id:o.id,produto:o.title,valor_cents:o.amount_cents,comprador:String(o.buyer_name||'').trim().split(' ')[0],mensagem:o.thank_you,suporte:o.support_email,produtor:o.producer_display_name},upsell,simulacao:true});
  }
  if(id&&parts[3]==='upsell'&&m==='POST'){
   const b=await body(req),o=lookup(id,b.key);
   if(!o)return json(res,404,{error:'Pedido não encontrado'});
   if(!o.upsell_product_id)return json(res,400,{error:'Este produto não tem upsell configurado'});
   const up=db.prepare('SELECT * FROM products WHERE id=? AND hidden=0').get(o.upsell_product_id);
   if(!up)return json(res,400,{error:'Oferta de upsell indisponível'});
   if(db.prepare('SELECT 1 FROM orders WHERE parent_order_id=?').get(o.id))return json(res,409,{error:'Upsell já registrado para este pedido'});
   const desc=Math.round(up.price_cents*o.upsell_discount_pct/100),amount=up.price_cents-desc;
   if(amount<100)return json(res,400,{error:'Valor do upsell inválido'});
   const pf=Math.round(amount*.08),nid=uid();
   db.prepare("INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status,parent_order_id,thankyou_key,offer_name) VALUES(?,?,?,?,?,?,?,?,?,'demo_approved',?,?,'Upsell 1 clique')").run(nid,up.id,null,o.buyer_name,o.buyer_email,amount,pf,0,amount-pf,o.id,uid());
   const pm=db.prepare('SELECT email FROM users WHERE id=?').get(o.owner_id);
   try{if(dispatch)dispatch(o.owner_id,up.id,'venda_upsell',{order_id:nid,parent_order_id:o.id,amount_cents:amount,buyer_email:o.buyer_email})}catch{}
   try{registrarEmails({orderId:nid,p:up,calc:{amount,code:null},buyerName:o.buyer_name,buyerEmail:o.buyer_email,producerEmail:pm&&pm.email,simular:true})}catch{}
   return json(res,201,{id:nid,amount_cents:amount,notice:'SIMULAÇÃO: nenhum pagamento foi processado.'});
  }
  return json(res,404,{error:'Rota não encontrada'});
 };
}
