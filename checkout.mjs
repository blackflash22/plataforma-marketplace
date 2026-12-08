// Precificação do checkout (oferta, cupom, order bump) e assinaturas de demonstração. Nenhuma cobrança real.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
export function setupCheckout(db){
 addCol(db,'orders','offer_name','TEXT');addCol(db,'orders','billing','TEXT');addCol(db,'orders','coupon_code','TEXT');addCol(db,'orders','discount_cents','INTEGER NOT NULL DEFAULT 0');addCol(db,'orders','bump_cents','INTEGER NOT NULL DEFAULT 0');
 db.exec('CREATE TABLE IF NOT EXISTS product_bumps(product_id TEXT NOT NULL REFERENCES products(id),bump_product_id TEXT NOT NULL REFERENCES products(id),PRIMARY KEY(product_id,bump_product_id))');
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
   discount=Math.round(base*c.percent_off/100);code=c.code;
  }
  let bump=0;const ids=Array.isArray(b.bump_ids)?b.bump_ids.slice(0,5).map(String):[];
  for(const id of new Set(ids)){const r=db.prepare('SELECT bp.price_cents FROM product_bumps pb JOIN products bp ON bp.id=pb.bump_product_id WHERE pb.product_id=? AND pb.bump_product_id=?').get(p.id,id);if(!r)return {error:'Order bump inválido'};bump+=r.price_cents}
  const amount=base-discount+bump;if(amount<100)return {error:'Valor final inválido'};
  return {amount,offer,billing:offer?offer.billing:'unico',code,discount,bump};
 }
 function registrarAssinatura(orderId,p,mail,calc){
  if(calc.billing!=='mensal'&&calc.billing!=='anual')return null;
  const dias=calc.billing==='mensal'?30:365,id=uid();
  db.prepare('INSERT INTO subscriptions(id,order_id,product_id,buyer_email,billing,amount_cents,status,next_charge_at) VALUES(?,?,?,?,?,?,?,?)').run(id,orderId,p.id,mail,calc.billing,calc.amount-calc.bump,'demo_ativa',new Date(Date.now()+dias*864e5).toISOString());return id;
 }
 return {precificar,registrarAssinatura};
}
