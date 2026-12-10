// Telas do produtor: cupons, ofertas, order bumps, assinaturas, relatórios, textos do checkout e e-mails simulados.
import {randomBytes} from 'node:crypto';
const uid=()=>randomBytes(12).toString('hex');
const addCol=(db,t,c,def)=>{if(!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t))return;if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
const imgOk=v=>/^\/[A-Za-z0-9\-._\/%]{1,300}$/.test(v);
export function validarComponentes(c){
    if(c===null||typeof c!=='object'||Array.isArray(c))return{error:'Componentes inválidos'};
    const out={};
    if('garantia_dias' in c){const n=Number(c.garantia_dias);if(!Number.isInteger(n)||n<0||n>365)return{error:'Garantia: 0 a 365 dias (0 = ocultar)'};out.garantia_dias=n}
    if('selo_seguro' in c)out.selo_seguro=!!c.selo_seguro;
    if('contagem_minutos' in c){const n=Number(c.contagem_minutos);if(!Number.isInteger(n)||n<0||n>1440)return{error:'Contagem regressiva: 0 a 1440 minutos (0 = ocultar)'};out.contagem_minutos=n}
    if('cor_destaque' in c){const v=String(c.cor_destaque||'');if(v&&!/^#[0-9a-fA-F]{6}$/.test(v))return{error:'Cor deve ser hexadecimal (#RRGGBB)'};out.cor_destaque=v}
    if('depoimentos' in c){if(!Array.isArray(c.depoimentos)||c.depoimentos.length>5)return{error:'Até 5 depoimentos'};out.depoimentos=c.depoimentos.map(d=>({nome:String(d&&d.nome||'').trim().slice(0,80),texto:String(d&&d.texto||'').trim().slice(0,400)})).filter(d=>d.nome&&d.texto)}
    if('faq' in c){if(!Array.isArray(c.faq)||c.faq.length>10)return{error:'Até 10 perguntas'};out.faq=c.faq.map(f=>({pergunta:String(f&&f.pergunta||'').trim().slice(0,160),resposta:String(f&&f.resposta||'').trim().slice(0,600)})).filter(f=>f.pergunta&&f.resposta)}
    return{value:out}
   }
export function setupPainel(db,{json,body,entitlements}){
 addCol(db,'product_offers','image_url','TEXT');
 addCol(db,'products','checkout_title','TEXT');addCol(db,'products','checkout_message','TEXT');addCol(db,'products','checkout_button','TEXT');addCol(db,'products','thank_you','TEXT');
 addCol(db,'products','checkout_components','TEXT NOT NULL DEFAULT "{}"');
 addCol(db,'products','email_language','TEXT NOT NULL DEFAULT "pt-BR"');addCol(db,'products','email_category','TEXT NOT NULL DEFAULT "padrao"');
 addCol(db,'product_coupons','starts_at','TEXT');addCol(db,'product_coupons','ends_at','TEXT');addCol(db,'product_coupons','max_uses','INTEGER');addCol(db,'product_coupons','uses_count','INTEGER NOT NULL DEFAULT 0');
 db.exec('CREATE TABLE IF NOT EXISTS coupon_offers(coupon_id TEXT NOT NULL,offer_id TEXT NOT NULL,PRIMARY KEY(coupon_id,offer_id))');
 db.exec("CREATE TABLE IF NOT EXISTS funnel_steps(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),kind TEXT NOT NULL CHECK(kind IN('upsell','downsell')),target_product_id TEXT NOT NULL REFERENCES products(id),offer_id TEXT,discount_pct INTEGER NOT NULL DEFAULT 0,accept_text TEXT,decline_text TEXT,position INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(product_id,position))");
 db.exec("CREATE TABLE IF NOT EXISTS checkout_versions(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),name TEXT NOT NULL,config TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,is_default INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'draft',published_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const dono=(pid,u)=>db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(String(pid||''),u.id);
 return async function painel(req,res,path,me){
  if(!me)return json(res,401,{error:'Login necessário'});
  const m=req.method,url=new URL(req.url,'http://x'),parts=path.split('/').filter(Boolean),rec=parts[2],id=parts[3];
  if(rec==='cupons'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{cupons:db.prepare('SELECT id,code,percent_off,active,starts_at,ends_at,max_uses,uses_count FROM product_coupons WHERE product_id=? ORDER BY code').all(p.id).map(c=>({...c,offer_ids:db.prepare('SELECT offer_id FROM coupon_offers WHERE coupon_id=?').all(c.id).map(r=>r.offer_id)}))})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const code=String(b.code||'').trim().toUpperCase(),pct=Number(b.percent_off);if(!/^[A-Z0-9_-]{3,40}$/.test(code)||!Number.isInteger(pct)||pct<1||pct>90)return json(res,400,{error:'Código (3 a 40 letras/números) e desconto de 1 a 90%'});if(db.prepare('SELECT COUNT(*) n FROM product_coupons WHERE product_id=?').get(p.id).n>=50)return json(res,400,{error:'Limite de 50 cupons'});
    const dataOk=s=>/^\d{4}-\d{2}-\d{2}$/.test(s);
    const starts=b.starts_at?String(b.starts_at):'',ends=b.ends_at?String(b.ends_at):'';
    if(starts&&!dataOk(starts)||ends&&!dataOk(ends))return json(res,400,{error:'Vigência: use datas no formato AAAA-MM-DD'});
    if(starts&&ends&&ends<starts)return json(res,400,{error:'Vigência: o fim deve ser depois do início'});
    // Datas civis em America/Sao_Paulo: início 00:00, fim 23:59:59.
    const st=starts?starts+'T00:00:00-03:00':null,en=ends?ends+'T23:59:59-03:00':null;
    const maxU=b.max_uses===undefined||b.max_uses===null||b.max_uses===''?null:Number(b.max_uses);
    if(maxU!==null&&(!Number.isInteger(maxU)||maxU<1))return json(res,400,{error:'Limite de usos deve ser um inteiro positivo (ou vazio para ilimitado)'});
    const ofertas=Array.isArray(b.offer_ids)?b.offer_ids.map(String):[];
    if(ofertas.length){const validas=new Set(db.prepare('SELECT id FROM product_offers WHERE product_id=?').all(p.id).map(r=>r.id));if(!ofertas.every(o=>validas.has(o)))return json(res,400,{error:'Oferta inválida para este produto'})}
    const cid=uid();
    try{db.prepare('INSERT INTO product_coupons(id,product_id,code,percent_off,active,starts_at,ends_at,max_uses) VALUES(?,?,?,?,1,?,?,?)').run(cid,p.id,code,pct,st,en,maxU)}catch{return json(res,409,{error:'Código já existe neste produto'})}
    const ins=db.prepare('INSERT INTO coupon_offers(coupon_id,offer_id) VALUES(?,?)');for(const o of ofertas)ins.run(cid,o);
    return json(res,201,{ok:true})}
   const c=id&&db.prepare('SELECT c.* FROM product_coupons c JOIN products p ON p.id=c.product_id WHERE c.id=? AND p.owner_id=?').get(id,me.id);if(!c)return json(res,404,{error:'Cupom não encontrado'});
   if(m==='POST'&&parts[4]==='ativo'){const b=await body(req);db.prepare('UPDATE product_coupons SET active=? WHERE id=?').run(b.active?1:0,c.id);return json(res,200,{ok:true})}
   if(m==='DELETE'){db.prepare('DELETE FROM coupon_offers WHERE coupon_id=?').run(c.id);db.prepare('DELETE FROM product_coupons WHERE id=?').run(c.id);return json(res,200,{ok:true})}
  }
  if(rec==='ofertas'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{ofertas:db.prepare('SELECT id,name,price_cents,billing,image_url,commission_pct FROM product_offers WHERE product_id=? ORDER BY position').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const name=String(b.name||'').trim().slice(0,60),price=Math.round(Number(b.price)*100),img=String(b.image_url||'').trim();if(name.length<2||!Number.isSafeInteger(price)||price<100||price>1e8||!['unico','mensal','anual'].includes(b.billing))return json(res,400,{error:'Nome, preço (mínimo R$ 1) e cobrança (unico, mensal ou anual)'});if(img&&!imgOk(img))return json(res,400,{error:'Imagem deve ser um caminho local (ex.: /media/img/arquivo.jpg), enviado na página Imagens'});const n=db.prepare('SELECT COUNT(*) n FROM product_offers WHERE product_id=?').get(p.id).n;if(n>=20)return json(res,400,{error:'Limite de 20 ofertas'});db.prepare('INSERT INTO product_offers(id,product_id,name,price_cents,billing,position,image_url) VALUES(?,?,?,?,?,?,?)').run(uid(),p.id,name,price,b.billing,n,img||null);return json(res,201,{ok:true})}
   const o=id&&db.prepare('SELECT o.* FROM product_offers o JOIN products p ON p.id=o.product_id WHERE o.id=? AND p.owner_id=?').get(id,me.id);if(!o)return json(res,404,{error:'Oferta não encontrada'});
   if(m==='PATCH'&&id){const b=await body(req),name=String(b.name??o.name).trim().slice(0,60),price=b.price===undefined?o.price_cents:Math.round(Number(b.price)*100),billing=b.billing??o.billing;if(name.length<2||!Number.isSafeInteger(price)||price<100||price>1e8||!['unico','mensal','anual'].includes(billing))return json(res,400,{error:'Nome, preço (mínimo R$ 1) e cobrança (unico, mensal ou anual)'});db.prepare('UPDATE product_offers SET name=?,price_cents=?,billing=? WHERE id=?').run(name,price,billing,o.id);return json(res,200,{ok:true})}
   if(m==='POST'&&parts[4]==='imagem'){const b=await body(req),img=String(b.image_url||'').trim();if(img&&!imgOk(img))return json(res,400,{error:'Imagem deve ser um caminho local (ex.: /media/img/arquivo.jpg)'});db.prepare('UPDATE product_offers SET image_url=? WHERE id=?').run(img||null,o.id);return json(res,200,{ok:true})}
   if(m==='DELETE'){db.prepare('DELETE FROM product_offers WHERE id=?').run(o.id);return json(res,200,{ok:true})}
  }
  if(rec==='bumps'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{bumps:db.prepare('SELECT pb.bump_product_id id,bp.title,bp.price_cents,bp.image_url,pb.offer_id,pb.custom_title,pb.description,pb.cta,pb.show_image,pb.position,(SELECT name FROM product_offers o WHERE o.id=pb.offer_id) offer_name,(SELECT price_cents FROM product_offers o WHERE o.id=pb.offer_id) offer_price FROM product_bumps pb JOIN products bp ON bp.id=pb.bump_product_id WHERE pb.product_id=? ORDER BY pb.position').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me),bp=dono(b.bump_product_id,me);if(!p||!bp||p.id===bp.id)return json(res,400,{error:'Escolha dois produtos seus e diferentes'});if(db.prepare('SELECT COUNT(*) n FROM product_bumps WHERE product_id=?').get(p.id).n>=5)return json(res,400,{error:'Limite de 5 order bumps'});
    const offId=b.offer_id?String(b.offer_id):null;
    if(offId&&!db.prepare('SELECT id FROM product_offers WHERE id=? AND product_id=?').get(offId,bp.id))return json(res,400,{error:'Oferta não pertence ao produto adicional'});
    const ctitle=String(b.custom_title||'').trim().slice(0,80),descr=String(b.description||'').trim().slice(0,300),cta=String(b.cta||'').trim().slice(0,80);
    const pos=db.prepare('SELECT COALESCE(MAX(position),-1)+1 n FROM product_bumps WHERE product_id=?').get(p.id).n;
    try{db.prepare('INSERT INTO product_bumps(product_id,bump_product_id,offer_id,custom_title,description,cta,show_image,position) VALUES(?,?,?,?,?,?,?,?)').run(p.id,bp.id,offId,ctitle||null,descr||null,cta||null,b.show_image?1:0,pos)}catch{return json(res,409,{error:'Este produto já é um adicional deste produto'})}
    return json(res,201,{ok:true})}
   if(m==='DELETE'&&id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});db.prepare('DELETE FROM product_bumps WHERE product_id=? AND bump_product_id=?').run(p.id,id);return json(res,200,{ok:true})}
  }
  // B9 — versões nomeadas do checkout: criar a partir da config atual, publicar (uma
  // padrão por produto) e vincular por link (?ck=<id>). Publicar NUNCA apaga a versão
  // anterior: config inválida é recusada e o ponteiro padrão só anda com versão válida.
  const configAtual=p=>({checkout_title:p.checkout_title||null,checkout_message:p.checkout_message||null,checkout_button:p.checkout_button||null,components:JSON.parse(p.checkout_components||'{}')});
  const validarConfig=cfg=>{
   if(cfg===null||typeof cfg!=='object'||Array.isArray(cfg))return{error:'Configuração inválida'};
   const out={};
   for(const k of['checkout_title','checkout_message','checkout_button'])if(cfg[k]!=null){const v=String(cfg[k]).trim();const lim={checkout_title:120,checkout_message:600,checkout_button:60}[k];if(v.length>lim)return{error:k+': texto muito longo'};out[k]=v||null}
   const r=validarComponentes(cfg.components||{});if(r.error)return r;out.components=r.value;
   return{value:out};
  };
  if(rec==='checkouts'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{versions:db.prepare('SELECT id,name,revision,is_default,status,published_at,created_at FROM checkout_versions WHERE product_id=? ORDER BY created_at DESC').all(p.id),atual:configAtual(p)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const name=String(b.name||'').trim().slice(0,80);if(name.length<2)return json(res,400,{error:'Nome da versão obrigatório'});if(db.prepare('SELECT COUNT(*) n FROM checkout_versions WHERE product_id=?').get(p.id).n>=20)return json(res,400,{error:'Limite de 20 versões por produto'});
    const r=validarConfig(b.config||configAtual(p));if(r.error)return json(res,400,{error:r.error});
    const rev=db.prepare('SELECT COALESCE(MAX(revision),0)+1 n FROM checkout_versions WHERE product_id=?').get(p.id).n;
    const vid=uid();db.prepare('INSERT INTO checkout_versions(id,product_id,name,config,revision) VALUES(?,?,?,?,?)').run(vid,p.id,name,JSON.stringify(r.value),rev);
    return json(res,201,{id:vid,revision:rev,preview:'/?checkout='+p.slug+'&ck='+vid})}
   if(m==='POST'&&id&&parts[4]==='publicar'){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const v=db.prepare('SELECT * FROM checkout_versions WHERE id=? AND product_id=?').get(id,p.id);if(!v)return json(res,404,{error:'Versão não encontrada'});
    let cfg;try{cfg=JSON.parse(v.config)}catch{return json(res,400,{error:'Versão corrompida'})}
    const r=validarConfig(cfg);if(r.error)return json(res,400,{error:'Versão inválida, a padrão atual foi preservada: '+r.error});
    db.exec('BEGIN IMMEDIATE');try{db.prepare('UPDATE checkout_versions SET is_default=0 WHERE product_id=?').run(p.id);db.prepare("UPDATE checkout_versions SET is_default=1,status='published',published_at=datetime('now') WHERE id=?").run(v.id);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
    return json(res,200,{ok:true,link:'/?checkout='+p.slug+'&ck='+v.id})}
   if(m==='DELETE'&&id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const v=db.prepare('SELECT * FROM checkout_versions WHERE id=? AND product_id=?').get(id,p.id);if(!v)return json(res,404,{error:'Versão não encontrada'});if(v.is_default)return json(res,409,{error:'A versão padrão não pode ser excluída: publique outra antes'});db.prepare('DELETE FROM checkout_versions WHERE id=?').run(v.id);return json(res,200,{ok:true})}
  }
  if(rec==='grants'){
   if(!entitlements)return json(res,500,{error:'Módulo de concessões indisponível'});
   const cursoDono=cid=>db.prepare('SELECT * FROM courses WHERE id=? AND owner_id=?').get(String(cid||''),me.id);
   if(m==='GET'){const c=cursoDono(url.searchParams.get('course_id'));if(!c)return json(res,403,{error:'Curso não encontrado ou sem permissão'});return json(res,200,{grants:db.prepare("SELECT g.user_id,u.name,u.email,g.source,g.source_id,COALESCE(g.state,'active') state,g.valid_until,g.state_reason,g.state_actor,g.created_at,g.updated_at FROM enrollment_grants g JOIN users u ON u.id=g.user_id WHERE g.course_id=? ORDER BY g.created_at DESC LIMIT 500").all(c.id)})}
   if(m==='POST'&&!id){const b=await body(req),c=cursoDono(b.course_id);if(!c)return json(res,403,{error:'Curso não encontrado ou sem permissão'});const mail=String(b.email||'').trim().toLowerCase(),src=b.source==='scholarship'?'scholarship':'manual';
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail))return json(res,400,{error:'E-mail inválido'});
    const st=db.prepare('SELECT id FROM users WHERE email=?').get(mail);if(!st)return json(res,404,{error:'Aluno precisa ter conta na plataforma (use o convite do curso para criar)'});
    let vu=null;if(b.valid_until){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(b.valid_until)))return json(res,400,{error:'Vigência: use AAAA-MM-DD'});vu=String(b.valid_until)+' 23:59:59'}
    db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(c.id,st.id);
    db.prepare('UPDATE enrollments SET expires_at=? WHERE course_id=? AND user_id=?').run(vu,c.id,st.id);
    db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(c.id,st.id,src,me.id);
    db.prepare("UPDATE enrollment_grants SET state='active',valid_until=?,state_actor=?,updated_at=datetime('now') WHERE course_id=? AND user_id=? AND source=? AND source_id=?").run(vu,me.id,c.id,st.id,src,me.id);
    return json(res,201,{ok:true,notice:src==='scholarship'?'Bolsa integral concedida (sem cobrança)':'Acesso manual concedido'})}
   if(m==='POST'&&id==='estado'){const b=await body(req),c=cursoDono(b.course_id);if(!c)return json(res,403,{error:'Curso não encontrado ou sem permissão'});
    try{const r=entitlements.mudarEstadoGrant(c.id,String(b.user_id||''),String(b.source||''),String(b.source_id||''),String(b.state||''),{actor:me.email||me.id,reason:b.reason,validUntil:b.valid_until?String(b.valid_until)+' 23:59:59':null});return json(res,200,r)}
    catch(e){return json(res,400,{error:e.message})}}
  }
  if(rec==='funil'){
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{steps:db.prepare('SELECT fs.id,fs.kind,fs.target_product_id,fs.offer_id,fs.discount_pct,fs.accept_text,fs.decline_text,fs.position,t.title target_title,t.price_cents target_price,(SELECT name FROM product_offers o WHERE o.id=fs.offer_id) offer_name,(SELECT price_cents FROM product_offers o WHERE o.id=fs.offer_id) offer_price FROM funnel_steps fs JOIN products t ON t.id=fs.target_product_id WHERE fs.product_id=? ORDER BY fs.position').all(p.id)})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me),t=dono(b.target_product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});if(!t||t.id===p.id)return json(res,400,{error:'Escolha outro produto seu como destino do passo'});const kind=b.kind==='downsell'?'downsell':'upsell';if(db.prepare('SELECT COUNT(*) n FROM funnel_steps WHERE product_id=?').get(p.id).n>=10)return json(res,400,{error:'Limite de 10 passos no funil'});
    const disc=Number(b.discount_pct||0);if(!Number.isInteger(disc)||disc<0||disc>90)return json(res,400,{error:'Desconto do passo: 0 a 90%'});
    const offId=b.offer_id?String(b.offer_id):null;
    if(offId&&!db.prepare('SELECT id FROM product_offers WHERE id=? AND product_id=?').get(offId,t.id))return json(res,400,{error:'Oferta não pertence ao produto de destino'});
    const at=String(b.accept_text||'').trim().slice(0,120),dt=String(b.decline_text||'').trim().slice(0,120);
    const pos=db.prepare('SELECT COALESCE(MAX(position),-1)+1 n FROM funnel_steps WHERE product_id=?').get(p.id).n;
    db.prepare('INSERT INTO funnel_steps(id,product_id,kind,target_product_id,offer_id,discount_pct,accept_text,decline_text,position) VALUES(?,?,?,?,?,?,?,?,?)').run(uid(),p.id,kind,t.id,offId,disc,at||null,dt||null,pos);
    return json(res,201,{ok:true})}
   if(m==='DELETE'&&id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});db.prepare('DELETE FROM funnel_steps WHERE product_id=? AND id=?').run(p.id,id);return json(res,200,{ok:true})}
  }
  if(rec==='config'){
   const CAMPOS={checkout_title:120,checkout_message:600,checkout_button:60,thank_you:600,producer_display_name:120,upsell_accept_text:120,upsell_decline_text:120};
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{config:{checkout_title:p.checkout_title,checkout_message:p.checkout_message,checkout_button:p.checkout_button,thank_you:p.thank_you,email_language:p.email_language,email_category:p.email_category,support_email:p.support_email,sales_page:p.sales_page,components:JSON.parse(p.checkout_components||'{}'),producer_display_name:p.producer_display_name,upsell_product_id:p.upsell_product_id,upsell_discount_pct:p.upsell_discount_pct,upsell_accept_text:p.upsell_accept_text,upsell_decline_text:p.upsell_decline_text}})}
   if(m==='POST'){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const sets=[],vals=[],t=(v,max)=>String(v||'').trim().slice(0,max)||null;
    for(const k of Object.keys(CAMPOS))if(k in b){sets.push(k+'=?');vals.push(t(b[k],CAMPOS[k]))}
    if('email_language' in b){sets.push('email_language=?');vals.push(['pt-BR','en-US','es-ES'].includes(b.email_language)?b.email_language:'pt-BR')}
    if('email_category' in b){sets.push('email_category=?');vals.push(String(b.email_category||'padrao').trim().toLowerCase().slice(0,40)||'padrao')}
    if('support_email' in b){const v=t(b.support_email,200);if(v&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return json(res,400,{error:'E-mail de suporte inválido'});sets.push('support_email=?');vals.push(v)}
    if('sales_page' in b){const v=t(b.sales_page,300);if(v&&!/^https:\/\/[\w.-]+\.[a-z]{2,}([/?#][^\s]*)?$/i.test(v))return json(res,400,{error:'Página de vendas deve ser uma URL https:// válida'});sets.push('sales_page=?');vals.push(v)}
    if('upsell_product_id' in b){const v=String(b.upsell_product_id||'').trim();if(v){const up=dono(v,me);if(!up||up.id===p.id)return json(res,400,{error:'Upsell deve ser outro produto seu'})}sets.push('upsell_product_id=?');vals.push(v||null)}
    if('components' in b){const r=validarComponentes(b.components);if(r.error)return json(res,400,{error:r.error});sets.push('checkout_components=?');vals.push(JSON.stringify(r.value))}
    if('upsell_discount_pct' in b){const n=Number(b.upsell_discount_pct);if(!Number.isInteger(n)||n<0||n>90)return json(res,400,{error:'Desconto do upsell: 0 a 90%'});sets.push('upsell_discount_pct=?');vals.push(n)}
    if(!sets.length)return json(res,400,{error:'Nenhuma configuração para salvar'});
    db.prepare('UPDATE products SET '+sets.join(',')+' WHERE id=?').run(...vals,p.id);return json(res,200,{ok:true})}
  }
  if(rec==='pixels'){
   const PROV=['facebook','google_ads','google_analytics','taboola','outbrain','tiktok','pinterest','kwai'];
   if(m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{pixels:db.prepare('SELECT id,provider,pixel_id,domain,fire_on_pix,fire_on_boleto FROM product_pixels WHERE product_id=? ORDER BY provider').all(p.id),provedores:PROV})}
   if(m==='POST'&&!id){const b=await body(req),p=dono(b.product_id,me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});const prov=String(b.provider||''),pix=String(b.pixel_id||'').trim().slice(0,80),dom=String(b.domain||'').trim().slice(0,200)||null;if(!PROV.includes(prov)||!pix)return json(res,400,{error:'Provedor inválido ou Pixel ID vazio'});db.prepare('INSERT INTO product_pixels(id,product_id,provider,pixel_id,domain,fire_on_pix,fire_on_boleto) VALUES(?,?,?,?,?,?,?) ON CONFLICT(product_id,provider) DO UPDATE SET pixel_id=excluded.pixel_id,domain=excluded.domain,fire_on_pix=excluded.fire_on_pix,fire_on_boleto=excluded.fire_on_boleto').run(uid(),p.id,prov,pix,dom,b.fire_on_pix?1:0,b.fire_on_boleto?1:0);return json(res,200,{ok:true})}
   if(m==='DELETE'&&id){const px=db.prepare('SELECT px.* FROM product_pixels px JOIN products p ON p.id=px.product_id WHERE px.id=? AND p.owner_id=?').get(id,me.id);if(!px)return json(res,404,{error:'Pixel não encontrado'});db.prepare('DELETE FROM product_pixels WHERE id=?').run(px.id);return json(res,200,{ok:true})}
  }
  if(rec==='emails'&&m==='GET'){const p=dono(url.searchParams.get('product_id'),me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});return json(res,200,{emails:db.prepare('SELECT id,recipient,kind,subject,body,language,created_at FROM email_logs WHERE product_id=? ORDER BY created_at DESC LIMIT 100').all(p.id)})}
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
