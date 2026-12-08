// Telas do produtor: cupons, ofertas, order bumps, assinaturas e relatórios.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
export function setupPainel(db,{json,body}){
 const dono=(pid,u)=>db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(String(pid||''),u.id);
 return async function painel(req,res,path,me){
  if(!me)return json(res,401,{error:'Login necessário'});
  const m=req.method,url=new URL(req.url,'http://x'),parts=path.split('/').filter(Boolean),rec=parts[2],id=parts[3];
  if(rec==='cupons'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{cupons:db.prepare('SELECT id,code,percent_off,active FROM product_coupons WHERE product_id=? ORDER BY code').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const code=String(b.code||'').trim().toUpperCase(),pct=Number(b.percent_off);if(!/^[A-Z0-9_-]{3,40}$/.test(code)||!Number.isInteger(pct)||pct<1||pct>90)return json(res,400,{error:'Código (3 a 40 letras/números) e desconto de 1 a 90%'});if(db.prepare('SELECT COUNT(*) n FROM product_coupons WHERE product_id=?').get(p.id).n>=50)return json(res,400,{error:'Limite de 50 cupons'});try{db.prepare('INSERT INTO product_coupons(id,product_id,code,percent_off,active) VALUES(?,?,?,?,1)').run(uid(),p.id,code,pct)}catch{return json(res,409,{error:'Código já existe neste produto'})}return json(res,201,{ok:true})}
   const c=id&&db.prepare('SELECT c.* FROM product_coupons c JOIN products p ON p.id=c.product_id WHERE c.id=? AND p.owner_id=?').get(id,me.id);if(!c)return json(res,404,{error:'Cupom não encontrado'});
   if(m==='POST'&&parts[4]==='ativo'){const b=await body(req);db.prepare('UPDATE product_coupons SET active=? WHERE id=?').run(b.active?1:0,c.id);return json(res,200,{ok:true})}
   if(m==='DELETE'){db.prepare('DELETE FROM product_coupons WHERE id=?').run(c.id);return json(res,200,{ok:true})}
  }
  if(rec==='ofertas'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{ofertas:db.prepare('SELECT id,name,price_cents,billing FROM product_offers WHERE product_id=? ORDER BY position').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const name=String(b.name||'').trim().slice(0,60),price=Math.round(Number(b.price)*100);if(name.length<2||!Number.isSafeInteger(price)||price<100||price>1e8||!['unico','mensal','anual'].includes(b.billing))return json(res,400,{error:'Nome, preço (mínimo R$ 1) e cobrança (unico, mensal ou anual)'});const n=db.prepare('SELECT COUNT(*) n FROM product_offers WHERE product_id=?').get(p.id).n;if(n>=20)return json(res,400,{error:'Limite de 20 ofertas'});db.prepare('INSERT INTO product_offers(id,product_id,name,price_cents,billing,position) VALUES(?,?,?,?,?,?)').run(uid(),p.id,name,price,b.billing,n);return json(res,201,{ok:true})}
   const o=id&&db.prepare('SELECT o.* FROM product_offers o JOIN products p ON p.id=o.product_id WHERE o.id=? AND p.owner_id=?').get(id,me.id);if(!o)return json(res,404,{error:'Oferta não encontrada'});
   if(m==='DELETE'){db.prepare('DELETE FROM product_offers WHERE id=?').run(o.id);return json(res,200,{ok:true})}
  }
  if(rec==='bumps'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{bumps:db.prepare('SELECT bp.id,bp.title,bp.price_cents FROM product_bumps pb JOIN products bp ON bp.id=pb.bump_product_id WHERE pb.product_id=?').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me),bp=dono(b.bump_product_id,me);if(!p||!bp||p.id===bp.id)return json(res,400,{error:'Escolha dois produtos seus e diferentes'});if(db.prepare('SELECT COUNT(*) n FROM product_bumps WHERE product_id=?').get(p.id).n>=5)return json(res,400,{error:'Limite de 5 order bumps'});db.prepare('INSERT OR IGNORE INTO product_bumps(product_id,bump_product_id) VALUES(?,?)').run(p.id,bp.id);return json(res,201,{ok:true})}
   if(m==='DELETE'&&id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});db.prepare('DELETE FROM product_bumps WHERE product_id=? AND bump_product_id=?').run(p.id,id);return json(res,200,{ok:true})}
  }
  if(rec==='assinaturas'){
   if(m==='GET')return json(res,200,{assinaturas:db.prepare('SELECT s.id,p.title,s.buyer_email,s.billing,s.amount_cents,s.status,s.next_charge_at,s.created_at FROM subscriptions s JOIN products p ON p.id=s.product_id WHERE p.owner_id=? ORDER BY s.created_at DESC LIMIT 200').all(me.id)});
   const s=id&&db.prepare('SELECT s.* FROM subscriptions s JOIN products p ON p.id=s.product_id WHERE s.id=? AND p.owner_id=?').get(id,me.id);if(!s)return json(res,404,{error:'Assinatura não encontrada'});
   if(m==='POST'&&parts[4]==='cancelar'){db.prepare("UPDATE subscriptions SET status='cancelada',canceled_at=CURRENT_TIMESTAMP,next_charge_at=NULL WHERE id=? AND status!='cancelada'").run(s.id);return json(res,200,{ok:true})}
  }
  if(rec==='relatorios'&&m==='GET'){
   return json(res,200,{
    receita_por_produto:db.prepare("SELECT p.title,COUNT(o.id) pedidos,COALESCE(SUM(o.amount_cents),0) bruto_cents,COALESCE(SUM(o.producer_net_cents),0) liquido_cents,COALESCE(SUM(o.discount_cents),0) descontos_cents FROM products p LEFT JOIN orders o ON o.product_id=p.id WHERE p.owner_id=? GROUP BY p.id ORDER BY bruto_cents DESC").all(me.id),
    assinaturas:db.prepare("SELECT s.status,COUNT(*) total,COALESCE(SUM(CASE WHEN s.billing='mensal' THEN s.amount_cents WHEN s.billing='anual' THEN s.amount_cents/12 ELSE 0 END),0) recorrente_mensal_cents FROM subscriptions s JOIN products p ON p.id=s.product_id WHERE p.owner_id=? GROUP BY s.status").all(me.id),
    receita_por_afiliado:db.prepare("SELECT u.name afiliado,COUNT(o.id) pedidos,COALESCE(SUM(o.affiliate_fee_cents),0) comissao_cents FROM orders o JOIN products p ON p.id=o.product_id JOIN users u ON u.id=o.affiliate_id WHERE p.owner_id=? GROUP BY u.id ORDER BY comissao_cents DESC").all(me.id),
    cupons_usados:db.prepare("SELECT o.coupon_code codigo,COUNT(*) usos,COALESCE(SUM(o.discount_cents),0) desconto_cents FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.coupon_code IS NOT NULL GROUP BY o.coupon_code").all(me.id),
    aviso:'Pedidos de demonstração: nenhum pagamento real processado.'});
  }
  return json(res,404,{error:'Rota do painel não encontrada'});
 };
}
