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
 // B12 — fila de recuperação: dedupe por efeito/destinatário/recurso, cancelamento
 // após aprovação e verificação de autorização de contato antes de enviar.
 db.exec("CREATE TABLE IF NOT EXISTS recovery_jobs(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES checkout_sessions(id),kind TEXT NOT NULL,dedupe_key TEXT NOT NULL UNIQUE,state TEXT NOT NULL DEFAULT 'pendente',attempts INTEGER NOT NULL DEFAULT 0,due_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,created_at TEXT DEFAULT CURRENT_TIMESTAMP,sent_at TEXT)");
 addCol(db,'checkout_sessions','contact_optin','INTEGER NOT NULL DEFAULT 1');
 // Avaliação preguiçosa: marca como abandonado o que passou de 30 min sem conversão
 // e dispara o e-mail simulado do agente quando o produto tem o recurso ligado.
 function processar(){
  const velhas=db.prepare("SELECT s.*,p.title,p.recovery_agent,p.owner_id FROM checkout_sessions s JOIN products p ON p.id=s.product_id WHERE s.status='iniciado' AND s.updated_at < datetime('now','-30 minutes')").all();
  const marcAb=db.prepare("UPDATE checkout_sessions SET status='abandonado' WHERE id=?");
  const marcRec=db.prepare("UPDATE checkout_sessions SET status='recuperado' WHERE id=?");
  const job=db.prepare("INSERT OR IGNORE INTO recovery_jobs(id,session_id,kind,dedupe_key) VALUES(?,?,?,?)");
  for(const s of velhas){
   marcAb.run(s.id);try{if(dispatch)dispatch(s.owner_id,s.product_id,'carrinho_abandonado',{buyer_email:s.buyer_email})}catch{}
   // Um job por abandono (dedupe_key inclui o instante: nova sessão de abandono permite novo contato, retentativa nunca duplica).
   if(s.recovery_agent)job.run(uid(),s.id,'agente_carrinho',s.id+':agente_carrinho:'+s.updated_at);
  }
  // Envio: relê a situação antes de cada contato, verifica autorização e suprime duplicados.
  const pendentes=db.prepare("SELECT j.id,j.session_id,j.attempts,s.status st,s.contact_optin,s.buyer_email,s.buyer_name,s.product_id,p.title,p.recovery_agent FROM recovery_jobs j JOIN checkout_sessions s ON s.id=j.session_id JOIN products p ON p.id=s.product_id WHERE j.state='pendente' AND j.due_at<=datetime('now')").all();
  const fecha=db.prepare("UPDATE recovery_jobs SET state=?,sent_at=CASE WHEN ?='enviado' THEN CURRENT_TIMESTAMP ELSE sent_at END WHERE id=?");
  const retenta=db.prepare("UPDATE recovery_jobs SET attempts=attempts+1,due_at=datetime('now','+'||?||' minutes') WHERE id=?");
  const email=db.prepare("INSERT INTO email_logs(id,product_id,order_id,recipient,kind,subject,body,language) VALUES(?,?,NULL,?,?,?,?,'pt-BR')");
  for(const j of pendentes){
   if(j.st==='convertido'){fecha.run('cancelado','cancelado',j.id);continue}
   if(!j.contact_optin||!j.recovery_agent){fecha.run('suprimido','suprimido',j.id);continue}
   const assunto='Aproveite: '+j.title+' ainda está te esperando',base='Olá'+(j.buyer_name?', '+j.buyer_name:'')+'! Notamos que você não concluiu a compra de "'+j.title+'".',real=mailer&&mailer.configured,corpo=real?base:base+' [SIMULAÇÃO] Nenhum e-mail real foi enviado.';
   email.run(uid(),j.product_id,j.buyer_email,'recuperacao_carrinho',assunto,corpo);
   if(real){
    mailer.send({to:j.buyer_email,subject:assunto,text:corpo}).then(rr=>{
     if(rr.ok){fecha.run('enviado','enviado',j.id);marcRec.run(j.session_id)}
     else if(j.attempts>=4){fecha.run('falhou','falhou',j.id);console.info('[e-mail] recuperacao para '+j.buyer_email+' falhou: '+rr.error)}
     else retenta.run(Math.min(120,5*Math.pow(2,j.attempts)),j.id);
    });
   }else{fecha.run('enviado','enviado',j.id);marcRec.run(j.session_id)}
  }
 }
 return {
  marcarConvertida(productId,mail){
   const m=String(mail||'').trim().toLowerCase();
   db.prepare("UPDATE checkout_sessions SET status='convertido',updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND buyer_email=? AND status IN ('iniciado','abandonado','recuperado')").run(productId,m);
   // Aprovação cancela todo trabalho de recuperação ainda pendente deste comprador/produto.
   db.prepare("UPDATE recovery_jobs SET state='cancelado' WHERE state='pendente' AND session_id IN (SELECT id FROM checkout_sessions WHERE product_id=? AND buyer_email=?)").run(productId,m);
  },
  handler:async function recuperacao(req,res,path,me){
   const m=req.method,parts=path.split('/').filter(Boolean),rec=parts[1]==='checkout-session'?'checkout-session':parts[2];
   if(rec==='checkout-session'&&m==='POST'){
    if(limit(req,'checkout-session',60,3600000))return json(res,429,{error:'Muitas solicitações. Tente mais tarde.'});
    const b=await body(req),p=db.prepare('SELECT id FROM products WHERE id=? AND hidden=0').get(String(b.product_id||''));
    const mail=String(b.buyer_email||'').trim().toLowerCase();
    if(!p||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))return json(res,400,{error:'Dados inválidos'});
    const name=String(b.buyer_name||'').trim().slice(0,100)||null;
    const optin=b.contact_optin===false?0:1;
    db.prepare("INSERT INTO checkout_sessions(id,product_id,buyer_name,buyer_email,status,contact_optin) VALUES(?,?,?,?,'iniciado',?) ON CONFLICT(product_id,buyer_email) DO UPDATE SET buyer_name=COALESCE(excluded.buyer_name,checkout_sessions.buyer_name),status=CASE WHEN checkout_sessions.status='convertido' THEN 'convertido' ELSE 'iniciado' END,contact_optin=excluded.contact_optin,updated_at=CURRENT_TIMESTAMP").run(uid(),p.id,name,mail,optin);
    return json(res,201,{ok:true});
   }
   if(!me)return json(res,401,{error:'Login necessário'});
   if(rec==='recuperacao'&&m==='GET'){
    processar();
    return json(res,200,{sessoes:db.prepare("SELECT s.id,p.title produto,s.buyer_email,s.buyer_name,s.status,s.contact_optin,s.updated_at FROM checkout_sessions s JOIN products p ON p.id=s.product_id WHERE p.owner_id=? ORDER BY s.updated_at DESC LIMIT 200").all(me.id),jobs:db.prepare("SELECT j.kind,j.state,j.attempts,j.due_at,j.sent_at,s.buyer_email,p.title produto FROM recovery_jobs j JOIN checkout_sessions s ON s.id=j.session_id JOIN products p ON p.id=s.product_id WHERE p.owner_id=? ORDER BY j.created_at DESC LIMIT 200").all(me.id),agentes:db.prepare('SELECT id,title,recovery_agent FROM products WHERE owner_id=?').all(me.id)});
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
