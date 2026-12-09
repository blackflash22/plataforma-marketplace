// Afiliados com aprovação, comissão por oferta e co-produção.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
export function migrateAfiliados(db){
 addCol(db,'affiliate_links','status',"TEXT NOT NULL DEFAULT 'aprovado'"); // links antigos continuam valendo
 addCol(db,'products','affiliate_mode',"TEXT NOT NULL DEFAULT 'aberto'"); // aberto | aprovacao | fechado
 addCol(db,'product_offers','commission_pct','INTEGER'); // nulo = usa a comissão do produto
 db.exec('CREATE TABLE IF NOT EXISTS product_coproducers(product_id TEXT NOT NULL REFERENCES products(id),user_id TEXT NOT NULL REFERENCES users(id),pct INTEGER NOT NULL,UNIQUE(product_id,user_id))');
 db.exec('CREATE TABLE IF NOT EXISTS order_copro_splits(order_id TEXT NOT NULL REFERENCES orders(id),user_id TEXT NOT NULL REFERENCES users(id),amount_cents INTEGER NOT NULL)');
}
// Divide o líquido do pedido entre produtor e co-produtores. Devolve o líquido do dono.
export function splitCopro(db,orderId,productId,netCents){
 const rows=db.prepare('SELECT user_id,pct FROM product_coproducers WHERE product_id=?').all(productId);let owner=netCents;
 for(const r of rows){const v=Math.round(netCents*r.pct/100);db.prepare('INSERT INTO order_copro_splits(order_id,user_id,amount_cents) VALUES(?,?,?)').run(orderId,r.user_id,v);owner-=v}
 return owner;
}
// Comissão do afiliado: por oferta quando definida, senão a do produto.
export function comissaoAfiliado(db,product,offerId){
 if(offerId){const o=db.prepare('SELECT commission_pct FROM product_offers WHERE id=? AND product_id=?').get(offerId,product.id);if(o&&o.commission_pct!=null)return o.commission_pct}
 return product.affiliate_pct;
}
export function setupAfiliados(db,{json,body}){
 const dono=(pid,u)=>db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(String(pid||''),u.id);
 return async function afiliados(req,res,path,me){
  if(!me)return json(res,401,{error:'Login necessário'});
  const m=req.method,url=new URL(req.url,'http://x'),parts=path.split('/').filter(Boolean),rec=parts[2],id=parts[3];
  if(rec==='afiliados'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{modo:p.affiliate_mode,afiliados:db.prepare("SELECT l.id,l.status,l.code,u.name,u.email,(SELECT COUNT(*) FROM orders o WHERE o.affiliate_id=l.affiliate_id AND o.product_id=l.product_id) vendas,(SELECT COALESCE(SUM(o.affiliate_fee_cents),0) FROM orders o WHERE o.affiliate_id=l.affiliate_id AND o.product_id=l.product_id) comissao_cents FROM affiliate_links l JOIN users u ON u.id=l.affiliate_id WHERE l.product_id=? ORDER BY l.status,u.name").all(p.id)})}
   const l=id&&db.prepare('SELECT l.* FROM affiliate_links l JOIN products p ON p.id=l.product_id WHERE l.id=? AND p.owner_id=?').get(id,me.id);if(!l)return json(res,404,{error:'Afiliação não encontrada'});
   if(m==='POST'&&parts[4]==='aprovar'){db.prepare("UPDATE affiliate_links SET status='aprovado' WHERE id=?").run(l.id);return json(res,200,{ok:true})}
   if(m==='POST'&&parts[4]==='recusar'){db.prepare("UPDATE affiliate_links SET status='recusado' WHERE id=?").run(l.id);return json(res,200,{ok:true})}
  }
  if(rec==='produtos'&&id&&parts[4]==='afiliacao'&&m==='POST'){const p=dono(id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const b=await body(req);if(!['aberto','aprovacao','fechado'].includes(b.mode))return json(res,400,{error:'Modo inválido (aberto, aprovacao ou fechado)'});db.prepare('UPDATE products SET affiliate_mode=? WHERE id=?').run(b.mode,p.id);return json(res,200,{ok:true})}
  if(rec==='produtos'&&id&&parts[4]==='visibilidade'&&m==='POST'){const p=dono(id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const b=await body(req);db.prepare('UPDATE products SET hidden=? WHERE id=?').run(b.hidden?1:0,p.id);return json(res,200,{ok:true,hidden:!!b.hidden})}
  if(rec==='ofertas'&&id&&parts[4]==='comissao'&&m==='POST'){const o=db.prepare('SELECT o.* FROM product_offers o JOIN products p ON p.id=o.product_id WHERE o.id=? AND p.owner_id=?').get(id,me.id);if(!o)return json(res,404,{error:'Oferta não encontrada'});const b=await body(req);if(b.pct===null){db.prepare('UPDATE product_offers SET commission_pct=NULL WHERE id=?').run(o.id);return json(res,200,{ok:true})}const pct=Number(b.pct);if(!Number.isInteger(pct)||pct<0||pct>80)return json(res,400,{error:'Comissão de 0 a 80%'});db.prepare('UPDATE product_offers SET commission_pct=? WHERE id=?').run(pct,o.id);return json(res,200,{ok:true})}
  if(rec==='coprodutores'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{coprodutores:db.prepare('SELECT c.user_id,c.pct,u.name,u.email FROM product_coproducers c JOIN users u ON u.id=c.user_id WHERE c.product_id=?').all(p.id)})}
   if(m==='POST'){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const u=db.prepare('SELECT * FROM users WHERE email=?').get(String(b.email||'').trim().toLowerCase());const pct=Number(b.pct);if(!u||u.id===me.id)return json(res,400,{error:'E-mail de um usuário cadastrado, diferente de você'});if(!Number.isInteger(pct)||pct<1||pct>80)return json(res,400,{error:'Percentual de 1 a 80'});const soma=db.prepare('SELECT COALESCE(SUM(pct),0) s FROM product_coproducers WHERE product_id=? AND user_id!=?').get(p.id,u.id).s;if(soma+pct>80)return json(res,400,{error:'Co-produção total não pode passar de 80%'});db.prepare('INSERT INTO product_coproducers(product_id,user_id,pct) VALUES(?,?,?) ON CONFLICT(product_id,user_id) DO UPDATE SET pct=excluded.pct').run(p.id,u.id,pct);return json(res,201,{ok:true})}
   if(m==='DELETE'&&id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});db.prepare('DELETE FROM product_coproducers WHERE product_id=? AND user_id=?').run(p.id,id);return json(res,200,{ok:true})}
  }
  if(rec==='coproducao'&&m==='GET')return json(res,200,{produtos:db.prepare('SELECT p.title,c.pct,(SELECT COALESCE(SUM(s.amount_cents),0) FROM order_copro_splits s WHERE s.user_id=c.user_id AND s.order_id IN (SELECT id FROM orders WHERE product_id=p.id)) ganhos_cents FROM product_coproducers c JOIN products p ON p.id=c.product_id WHERE c.user_id=?').all(me.id)});
  return json(res,404,{error:'Rota de afiliados não encontrada'});
 };
}
