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
 db.exec("CREATE TABLE IF NOT EXISTS funnel_steps(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),kind TEXT NOT NULL CHECK(kind IN('upsell','downsell')),target_product_id TEXT NOT NULL REFERENCES products(id),offer_id TEXT,discount_pct INTEGER NOT NULL DEFAULT 0,accept_text TEXT,decline_text TEXT,position INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(product_id,position))");
 db.exec('CREATE TABLE IF NOT EXISTS funnel_events(order_id TEXT NOT NULL,step_id TEXT NOT NULL REFERENCES funnel_steps(id),action TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(order_id,step_id))');
 addCol(db,'orders','parent_order_id','TEXT');
 addCol(db,'orders','thankyou_key','TEXT');
 addCol(db,'orders','funnel_step_id','TEXT');
 // Próximo passo do funil para o pedido-raiz: pula passos já respondidos, produtos já
 // comprados no funil (anti-ciclo) e alvos ocultos. Recusa nunca toca o pedido principal.
 const proximoPasso=o=>{
  const respondidos=new Set(db.prepare('SELECT step_id FROM funnel_events WHERE order_id=?').all(o.id).map(r=>r.step_id));
  const comprados=new Set([o.product_id,...db.prepare('SELECT product_id FROM orders WHERE parent_order_id=?').all(o.id).map(r=>r.product_id)]);
  const steps=db.prepare('SELECT * FROM funnel_steps WHERE product_id=? ORDER BY position').all(o.product_id);
  for(const s of steps){
   if(respondidos.has(s.id))continue;
   const t=db.prepare('SELECT id,title,price_cents,image_url FROM products WHERE id=? AND hidden=0').get(s.target_product_id);
   if(!t||comprados.has(t.id))continue;
   const oferta=s.offer_id&&temOfertas?db.prepare('SELECT name,price_cents FROM product_offers WHERE id=? AND product_id=?').get(s.offer_id,t.id):null;
   const base=oferta?oferta.price_cents:t.price_cents;
   const final=base-Math.round(base*s.discount_pct/100);
   if(final<100)continue;
   return {step_id:s.id,kind:s.kind,title:t.title,image_url:t.image_url,offer_name:oferta?oferta.name:null,price_cents:base,final_cents:final,discount_pct:s.discount_pct,accept_text:s.accept_text||(s.kind==='downsell'?'Sim, quero aproveitar o desconto!':'Sim, eu aceito essa oferta especial!'),decline_text:s.decline_text||'Não, obrigado'};
  }
  return null;
 };
 const temFunil=pid=>!!db.prepare('SELECT 1 FROM funnel_steps WHERE product_id=?').get(pid);
 const temOfertas=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='product_offers'").get();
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
   const funil=temFunil(o.product_id)?proximoPasso(o):null;
   if(!funil&&o.upsell_product_id){
    const up=db.prepare('SELECT id,title,price_cents,image_url FROM products WHERE id=? AND hidden=0').get(o.upsell_product_id);
    const taken=db.prepare('SELECT 1 FROM orders WHERE parent_order_id=?').get(o.id);
    if(up&&!taken){const desc=Math.round(up.price_cents*o.upsell_discount_pct/100);upsell={title:up.title,image_url:up.image_url,price_cents:up.price_cents,final_cents:up.price_cents-desc,discount_pct:o.upsell_discount_pct,accept_text:o.upsell_accept_text||'Sim, eu aceito essa oferta especial!',decline_text:o.upsell_decline_text||'Não, eu gostaria de recusar essa oferta'}}
   }
   const pixels=db.prepare('SELECT provider,pixel_id,fire_on_pix,fire_on_boleto FROM product_pixels WHERE product_id=?').all(o.product_id);
   return json(res,200,{pixels,pedido:{id:o.id,produto:o.title,valor_cents:o.amount_cents,comprador:String(o.buyer_name||'').trim().split(' ')[0],mensagem:o.thank_you,suporte:o.support_email,produtor:o.producer_display_name},upsell:funil?null:upsell,funil,simulacao:true});
  }
  if(id&&parts[3]==='funil'&&m==='POST'){
   const b=await body(req),o=lookup(id,b.key);
   if(!o)return json(res,404,{error:'Pedido não encontrado'});
   const step=db.prepare('SELECT * FROM funnel_steps WHERE id=? AND product_id=?').get(String(b.step_id||''),o.product_id);
   if(!step)return json(res,404,{error:'Passo do funil não encontrado'});
   if(db.prepare('SELECT 1 FROM funnel_events WHERE order_id=? AND step_id=?').get(o.id,step.id))return json(res,409,{error:'Este passo já foi respondido'});
   const action=b.action==='accept'?'accept':'decline';
   let child=null;
   if(action==='accept'){
    const atual=proximoPasso(o);
    if(!atual||atual.step_id!==step.id)return json(res,409,{error:'Este passo não está mais disponível'});
    const pf=Math.round(atual.final_cents*.08),nid=uid();
    db.prepare("INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status,parent_order_id,thankyou_key,offer_name,funnel_step_id) VALUES(?,?,?,?,?,?,?,?,?,'demo_approved',?,?,?,?)").run(nid,step.target_product_id,null,o.buyer_name,o.buyer_email,atual.final_cents,pf,0,atual.final_cents-pf,o.id,uid(),(step.kind==='downsell'?'Downsell':'Upsell')+' 1 clique'+(atual.offer_name?': '+atual.offer_name:''),step.id);
    child={id:nid,amount_cents:atual.final_cents};
    const pm=db.prepare('SELECT email FROM users WHERE id=?').get(o.owner_id),up=db.prepare('SELECT * FROM products WHERE id=?').get(step.target_product_id);
    try{if(dispatch)dispatch(o.owner_id,step.target_product_id,'venda_upsell',{order_id:nid,parent_order_id:o.id,amount_cents:atual.final_cents,buyer_email:o.buyer_email})}catch{}
    try{registrarEmails({orderId:nid,p:up,calc:{amount:atual.final_cents,code:null},buyerName:o.buyer_name,buyerEmail:o.buyer_email,producerEmail:pm&&pm.email,simular:true})}catch{}
   }
   db.prepare('INSERT INTO funnel_events(order_id,step_id,action) VALUES(?,?,?)').run(o.id,step.id,action);
   return json(res,action==='accept'?201:200,{ok:true,action,child,next:proximoPasso(o),notice:action==='accept'?'SIMULAÇÃO: nenhum pagamento foi processado.':undefined});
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
