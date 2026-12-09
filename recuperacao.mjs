// Recuperação de vendas (simulada): sessões de checkout abandonadas e agente recuperador.
// Espelha a Kiwify: carrinho abandonado, pagamento recusado ou Pix não pago disparam
// contato do agente em até 30 minutos. Aqui o contato vira e-mail simulado no painel.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
const ABANDONO_MS=30*60000;
export function setupRecuperacao(db,{json,body,limit,dispatch,mailer=null}){
 addCol(db,'products','recovery_agent','INTEGER NOT NULL DEFAULT 0');
 db.exec("CREATE TABLE IF NOT EXISTS checkout_sessions(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),buyer_name TEXT,buyer_email TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'iniciado',created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 db.exec('CREATE UNIQUE INDEX IF NOT EXISTS checkout_sessions_prod_email ON checkout_sessions(product_id,buyer_email)');
 db.exec('CREATE TABLE IF NOT EXISTS recovery_logs(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES checkout_sessions(id),kind TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(session_id,kind))');
 // Avaliação preguiçosa: marca como abandonado o que passou de 30 min sem conversão
 // e dispara o e-mail simulado do agente quando o produto tem o recurso ligado.
 function processar(){
  const velhas=db.prepare("SELECT s.*,p.title,p.recovery_agent,p.owner_id FROM checkout_sessions s JOIN products p ON p.id=s.product_id WHERE s.status='iniciado' AND s.updated_at < datetime('now','-30 minutes')").all();
  const marcAb=db.prepare("UPDATE checkout_sessions SET status='abandonado' WHERE id=?");
  const marcRec=db.prepare("UPDATE checkout_sessions SET status='recuperado' WHERE id=?");
  const log=db.prepare("INSERT OR IGNORE INTO recovery_logs(id,session_id,kind) VALUES(?,?,'agente_carrinho')");
  const email=db.prepare("INSERT INTO email_logs(id,product_id,order_id,recipient,kind,subject,body,language) VALUES(?,?,NULL,?,?,?,?,'pt-BR')");
  for(const s of velhas){
   marcAb.run(s.id);try{if(dispatch)dispatch(s.owner_id,s.product_id,'carrinho_abandonado',{buyer_email:s.buyer_email})}catch{}
   if(s.recovery_agent){const r=log.run(uid(),s.id);if(r.changes){const assunto='Aproveite: '+s.title+' ainda está te esperando',base='Olá'+(s.buyer_name?', '+s.buyer_name:'')+'! Notamos que você não concluiu a compra de "'+s.title+'".',real=mailer&&mailer.configured,corpo=real?base:base+' [SIMULAÇÃO] Nenhum e-mail real foi enviado.';email.run(uid(),s.product_id,s.buyer_email,'recuperacao_carrinho',assunto,corpo);if(real)mailer.send({to:s.buyer_email,subject:assunto,text:corpo}).then(rr=>{if(!rr.ok)console.info('[e-mail] recuperacao para '+s.buyer_email+' falhou: '+rr.error)});marcRec.run(s.id)}}
  }
 }
 return {
  marcarConvertida(productId,mail){db.prepare("UPDATE checkout_sessions SET status='convertido',updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND buyer_email=? AND status IN ('iniciado','abandonado','recuperado')").run(productId,String(mail||'').trim().toLowerCase())},
  handler:async function recuperacao(req,res,path,me){
   const m=req.method,parts=path.split('/').filter(Boolean),rec=parts[1]==='checkout-session'?'checkout-session':parts[2];
   if(rec==='checkout-session'&&m==='POST'){
    if(limit(req,'checkout-session',60,3600000))return json(res,429,{error:'Muitas solicitações. Tente mais tarde.'});
    const b=await body(req),p=db.prepare('SELECT id FROM products WHERE id=? AND hidden=0').get(String(b.product_id||''));
    const mail=String(b.buyer_email||'').trim().toLowerCase();
    if(!p||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))return json(res,400,{error:'Dados inválidos'});
    const name=String(b.buyer_name||'').trim().slice(0,100)||null;
    db.prepare("INSERT INTO checkout_sessions(id,product_id,buyer_name,buyer_email,status) VALUES(?,?,?,?,'iniciado') ON CONFLICT(product_id,buyer_email) DO UPDATE SET buyer_name=COALESCE(excluded.buyer_name,checkout_sessions.buyer_name),status=CASE WHEN checkout_sessions.status='convertido' THEN 'convertido' ELSE 'iniciado' END,updated_at=CURRENT_TIMESTAMP").run(uid(),p.id,name,mail);
    return json(res,201,{ok:true});
   }
   if(!me)return json(res,401,{error:'Login necessário'});
   if(rec==='recuperacao'&&m==='GET'){
    processar();
    return json(res,200,{sessoes:db.prepare("SELECT s.id,p.title produto,s.buyer_email,s.buyer_name,s.status,s.updated_at FROM checkout_sessions s JOIN products p ON p.id=s.product_id WHERE p.owner_id=? ORDER BY s.updated_at DESC LIMIT 200").all(me.id),agentes:db.prepare('SELECT id,title,recovery_agent FROM products WHERE owner_id=?').all(me.id)});
   }
   if(rec==='recuperacao'&&parts[3]==='agente'&&m==='POST'){
    const b=await body(req),p=db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(String(b.product_id||''),me.id);
    if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});
    db.prepare('UPDATE products SET recovery_agent=? WHERE id=?').run(b.active?1:0,p.id);
    return json(res,200,{ok:true});
   }
   return null;
  }};
}
