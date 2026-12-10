import http from 'node:http';
import {setupCourses} from './courses.mjs';
import {migrateAfiliados,setupAfiliados,comissaoAfiliado,splitCopro} from './afiliados.mjs';
import {setupPainel} from './painel.mjs';
import {setupPosVenda} from './posvenda.mjs';
import {setupRecuperacao} from './recuperacao.mjs';
import {setupIntegracoes} from './integracoes.mjs';
import {setupMembros} from './membros.mjs';
import {setupGrupos} from './grupos.mjs';
import {setupFinanceiro} from './financeiro.mjs';
import {setupColaboradores} from './colaboradores.mjs';
import {setupCheckout} from './checkout.mjs';
import {setupImagens} from './imagens.mjs';
import {setupAluno} from './aluno.mjs';
import {migrateKiwify,importKiwify,garantirCupons,configurarProdutora} from './kiwify.mjs';
import {setupEntitlements} from './entitlements.mjs';
import {createAsaasGateway} from './asaas.mjs';
import {createCieloGateway} from './cielo.mjs';
import {setupFeedback} from './feedback.mjs';
import {setupLearning} from './learning.mjs';
import {setupEducationAnalytics} from './analytics.mjs';
import {setupTelemetry} from './telemetry.mjs';
import {setupEducationTrends} from './trends.mjs';
import {setupOverview} from './overview.mjs';
import {createSecurity} from './security.mjs';
import {createMailer} from './mailer.mjs';
import {setupMarca,marcaPublica} from './marca.mjs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,scryptSync,timingSafeEqual,createHash,createHmac} from 'node:crypto';
import {mkdirSync,readFileSync,existsSync,copyFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const root=import.meta.dirname;
const dataDir=process.env.DATA_DIR||(process.env.VERCEL?'/tmp/plataforma-data':join(root,'data'));
mkdirSync(dataDir,{recursive:true});
// Migração pontual: com DATA_DIR apontando para o volume persistente, copia o banco e os vídeos do disco efêmero uma única vez.
if(process.env.DATA_DIR){try{
 const legado=join(root,'data');
 for(const f of ['marketplace.db','marketplace.db-wal','marketplace.db-shm']){const src=join(legado,f),dst=join(dataDir,f);if(existsSync(src)&&!existsSync(dst)){copyFileSync(src,dst);console.log('migrado para o volume:',f)}}
 const lv=join(legado,'videos'),dv=join(dataDir,'videos');
 if(existsSync(lv)){mkdirSync(dv,{recursive:true});for(const f of readdirSync(lv)){const dst=join(dv,f);if(!existsSync(dst)){copyFileSync(join(lv,f),dst);console.log('vídeo migrado para o volume:',f)}}}
}catch(e){console.error('migração para o volume persistente:',e.message)}}
const db=new DatabaseSync(join(dataDir,'marketplace.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

[
'CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL)',
'CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL)',
'CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,price_cents INTEGER NOT NULL,affiliate_pct INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP)',
'CREATE TABLE IF NOT EXISTS affiliate_links(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),affiliate_id TEXT NOT NULL REFERENCES users(id),code TEXT UNIQUE NOT NULL,UNIQUE(product_id,affiliate_id))',
'CREATE TABLE IF NOT EXISTS idempotency_keys(key TEXT NOT NULL,endpoint TEXT NOT NULL,response_status INTEGER NOT NULL,response_body TEXT NOT NULL,order_id TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(key,endpoint))',
 'CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),affiliate_id TEXT REFERENCES users(id),buyer_name TEXT NOT NULL,buyer_email TEXT NOT NULL,amount_cents INTEGER NOT NULL,platform_fee_cents INTEGER NOT NULL,affiliate_fee_cents INTEGER NOT NULL,producer_net_cents INTEGER NOT NULL,status TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP)'
].forEach(q=>db.exec(q));
try{db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE products ADD COLUMN pay_methods TEXT NOT NULL DEFAULT \'["cartao","pix"]\'')}catch{}
try{db.exec('ALTER TABLE products ADD COLUMN repeat_email INTEGER NOT NULL DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE products ADD COLUMN collect_address INTEGER NOT NULL DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE products ADD COLUMN collect_instagram INTEGER NOT NULL DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE products ADD COLUMN statement_descriptor TEXT NOT NULL DEFAULT \'\'')}catch{}
try{db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0')}catch{}
try{db.exec('ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0')}catch{}

let financeiroRef=null;
const entitlements=setupEntitlements(db,{onPaid:o=>{if(financeiroRef)financeiroRef.vendaPaga(o.product_id?db.prepare('SELECT owner_id FROM products WHERE id=?').get(o.product_id)?.owner_id:null,o.id,o.producer_net_cents)}});
const asaas=createAsaasGateway(db,entitlements);
const cielo=createCieloGateway(db);
const feedbackHandler=setupFeedback(db);
const courseOpts={};const courseHandler=setupCourses(db,root,courseOpts);
const learningHandler=setupLearning(db);
const analyticsHandler=setupEducationAnalytics(db);
const telemetryHandler=setupTelemetry(db);
const trendsHandler=setupEducationTrends(db);
const overviewHandler=setupOverview(db);
const mailer=createMailer();const security=createSecurity(db,{mailer});
const uid=()=>randomBytes(12).toString('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const hash=p=>{let salt=uid();return salt+':'+scryptSync(p,salt,64).toString('hex')};
courseOpts.mailer=mailer;courseOpts.hashPassword=hash;
const check=(p,h)=>{try{let [s,v]=h.split(':');return timingSafeEqual(scryptSync(p,s,64),Buffer.from(v,'hex'))}catch{return false}};
const checkout2=setupCheckout(db,{mailer});
migrateKiwify(db);
migrateAfiliados(db);
if(process.env.SEED_KIWIFY)importKiwify(db,{uid,hash,storage:join(dataDir,'videos')});
garantirCupons(db,uid);
configurarProdutora(db,{hash});
const email=s=>String(s||'').trim().toLowerCase();
const validEmail=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const body=req=>new Promise((resolve,reject)=>{let s='';req.on('data',b=>{s+=b;if(s.length>20000){reject(Error('Excesso de dados'));req.destroy()}});req.on('end',()=>{try{resolve(JSON.parse(s||'{}'))}catch{reject(Error('JSON inválido'))}});req.on('error',reject)});
function user(req){let token=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('session='))?.slice(8);if(!token||!/^[a-f0-9]{64}$/.test(token))return null;return db.prepare('SELECT u.id,u.name,u.email,u.must_change_password,u.is_admin FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND u.suspended=0').get(sha(token),Date.now())||null}
const SECRET=process.env.SESSION_SECRET||'';
const sign=p=>{const b=Buffer.from(JSON.stringify(p)).toString('base64url');return b+'.'+createHmac('sha256',SECRET).update(b).digest('base64url')};
const unsign=v=>{try{const [b,m]=String(v).split('.');const ok=createHmac('sha256',SECRET).update(b).digest('base64url');if(!SECRET||m.length!==ok.length||!timingSafeEqual(Buffer.from(m),Buffer.from(ok)))return null;const p=JSON.parse(Buffer.from(b,'base64url').toString());return p.exp>Date.now()?p:null}catch{return null}};
const cookieOf=(req,n)=>req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(n+'='))?.slice(n.length+1);
// Em hospedagem serverless cada instância tem seu SQLite em /tmp; o cookie assinado "st" (passaporte, SEM hash de senha) recria a sessão na instância que atender a requisição. Na Railway, com volume persistente, o "st" nem é emitido: a sessão vale pelo banco.
function restoreSession(req){const t=cookieOf(req,'session'),st=cookieOf(req,'st');if(!t||!st||!/^[a-f0-9]{64}$/.test(t))return;const p=unsign(st);if(!p||p.th!==sha(t))return;if(db.prepare('SELECT 1 FROM sessions WHERE token_hash=?').get(p.th))return;db.prepare('INSERT OR IGNORE INTO users(id,name,email,password_hash) VALUES(?,?,?,?)').run(p.id,p.name,p.email,'!passaporte');db.prepare('INSERT OR IGNORE INTO sessions VALUES(?,?,?)').run(p.th,p.id,p.exp)}
const SESSAO_MS=86400000,RENOVA_ABAIXO_MS=43200000; // 24h, com renovação deslizante abaixo de 12h
const SESSOES_MAX=3; // anti-compartilhamento: no máximo 3 sessões ativas por conta; ao entrar num 4o dispositivo, a sessão mais antiga cai
function podaSessoes(id){const extra=db.prepare('SELECT token_hash FROM sessions WHERE user_id=? AND expires>? ORDER BY expires DESC LIMIT -1 OFFSET ?').all(id,Date.now(),SESSOES_MAX);for(const r of extra)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(r.token_hash)}
function auth(res,id){let t=randomBytes(32).toString('hex'),exp=Date.now()+SESSAO_MS,sec=(process.env.NODE_ENV==='production'?'; Secure':'');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t),id,exp);podaSessoes(id);const c=['session='+t+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+sec];if(process.env.VERCEL&&SECRET){const u=db.prepare('SELECT * FROM users WHERE id=?').get(id);c.push('st='+sign({id,name:u.name,email:u.email,th:sha(t),exp})+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+sec)}res.setHeader('Set-Cookie',c)}
// Renovação deslizante: sessão ativa estende o prazo; sessão parada expira em 24h.
function renovarSessao(req,res){const t=cookieOf(req,'session');if(!t||!/^[a-f0-9]{64}$/.test(t))return;const th=sha(t),s=db.prepare('SELECT expires FROM sessions WHERE token_hash=?').get(th);if(!s)return;const agora=Date.now();if(s.expires-agora<RENOVA_ABAIXO_MS){db.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').run(agora+SESSAO_MS,th);res.setHeader('Set-Cookie','session='+t+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400'+(process.env.NODE_ENV==='production'?'; Secure':''))}}
const CAMPOS_INTERNOS=['support_email','thank_you','upsell_product_id','upsell_discount_pct','upsell_accept_text','upsell_decline_text','email_language','email_category','sales_page'];
const pub=p=>{const o={...p};for(const k of CAMPOS_INTERNOS)delete o[k];return o};
const pathify=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,55);
async function api(req,res,path,url){
 const method=req.method;
 if(path==='/api/health')return json(res,200,{ok:true});
 if(path.startsWith('/api/painel/afiliados')||path.startsWith('/api/painel/coprodutor')||path.startsWith('/api/painel/coprodutores')||path.startsWith('/api/painel/coproducao')||path.startsWith('/api/painel/produtos')||path.match('^/api/painel/ofertas/[^/]+/comissao'))return await afiliadosHandler(req,res,path,user(req));
 if(path.startsWith('/api/painel/webhooks')||path.startsWith('/api/painel/apikeys')){const r=await integracoes.painel(req,res,path,user(req));if(r!==null&&r!==undefined)return r;return}
 if(path==='/api/checkout-session'||path.startsWith('/api/painel/recuperacao'))return await recuperacao.handler(req,res,path,user(req));
 if(path.startsWith('/api/painel/financeiro'))return await financeiroHandler(req,res,path,user(req));
 if(path.startsWith('/api/painel/colaboradores')||path.startsWith('/api/colab/'))return await colaboradoresHandler(req,res,path,user(req));
 if(path.startsWith('/api/painel/grupos')||path.startsWith('/api/painel/oferta-cursos'))return await gruposHandler(req,res,path,user(req));
 if(path.startsWith('/api/painel/'))return await painelHandler(req,res,path,user(req));
 if(path.startsWith('/api/products/')&&path.includes('/images')){const r=await imagensHandler(req,res,path,user(req));if(r!==null)return r}
 if(path.startsWith('/api/aluno/')){const r=await alunoHandler(req,res,path,user(req));if(r!==null)return r}
 if(path==='/api/register'&&method==='POST'){if(security.limit(req,'register',5,3600000))return json(res,429,{error:'Muitas tentativas de cadastro. Tente mais tarde.'});const b=await body(req),name=String(b.name||'').trim().slice(0,100),mail=email(b.email),pass=String(b.password||'');if(name.length<2||!validEmail(mail)||pass.length<10)return json(res,400,{error:'Informe nome, e-mail válido e senha com 10 caracteres.'});const id=uid();try{db.prepare('INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)').run(id,name,mail,hash(pass))}catch{return json(res,409,{error:'E-mail já cadastrado'})}auth(res,id);return json(res,201,{user:{id,name,email:mail}})}
 if(path==='/api/login'&&method==='POST'){if(security.limit(req,'login',12,900000))return json(res,429,{error:'Muitas tentativas de acesso. Tente mais tarde.'});const b=await body(req),mail=email(b.email);if(security.limitKey('login-conta:'+mail,10,900000))return json(res,429,{error:'Muitas tentativas para esta conta. Tente mais tarde.'});const u=db.prepare('SELECT * FROM users WHERE email=?').get(mail);if(!u||!check(String(b.password||''),u.password_hash)){security.audit(req,'login_falho',mail);return json(res,401,{error:'Credenciais inválidas'})}if(u.suspended)return json(res,403,{error:'Conta suspensa. Fale com o suporte da plataforma.'});auth(res,u.id);return json(res,200,{user:{id:u.id,name:u.name,email:u.email,must_change_password:u.must_change_password?1:0}})}
 if(path==='/api/logout'&&method==='POST'){const t=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('session='))?.slice(8);if(t)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(t));res.setHeader('Set-Cookie','session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/');return json(res,200,{ok:true})}
 if(path==='/api/catalog'&&method==='GET')return json(res,200,{products:db.prepare('SELECT p.*,u.name producer FROM products p JOIN users u ON p.owner_id=u.id WHERE p.hidden=0 ORDER BY p.created_at DESC').all().map(p=>({...pub(p),offers:db.prepare('SELECT name,price_cents,billing FROM product_offers WHERE product_id=? ORDER BY position').all(p.id)}))});
 if(path.startsWith('/api/checkout/')&&path.endsWith('/parcelas')&&method==='GET'){const slug=decodeURIComponent(path.slice('/api/checkout/'.length,-'/parcelas'.length));const p=db.prepare('SELECT * FROM products WHERE slug=?').get(slug);if(!p||p.hidden)return json(res,404,{error:'Produto não encontrado'});const b={offer_id:url.searchParams.get('offer')||'',bump_ids:(url.searchParams.get('bumps')||'').split(',').filter(Boolean)};const calc=checkout2.precificar(p,b);if(calc.error)return json(res,400,{error:calc.error});return json(res,200,checkout2.cotarParcelas(calc.amount,calc.billing))}
 if(path.startsWith('/api/checkout/')&&method==='GET'){const slug=decodeURIComponent(path.slice('/api/checkout/'.length));const p=db.prepare('SELECT p.*,u.name producer FROM products p JOIN users u ON p.owner_id=u.id WHERE p.slug=?').get(slug);if(!p||p.hidden)return json(res,404,{error:'Produto não encontrado'});const ckv=url.searchParams.get('ck')?db.prepare('SELECT config FROM checkout_versions WHERE id=? AND product_id=?').get(url.searchParams.get('ck'),p.id):db.prepare('SELECT config FROM checkout_versions WHERE product_id=? AND is_default=1').get(p.id);
  if(ckv){try{const cfg=JSON.parse(ckv.config);if(cfg.checkout_title)p.checkout_title=cfg.checkout_title;if(cfg.checkout_message)p.checkout_message=cfg.checkout_message;if(cfg.checkout_button)p.checkout_button=cfg.checkout_button;if(cfg.components&&Object.keys(cfg.components).length)p.checkout_components=JSON.stringify(cfg.components)}catch{}}
  const a=db.prepare("SELECT affiliate_id FROM affiliate_links WHERE product_id=? AND code=? AND status='aprovado'").get(p.id,url.searchParams.get('ref')||'');return json(res,200,{product:{...pub(p),components:JSON.parse(p.checkout_components||'{}'),offers:db.prepare('SELECT id,name,price_cents,billing,image_url FROM product_offers WHERE product_id=? ORDER BY position').all(p.id),bumps:db.prepare('SELECT bp.id,bp.title,bp.image_url,pb.custom_title,pb.description,pb.cta,pb.show_image,COALESCE((SELECT price_cents FROM product_offers o WHERE o.id=pb.offer_id),bp.price_cents) price_cents,(SELECT name FROM product_offers o WHERE o.id=pb.offer_id) offer_name FROM product_bumps pb JOIN products bp ON bp.id=pb.bump_product_id WHERE pb.product_id=? ORDER BY pb.position').all(p.id).map(b=>({...b,title:b.custom_title||b.title}))},affiliate:!!a,marca:marcaPublica(db,p.owner_id),pixels:db.prepare('SELECT provider,pixel_id,fire_on_pix,fire_on_boleto FROM product_pixels WHERE product_id=?').all(p.id)})}
 if(path==='/api/orders/demo'&&method==='POST'){if(security.limit(req,'demo-orders',20,3600000))return json(res,429,{error:'Limite de pedidos de demonstração atingido.'});
  // B8 — Idempotency-Key: replay devolve a resposta original, sem criar pedido duplicado.
  const ikey=String(req.headers['idempotency-key']||'').trim().slice(0,120);
  if(ikey){const prev=db.prepare('SELECT response_status,response_body FROM idempotency_keys WHERE key=? AND endpoint=?').get(ikey,'/api/orders/demo');if(prev){res.writeHead(prev.response_status,{'Content-Type':'application/json; charset=utf-8','Idempotent-Replay':'true'});return res.end(prev.response_body)}}
  const b=await body(req),p=db.prepare('SELECT * FROM products WHERE id=?').get(String(b.product_id||'')),name=String(b.buyer_name||'').trim().slice(0,100),mail=email(b.buyer_email);if(!p)return json(res,404,{error:'Produto não encontrado'});if(name.length<2||!validEmail(mail))return json(res,400,{error:'Dados do comprador inválidos'});const l=db.prepare("SELECT affiliate_id,status FROM affiliate_links WHERE product_id=? AND code=?").get(p.id,String(b.ref||''));const affiliate=l&&l.status==='aprovado'&&l.affiliate_id!==p.owner_id?l.affiliate_id:null;const calc=checkout2.precificar(p,b);if(calc.error)return json(res,400,{error:calc.error});const errCmp=checkout2.validarComprador(p,b);if(errCmp)return json(res,400,{error:errCmp});const parc=checkout2.aplicarParcelamento(calc,b.installments);if(parc.error)return json(res,400,{error:parc.error});if(calc.code&&!checkout2.consumirCupom(p,calc.code))return json(res,400,{error:'Cupom esgotado'});const metodo=String(b.payment_method||'cartao');const pf=Math.round(parc.total*0.08),af=affiliate?Math.round(parc.total*comissaoAfiliado(db,p,calc.offer&&calc.offer.id)/100):0,id=uid();db.prepare('INSERT INTO orders(id,product_id,affiliate_id,buyer_name,buyer_email,amount_cents,platform_fee_cents,affiliate_fee_cents,producer_net_cents,status) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,p.id,affiliate,name,mail,parc.total,pf,af,parc.total-pf-af,'demo_approved');db.prepare('UPDATE orders SET producer_net_cents=? WHERE id=?').run(splitCopro(db,id,p.id,calc.amount-pf-af),id);db.prepare('UPDATE orders SET offer_id=?,offer_name=?,billing=?,coupon_code=?,discount_cents=?,bump_cents=?,installments_n=?,installment_cents=?,payment_method=?,buyer_instagram=?,buyer_address=? WHERE id=?').run(calc.offer?calc.offer.id:null,calc.offer?calc.offer.name:null,calc.billing,calc.code,calc.discount,calc.bump,parc.n,parc.cada,metodo,p.collect_instagram?String(b.instagram||'').trim().slice(0,60):null,p.collect_address?JSON.stringify({cep:String(b.address_cep||'').slice(0,9),rua:String(b.address_street||'').slice(0,120),numero:String(b.address_number||'').slice(0,20),cidade:String(b.address_city||'').slice(0,80),uf:String(b.address_state||'').slice(0,2).toUpperCase()}):null,id);const tk=uid();db.prepare('UPDATE orders SET thankyou_key=? WHERE id=?').run(tk,id);recuperacao.marcarConvertida(p.id,mail);integracoes.dispatch(p.owner_id,p.id,'venda_aprovada',{order_id:id,amount_cents:parc.total,buyer_email:mail});const sub=checkout2.registrarAssinatura(id,p,mail,calc);const pm=db.prepare('SELECT email FROM users WHERE id=?').get(p.owner_id),am=affiliate?db.prepare('SELECT email FROM users WHERE id=?').get(affiliate):null;checkout2.registrarEmails({orderId:id,p,calc:{...calc,amount:parc.total},buyerName:name,buyerEmail:mail,producerEmail:pm&&pm.email,affiliateEmail:am&&am.email,simular:true});const resp={id,subscription_id:sub,amount_cents:parc.total,discount_cents:calc.discount,installments_n:parc.n,installment_cents:parc.cada,payment_method:metodo,status:'demo_approved',thank_you_url:'/obrigado.html?pedido='+id+'&key='+tk,notice:'SIMULAÇÃO: nenhum pagamento foi processado.'};if(ikey)db.prepare('INSERT OR IGNORE INTO idempotency_keys(key,endpoint,response_status,response_body,order_id) VALUES(?,?,?,?,?)').run(ikey,'/api/orders/demo',201,JSON.stringify(resp),id);return json(res,201,resp)}
 if(path.startsWith('/api/obrigado/'))return await posvendaHandler(req,res,path,url);

 if(path.startsWith('/api/certificado/'))return await membrosHandler(req,res,path,path.split('/'),null);
 if(path.startsWith('/api/membros/')){const mu=user(req);if(!mu)return json(res,401,{error:'Login obrigatório'});const mparts=path.split('/');return await membrosHandler(req,res,path,mparts,mu)}
 if(path.startsWith('/api/v1/'))return await integracoes.publica(req,res,path);
 const u=user(req);if(!u)return json(res,401,{error:'Login obrigatório'});
 if(path==='/api/me'&&method==='GET')return json(res,200,{user:u});
 if(path==='/api/admin/overview'&&method==='GET'){
  if(!u.is_admin)return json(res,403,{error:'Acesso restrito ao administrador'});
  const q=s=>db.prepare(s).get();
  return json(res,200,{
   users:q('SELECT COUNT(*) n FROM users').n,
   producers:q('SELECT COUNT(DISTINCT owner_id) n FROM products').n,
   products:q('SELECT COUNT(*) n FROM products').n,
   courses:q('SELECT COUNT(*) n FROM courses').n,
   students:q('SELECT COUNT(DISTINCT e.user_id) n FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.user_id<>c.owner_id').n,
   orders:q('SELECT COUNT(*) n FROM orders').n,
   gross_cents:q('SELECT COALESCE(SUM(amount_cents),0) n FROM orders').n
  });
 }
 if(path==='/api/admin/users'&&method==='GET'){
  if(!u.is_admin)return json(res,403,{error:'Acesso restrito ao administrador'});
  const users=db.prepare('SELECT id,name,email,is_admin,suspended FROM users ORDER BY name').all().map(x=>({
   id:x.id,name:x.name,email:x.email,is_admin:!!x.is_admin,suspended:!!x.suspended,
   products:db.prepare('SELECT COUNT(*) n FROM products WHERE owner_id=?').get(x.id).n,
   courses:db.prepare('SELECT COUNT(*) n FROM courses WHERE owner_id=?').get(x.id).n,
   students:db.prepare('SELECT COUNT(*) n FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE c.owner_id=? AND e.user_id<>?').get(x.id,x.id).n,
   orders:db.prepare('SELECT COUNT(*) n FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=?').get(x.id).n,
   gross_cents:db.prepare('SELECT COALESCE(SUM(o.amount_cents),0) n FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=?').get(x.id).n
  }));
  return json(res,200,{users});
 }
 if(path==='/api/admin/suspend'&&method==='POST'){
  if(!u.is_admin)return json(res,403,{error:'Acesso restrito ao administrador'});
  const b=await body(req),alvo=db.prepare('SELECT id,is_admin,suspended FROM users WHERE id=?').get(String(b.user_id||''));
  if(!alvo)return json(res,404,{error:'Conta não encontrada'});
  if(alvo.is_admin)return json(res,409,{error:'Não é possível suspender um administrador'});
  const susp=!!b.suspended;
  db.prepare('UPDATE users SET suspended=? WHERE id=?').run(susp?1:0,alvo.id);
  if(susp)db.prepare('DELETE FROM sessions WHERE user_id=?').run(alvo.id);
  security.audit(req,susp?'admin_suspendeu_conta':'admin_reativou_conta',u.email,'alvo:'+String(b.user_id||''));
  return json(res,200,{ok:true,suspended:susp,notice:susp?'Conta suspensa e sessões encerradas.':'Conta reativada.'});
 }
 if(path==='/api/auth/change-password'&&method==='POST'){const b=await body(req),p=String(b.password||''),atual=String(b.current||'');if(p.length<12||p.length>256)return json(res,400,{error:'A nova senha deve ter entre 12 e 256 caracteres.'});const row=db.prepare('SELECT password_hash FROM users WHERE id=?').get(u.id);if(!check(atual,row.password_hash))return json(res,400,{error:'Senha atual incorreta'});db.prepare('UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?').run(hash(p),u.id);const t=cookieOf(req,'session');db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(u.id,t?sha(t):'');security.audit(req,'troca_senha',u.email);return json(res,200,{ok:true,notice:'Senha atualizada. As outras sessões foram encerradas.'})}
 if(path==='/api/products'&&method==='GET')return json(res,200,{products:db.prepare('SELECT p.*,(SELECT COUNT(*) FROM product_courses pc WHERE pc.product_id=p.id) AS cursos_vinculados,(SELECT COUNT(*) FROM offer_courses oc JOIN product_offers o ON o.id=oc.offer_id WHERE o.product_id=p.id) AS ofertas_com_curso FROM products p WHERE p.owner_id=? ORDER BY p.created_at DESC').all(u.id)});
 if(path.startsWith('/api/products/')&&method==='PATCH'){
  const prodId=path.split('/')[3],prod=db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(prodId,u.id);
  if(!prod)return json(res,404,{error:'Produto não encontrado'});
  const b=await body(req),title=String(b.title??prod.title).trim().slice(0,120),desc=String(b.description??prod.description).trim().slice(0,1000),price=b.price===undefined?prod.price_cents:Math.round(Number(b.price)*100),pct=b.affiliate_pct===undefined||b.affiliate_pct===null||b.affiliate_pct===''?prod.affiliate_pct:Number(b.affiliate_pct);
  const dur=b.duration_days===undefined?prod.duration_days:(b.duration_days===null||b.duration_days===''?null:Number(b.duration_days));
  const methods=Array.isArray(b.pay_methods)?b.pay_methods.filter(x=>['cartao','pix','boleto'].includes(x)):null;
  if(b.pay_methods!==undefined&&(!methods||!methods.length))return json(res,400,{error:'Selecione ao menos uma forma de pagamento'});
  const payMethods=methods?JSON.stringify(methods):prod.pay_methods;
  const rep=b.repeat_email===undefined?prod.repeat_email:(b.repeat_email?1:0);
  const colEnd=b.collect_address===undefined?prod.collect_address:(b.collect_address?1:0);
  const colIg=b.collect_instagram===undefined?prod.collect_instagram:(b.collect_instagram?1:0);
  const descr=b.statement_descriptor===undefined?(prod.statement_descriptor||''):String(b.statement_descriptor||'').trim().slice(0,22);
  if(title.length<3||!Number.isSafeInteger(price)||price<100||price>1e8||!Number.isInteger(pct)||pct<0||pct>80)return json(res,400,{error:'Produto: título, preço >= R$1 e comissão opcional de 0–80%'});
  if(dur!==null&&![30,60,90,180,365].includes(dur))return json(res,400,{error:'Duração inválida: use vitalício, 30, 60, 90, 180 ou 365 dias'});
  db.prepare('UPDATE products SET title=?,description=?,price_cents=?,affiliate_pct=?,duration_days=?,pay_methods=?,repeat_email=?,collect_address=?,collect_instagram=?,statement_descriptor=? WHERE id=?').run(title,desc,price,pct,dur,payMethods,rep,colEnd,colIg,descr,prodId);
  return json(res,200,{ok:true,notice:'Produto atualizado'});
 }
 if(path==='/api/products'&&method==='POST'){const b=await body(req),title=String(b.title||'').trim().slice(0,120),desc=String(b.description||'').trim().slice(0,1000),price=Math.round(Number(b.price)*100),pct=b.affiliate_pct===undefined||b.affiliate_pct===null||b.affiliate_pct===''?0:Number(b.affiliate_pct);const dur=b.duration_days===undefined||b.duration_days===null||b.duration_days===''?null:Number(b.duration_days);if(title.length<3||!Number.isSafeInteger(price)||price<100||price>1e8||!Number.isInteger(pct)||pct<0||pct>80)return json(res,400,{error:'Produto: título, preço >= R$1 e comissão opcional de 0–80%'});if(dur!==null&&![30,60,90,180,365].includes(dur))return json(res,400,{error:'Duração inválida: use vitalício, 30, 60, 90, 180 ou 365 dias'});const id=uid(),slug=pathify(title)+'-'+id.slice(0,6);db.prepare('INSERT INTO products(id,owner_id,title,description,slug,price_cents,affiliate_pct,duration_days) VALUES(?,?,?,?,?,?,?,?)').run(id,u.id,title,desc,slug,price,pct,dur);return json(res,201,{id,slug})}
 if(path==='/api/affiliate-links'&&method==='GET')return json(res,200,{links:db.prepare('SELECT l.code,l.status,p.title,p.slug,p.price_cents FROM affiliate_links l JOIN products p ON p.id=l.product_id WHERE l.affiliate_id=?').all(u.id)});
 if(path==='/api/affiliate-links'&&method==='POST'){const b=await body(req),p=db.prepare('SELECT * FROM products WHERE id=?').get(String(b.product_id||''));if(!p)return json(res,404,{error:'Produto inválido'});if(p.owner_id===u.id)return json(res,400,{error:'Você não pode se afiliar ao próprio produto'});if(p.affiliate_mode==='fechado')return json(res,403,{error:'Afiliação fechada: só por convite do produtor'});let l=db.prepare('SELECT code,status FROM affiliate_links WHERE product_id=? AND affiliate_id=?').get(p.id,u.id);if(!l){l={code:uid().slice(0,10),status:p.affiliate_mode==='aprovacao'?'pendente':'aprovado'};db.prepare('INSERT INTO affiliate_links(id,product_id,affiliate_id,code,status) VALUES(?,?,?,?,?)').run(uid(),p.id,u.id,l.code,l.status)}return json(res,200,{code:l.code,slug:p.slug,status:l.status,notice:l.status==='pendente'?'Afiliação criada e aguardando aprovação do produtor.':undefined})}
 if(path==='/api/orders'&&method==='GET')return json(res,200,{orders:db.prepare('SELECT o.*,p.title,p.owner_id FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? OR o.affiliate_id=? ORDER BY o.created_at DESC').all(u.id,u.id)});
 if(path==='/api/dashboard'&&method==='GET'){const stats=db.prepare('SELECT COUNT(*) qty,COALESCE(SUM(o.amount_cents),0) gross,COALESCE(SUM(o.producer_net_cents),0) net,COALESCE(SUM(o.platform_fee_cents),0) platform_fee FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=?').get(u.id);const affiliate=db.prepare('SELECT COUNT(*) qty,COALESCE(SUM(affiliate_fee_cents),0) earnings FROM orders WHERE affiliate_id=?').get(u.id);const products=db.prepare('SELECT COUNT(*) total FROM products WHERE owner_id=?').get(u.id).total;return json(res,200,{stats,affiliate,products})}
 return json(res,404,{error:'Rota não encontrada'});
}
const alunoHandler=setupAluno(db,{uid,hash,check,auth,json,body,email,validEmail,limit:(...a)=>security.limit(...a),limitKey:(...a)=>security.limitKey(...a),entitlements});
const afiliadosHandler=setupAfiliados(db,{json,body});
const painelHandler=setupPainel(db,{json,body,entitlements});
const posvendaHandler=setupPosVenda(db,{json,body,registrarEmails:checkout2.registrarEmails,dispatch:(...a)=>integracoes.dispatch(...a)});
const recuperacao=setupRecuperacao(db,{json,body,limit:(...a)=>security.limit(...a),dispatch:(...a)=>integracoes.dispatch(...a),mailer});
const integracoes=setupIntegracoes(db,{json,body,limit:(...a)=>security.limit(...a)});
const membrosHandler=setupMembros(db,{uid,json,body,limit:(...a)=>security.limit(...a)});
const gruposHandler=setupGrupos(db,{uid,json,body});
const financeiroHandler=setupFinanceiro(db,{uid,json,body,limit:(...a)=>security.limit(...a)});
financeiroRef=financeiroHandler;
const colaboradoresHandler=setupColaboradores(db,{uid,json,body});
const imagensHandler=setupImagens(db,{dir:join(dataDir,'images'),json,limit:(...a)=>security.limit(...a)});
const marcaHandler=setupMarca(db,{dir:join(dataDir,'brand'),json});
const handler=async(req,res)=>{try{restoreSession(req);renovarSessao(req,res);security.secureHeaders(res);const url=new URL(req.url,'http://localhost'),path=url.pathname;if(path!=='/api/webhooks/asaas/sandbox'&&!security.sameOrigin(req))return json(res,403,{error:'Origem não autorizada'});if(!['GET','HEAD','OPTIONS'].includes(req.method)&&path!=='/api/webhooks/asaas/sandbox'&&security.limit(req,'writes',200,60000))return json(res,429,{error:'Muitas solicitações. Tente mais tarde.'});if(path==='/api/auth/forgot-password'||path==='/api/auth/reset-password')return await security.resetHandler(req,res,path,{hashPassword:hash});if(path==='/api/auth/sessions'||path==='/api/auth/revoke-sessions')return await security.sessionsHandler(req,res,path,user(req));if(path==='/api/analytics/trends')return trendsHandler(req,res,url,user(req));if(path==='/api/learning/playback-event')return await telemetryHandler(req,res,user(req));if(path==='/api/analytics/education')return await analyticsHandler(req,res,path,url,user(req));if(path==='/api/analytics/overview')return overviewHandler(req,res,user(req));if(path.startsWith('/api/learning/')||path==='/api/reports/sales')return await learningHandler(req,res,path,url,user(req));if(path==='/api/feedback')return await feedbackHandler(req,res,user(req));if(path.startsWith('/api/payments/cielo/'))return await cielo.handle(req,res,path,user(req));if(path.startsWith('/api/payments/sandbox/')||path==='/api/webhooks/asaas/sandbox')return await asaas.handle(req,res,path,user(req));if(path==='/api/product-courses'||path==='/api/courses'||path.startsWith('/api/courses/')||path.startsWith('/api/modules/')||path.startsWith('/api/lessons/')||path.startsWith('/media/capa/'))return await courseHandler(req,res,path,user(req));if(path.startsWith('/media/img/'))return await imagensHandler(req,res,path,null);if(path.startsWith('/media/brand/')||path==='/api/marca-curso'||path.startsWith('/api/painel/marca'))return await marcaHandler(req,res,path,user(req));if(path.startsWith('/api/'))return await api(req,res,path,url);if(req.method!=='GET')return json(res,405,{error:'Método inválido'});if(/^\/fonts\/[a-z0-9-]+\.woff2$/.test(path)){res.writeHead(200,{'Content-Type':'font/woff2','Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(join(root,'public',path.slice(1))))}if(path==='/manifest.webmanifest'){res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(join(root,'public','manifest.webmanifest')))}
if(/^\/icon-(192|512)\.png$/.test(path)){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(join(root,'public',path.slice(1))))}
if(/^\/kiwify-[a-z0-9-]+\.jpg$/.test(path)){res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(join(root,'public',path.slice(1))))}
const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/vitrine.html':'vitrine.html','/aluno.html':'aluno.html','/imagens.html':'imagens.html','/painel.html':'painel.html','/painel.js':'painel.js','/imagens.js':'imagens.js','/aluno.js':'aluno.js','/vitrine.js':'vitrine.js','/vitrine.css':'vitrine.css','/courses.html':'courses.html','/courses.js':'courses.js','/student.html':'student.html','/student.js':'student.js','/payments.html':'payments.html','/payments.js':'payments.js','/help.html':'help.html','/help.js':'help.js','/students.html':'students.html','/students.js':'students.js','/reports.html':'reports.html','/reports.js':'reports.js','/analytics.html':'analytics.html','/analytics.js':'analytics.js','/metricas.html':'metricas.html','/metricas.js':'metricas.js','/trends.js':'trends.js','/admin.html':'admin.html','/admin.js':'admin.js','/marca.html':'marca.html','/marca.js':'marca.js','/tema.js':'tema.js','/reset.html':'reset.html','/reset.js':'reset.js','/obrigado.html':'obrigado.html','/obrigado.js':'obrigado.js','/pixels.js':'pixels.js','/publicar.html':'publicar.html','/publicar.js':'publicar.js'};const file=files[path];if(!file)return json(res,404,{error:'Página não encontrada'});const type=file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html';res.writeHead(200,{'Content-Type':type+'; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' https://connect.facebook.net https://www.googletagmanager.com https://analytics.tiktok.com https://s.pinimg.com https://cdn.taboola.com https://amplify.outbrain.com https://s21.defalendar.com; connect-src 'self' https://www.facebook.com https://www.google-analytics.com https://analytics.tiktok.com https://ct.pinterest.com https://trc.taboola.com https://amplify.outbrain.com; img-src 'self' data: https://www.facebook.com https://ct.pinterest.com https://amplify.outbrain.com; style-src 'self' 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none"});res.end(readFileSync(join(root,'public',file)))}catch(e){console.error(e);if(!res.headersSent)json(res,['JSON inválido','Excesso de dados','Payload excessivo','Requisição muito grande'].includes(e.message)?400:500,{error:['JSON inválido','Excesso de dados','Payload excessivo','Requisição muito grande'].includes(e.message)?'Requisição inválida ou muito grande':'Erro interno'})}};
const server=http.createServer(handler);
export default handler;
if(!process.env.VERCEL)server.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Plataforma rodando em http://localhost:'+(process.env.PORT||3000)));
