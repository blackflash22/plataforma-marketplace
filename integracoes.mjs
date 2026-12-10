// Webhooks e API pública do produtor (paridade Kiwify: Apps > Webhooks / API).
// Entregas de webhook são registradas como simuladas (sem POST externo: evita SSRF),
// no mesmo espírito dos e-mails simulados. A API é somente leitura e por chave.
import {randomBytes,createHash} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
export const EVENTOS=['venda_aprovada','venda_upsell','carrinho_abandonado','assinatura_cancelada','assinatura_criada'];
export function setupIntegracoes(db,{json,body,limit}){
 db.exec('CREATE TABLE IF NOT EXISTS webhooks(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),product_id TEXT REFERENCES products(id),name TEXT NOT NULL,url TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec('CREATE TABLE IF NOT EXISTS webhook_deliveries(id TEXT PRIMARY KEY,webhook_id TEXT NOT NULL REFERENCES webhooks(id),event TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT "simulado",created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 // B8 — outbox com dedupe de efeito econômico: um evento por pedido/assinatura por webhook.
 try{db.exec("ALTER TABLE webhook_deliveries ADD COLUMN dedupe_key TEXT")}catch{}
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS webhook_deliveries_dedupe ON webhook_deliveries(webhook_id,dedupe_key)');
 db.exec('CREATE TABLE IF NOT EXISTS api_keys(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,prefix TEXT NOT NULL,key_hash TEXT UNIQUE NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,last_used_at TEXT)');
 function dispatch(ownerId,productId,event,payload){
  if(!EVENTOS.includes(event))return;
  const hooks=db.prepare('SELECT * FROM webhooks WHERE owner_id=? AND active=1 AND (product_id IS NULL OR product_id=?)').all(ownerId,productId);
  // Efeito econômico único: o mesmo pedido/assinatura nunca dispara o mesmo evento 2x
  // no mesmo webhook, mesmo que o fluxo chame dispatch de novo (ex.: replay de PSP).
  const dedupe=event+':'+(payload&&(payload.order_id||payload.subscription_id||uid()));
  const ins=db.prepare("INSERT OR IGNORE INTO webhook_deliveries(id,webhook_id,event,dedupe_key,payload,status) VALUES(?,?,?,?,?,'simulado')");
  for(const h of hooks)ins.run(uid(),h.id,event,dedupe,JSON.stringify({event,product_id:productId,...payload}).slice(0,4000));
 }
 const urlOk=u=>{try{const x=new URL(u);return x.protocol==='https:'&&x.hostname.includes('.')&&!/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(x.hostname)}catch{return false}};
 async function painel(req,res,path,me){
  if(!me)return json(res,401,{error:'Login necessário'});
  const m=req.method,parts=path.split('/').filter(Boolean),rec=parts[2],id=parts[3];
  if(rec==='webhooks'){
   if(m==='GET'&&!id)return json(res,200,{webhooks:db.prepare('SELECT w.id,w.name,w.url,w.active,w.product_id,p.title produto,(SELECT COUNT(*) FROM webhook_deliveries d WHERE d.webhook_id=w.id) entregas FROM webhooks w LEFT JOIN products p ON p.id=w.product_id WHERE w.owner_id=? ORDER BY w.created_at DESC').all(me.id),eventos:EVENTOS});
   if(m==='POST'&&!id){const b=await body(req),name=String(b.name||'').trim().slice(0,80),u=String(b.url||'').trim().slice(0,400);if(name.length<2||!urlOk(u))return json(res,400,{error:'Nome e URL https:// pública válidos'});let prod=null;if(b.product_id){prod=db.prepare('SELECT id FROM products WHERE id=? AND owner_id=?').get(String(b.product_id),me.id);if(!prod)return json(res,400,{error:'Produto inválido'})}if(db.prepare('SELECT COUNT(*) n FROM webhooks WHERE owner_id=?').get(me.id).n>=50)return json(res,400,{error:'Limite de 50 webhooks'});db.prepare('INSERT INTO webhooks(id,owner_id,product_id,name,url) VALUES(?,?,?,?,?)').run(uid(),me.id,prod?prod.id:null,name,u);return json(res,201,{ok:true})}
   const w=id&&db.prepare('SELECT * FROM webhooks WHERE id=? AND owner_id=?').get(id,me.id);if(!w)return json(res,404,{error:'Webhook não encontrado'});
   if(m==='POST'&&parts[4]==='ativo'){const b=await body(req);db.prepare('UPDATE webhooks SET active=? WHERE id=?').run(b.active?1:0,w.id);return json(res,200,{ok:true})}
   if(m==='GET'&&parts[4]==='entregas')return json(res,200,{entregas:db.prepare('SELECT id,event,status,created_at FROM webhook_deliveries WHERE webhook_id=? ORDER BY created_at DESC LIMIT 100').all(w.id)});
   if(m==='DELETE'){db.prepare('DELETE FROM webhook_deliveries WHERE webhook_id=?').run(w.id);db.prepare('DELETE FROM webhooks WHERE id=?').run(w.id);return json(res,200,{ok:true})}
  }
  if(rec==='apikeys'){
   if(m==='GET')return json(res,200,{chaves:db.prepare('SELECT id,name,prefix,created_at,last_used_at FROM api_keys WHERE user_id=? ORDER BY created_at DESC').all(me.id)});
   if(m==='POST'&&!id){const b=await body(req),name=String(b.name||'').trim().slice(0,80);if(name.length<2)return json(res,400,{error:'Nome da chave obrigatório'});if(db.prepare('SELECT COUNT(*) n FROM api_keys WHERE user_id=?').get(me.id).n>=20)return json(res,400,{error:'Limite de 20 chaves'});const key='pk_'+randomBytes(24).toString('hex');db.prepare('INSERT INTO api_keys(id,user_id,name,prefix,key_hash) VALUES(?,?,?,?,?)').run(uid(),me.id,name,key.slice(0,10),sha(key));return json(res,201,{key,aviso:'Guarde a chave: ela não será exibida de novo.'})}
   if(m==='DELETE'&&id){const k=db.prepare('SELECT * FROM api_keys WHERE id=? AND user_id=?').get(id,me.id);if(!k)return json(res,404,{error:'Chave não encontrada'});db.prepare('DELETE FROM api_keys WHERE id=?').run(k.id);return json(res,200,{ok:true})}
  }
  return null;
 }
 function apiKey(req){
  const k=String(req.headers['x-api-key']||'');
  if(!/^pk_[a-f0-9]{48}$/.test(k))return null;
  const row=db.prepare('SELECT * FROM api_keys WHERE key_hash=?').get(sha(k));
  if(row)db.prepare('UPDATE api_keys SET last_used_at=CURRENT_TIMESTAMP WHERE id=?').run(row.id);
  return row;
 }
 async function publica(req,res,path){
  if(limit(req,'api-publica',120,60000))return json(res,429,{error:'Muitas solicitações. Tente mais tarde.'});
  const k=apiKey(req);if(!k)return json(res,401,{error:'Chave de API inválida'});
  const rec=path.split('/').filter(Boolean)[2];
  if(rec==='vendas')return json(res,200,{vendas:db.prepare("SELECT o.id,p.title produto,o.buyer_email,o.amount_cents,o.status,o.offer_name,o.billing,o.created_at FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? ORDER BY o.created_at DESC LIMIT 500").all(k.user_id)});
  if(rec==='produtos')return json(res,200,{produtos:db.prepare('SELECT id,title,slug,price_cents,kind,created_at FROM products WHERE owner_id=?').all(k.user_id)});
  if(rec==='assinaturas')return json(res,200,{assinaturas:db.prepare('SELECT s.id,p.title produto,s.buyer_email,s.billing,s.amount_cents,s.status,s.next_charge_at FROM subscriptions s JOIN products p ON p.id=s.product_id WHERE p.owner_id=? ORDER BY s.created_at DESC LIMIT 500').all(k.user_id)});
  return json(res,404,{error:'Recurso não encontrado'});
 }
 return {dispatch,painel,publica};
}
