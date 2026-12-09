import {randomBytes,createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
const email=s=>String(s||'').trim().toLowerCase();
const reply=(res,status,payload)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload))};
export const sessionCookie=req=>{const token=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('session='))?.slice(8);return /^[a-f0-9]{64}$/.test(token||'')?token:null};
export function createSecurity(db,{now=()=>Date.now(),resetLogger=console.info,production=process.env.NODE_ENV==='production',mailer=null}={}){
 db.exec('CREATE TABLE IF NOT EXISTS password_reset_tokens(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL)');
 const bucket=new Map();
 db.exec("CREATE TABLE IF NOT EXISTS security_events(id INTEGER PRIMARY KEY AUTOINCREMENT,event TEXT NOT NULL,actor TEXT,ip TEXT,detail TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const ipDe=req=>String((process.env.TRUST_PROXY&&String(req.headers['x-forwarded-for']||'').split(',')[0].trim())||req.socket?.remoteAddress||'unknown');
 function hit(id,max,windowMs){
  const t=now();
  for(const [k,v] of bucket){if(v.until<t)bucket.delete(k)}
  const entry=bucket.get(id);
  if(!entry||entry.until<t){bucket.set(id,{count:1,until:t+windowMs});return false}
  entry.count++;return entry.count>max;
 }
 function limit(req,key,max,windowMs){return hit(ipDe(req)+':'+key,max,windowMs)}
 // Limite por chave arbitrária (ex.: e-mail da conta): freia força bruta com rotação de IP.
 function limitKey(key,max,windowMs){return hit('chave:'+String(key||'').slice(0,254),max,windowMs)}
 // Log de auditoria de segurança (diretriz §6): evento, conta, IP, detalhe não sensível.
 function audit(req,event,actor,detail){
  try{db.prepare('INSERT INTO security_events(event,actor,ip,detail) VALUES(?,?,?,?)').run(String(event).slice(0,60),String(actor||'').slice(0,254),ipDe(req),String(detail||'').slice(0,254))}catch{}
 }
 function sameOrigin(req){
  if(['GET','HEAD','OPTIONS'].includes(req.method))return true;
  const origin=req.headers.origin,site=req.headers['sec-fetch-site'];
  if(site==='cross-site')return false;
  if(!origin)return true; // Server-to-server calls; browsers send Origin on unsafe cross-origin requests.
  try{
   const target=new URL(origin);
   const allowedHost=(process.env.TRUST_PROXY&&req.headers['x-forwarded-host'])||req.headers.host;
   const extra=String(process.env.ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);return !!allowedHost&&(target.host===allowedHost||extra.includes(target.host)||target.host===req.headers.host)&&['http:','https:'].includes(target.protocol);
  }catch{return false}
 }
 function secureHeaders(res){
  if(production)res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Cache-Control','no-store');
 }
 async function readJson(req){
  let buffer='',size=0;
  for await(const chunk of req){size+=chunk.length;if(size>8192)throw Error('Excesso de dados');buffer+=chunk}
  try{return JSON.parse(buffer||'{}')}catch{throw Error('JSON inválido')}
 }
 async function resetHandler(req,res,path,{hashPassword}){
  if(req.method!=='POST')return reply(res,405,{error:'Método não permitido'});
  if(limit(req,'reset',5,3600000))return reply(res,429,{error:'Muitas solicitações. Tente novamente mais tarde.'});
  const b=await readJson(req);
  if(path==='/api/auth/forgot-password'){
   const address=email(b.email);
   if(address.length>254)return reply(res,400,{error:'E-mail inválido'});
   const u=db.prepare('SELECT id FROM users WHERE email=?').get(address);
   if(u&&(!production||mailer?.configured)){
    const token=randomBytes(32).toString('hex'),expires=now()+15*60000;
    db.prepare('DELETE FROM password_reset_tokens WHERE user_id=?').run(u.id);
    db.prepare('INSERT INTO password_reset_tokens VALUES(?,?,?)').run(sha(token),u.id,expires);
    if(production){
     const host=(process.env.TRUST_PROXY&&req.headers['x-forwarded-host'])||req.headers.host;
     const link='https://'+host+'/reset.html?token='+token;
     mailer.send({to:address,subject:'Recuperação de senha',html:'<p>Olá!</p><p>Recebemos um pedido para redefinir sua senha. O link vale por 15 minutos:</p><p><a href="'+link+'">'+link+'</a></p><p>Se não foi você, ignore este e-mail.</p>'}).then(r=>{if(!r.ok)resetLogger('[reset] envio falhou para '+address+': '+r.error)});
    }else resetLogger('LINK DE RECUPERAÇÃO LOCAL (não compartilhar): http://localhost:3000/reset.html?token='+token);
   }
   return reply(res,200,{notice:production?(mailer?.configured?'Se existir uma conta, ela receberá um link de recuperação por e-mail em instantes.':'Se existir uma conta, ela receberá instruções quando o serviço de e-mail estiver configurado.'):'Se existir uma conta, um link temporário será exibido no terminal do servidor local. Não compartilhamos o link na página.'});
  }
  if(path==='/api/auth/reset-password'){
   if(production&&!mailer?.configured)return reply(res,503,{error:'Recuperação indisponível até configurar e-mail transacional.'});
   const token=String(b.token||''),password=String(b.password||'');
   if(!/^[a-f0-9]{64}$/.test(token)||password.length<12||password.length>256)return reply(res,400,{error:'Token inválido ou senha deve ter entre 12 e 256 caracteres.'});
   const row=db.prepare('SELECT user_id FROM password_reset_tokens WHERE token_hash=? AND expires>?').get(sha(token),now());
   if(!row)return reply(res,400,{error:'Link inválido ou expirado'});
   const digest=hashPassword(password);
   db.exec('BEGIN IMMEDIATE');
   try{
    const deleted=db.prepare('DELETE FROM password_reset_tokens WHERE token_hash=? AND expires>?').run(sha(token),now());
    if(deleted.changes!==1){db.exec('ROLLBACK');return reply(res,400,{error:'Link já utilizado'})}
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(digest,row.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(row.user_id);
    db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e}
   return reply(res,200,{ok:true,notice:'Senha alterada. Todas as sessões anteriores foram encerradas.'});
  }
  return reply(res,404,{error:'Rota desconhecida'});
 }
 async function sessionsHandler(req,res,path,user){
  if(!user)return reply(res,401,{error:'Login necessário'});
  const token=sessionCookie(req);
  if(path==='/api/auth/sessions'&&req.method==='GET'){
   const list=db.prepare('SELECT expires,token_hash FROM sessions WHERE user_id=? AND expires>? ORDER BY expires DESC').all(user.id,now());
   return reply(res,200,{sessions:list.map(s=>({expires:new Date(s.expires).toISOString(),current:s.token_hash===sha(token||'')}))});
  }
  if(path==='/api/auth/revoke-sessions'&&req.method==='POST'){
   db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
   res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'+(production?'; Secure':''));
   return reply(res,200,{ok:true,notice:'Todas as sessões encerradas'});
  }
  return reply(res,405,{error:'Método inválido'});
 }
 return {limit,limitKey,audit,sameOrigin,secureHeaders,resetHandler,sessionsHandler,readJson};
}
