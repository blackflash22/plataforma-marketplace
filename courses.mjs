import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto';
import {createWriteStream,createReadStream,statSync,mkdirSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {marcaPublica} from './marca.mjs';
import {Transform} from 'node:stream';
const id=()=>randomBytes(12).toString('hex');
const MAX=250*1024*1024;
const types={'video/mp4':'.mp4','video/webm':'.webm'};
// Validação do tipo real do arquivo (magic bytes), além do Content-Type declarado (diretriz: upload).
const magica=(mime,b)=>{
 if(mime==='video/mp4')return b.length>=8&&b.slice(4,8).toString('latin1')==='ftyp';
 if(mime==='video/webm')return b.length>=4&&b.slice(0,4).toString('hex')==='1a45dfa3';
 if(mime==='application/pdf')return b.slice(0,4).toString('latin1')==='%PDF';
 if(mime==='application/zip'||mime==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'||mime==='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')return b.length>=4&&b[0]===0x50&&b[1]===0x4B&&b[2]===3&&b[3]===4;
 if(mime==='image/jpeg')return b[0]===0xFF&&b[1]===0xD8;
 if(mime==='image/png')return b.length>=4&&b.slice(0,4).toString('hex')==='89504e47';
 if(mime==='image/webp')return b.slice(0,4).toString('latin1')==='RIFF'&&b.slice(8,12).toString('latin1')==='WEBP';
 if(mime==='audio/mpeg')return b.slice(0,3).toString('latin1')==='ID3'||(b[0]===0xFF&&(b[1]&0xE0)===0xE0);
 return false;
};
// Stream que conta bytes, impõe o teto e exige magic bytes nos 12 primeiros bytes antes de gravar.
const filtroUpload=(mime,max,rotulo)=>{const st={seen:0};const head=[];let hlen=0,aprovado=false;const tr=new Transform({transform(chunk,enc,cb){
 st.seen+=chunk.length;if(st.seen>max)return cb(Error(rotulo));
 if(!aprovado){head.push(chunk);hlen+=chunk.length;if(hlen>=12){const b=Buffer.concat(head);aprovado=true;if(!magica(mime,b))return cb(Error('O conteúdo do arquivo não corresponde ao tipo informado'));return cb(null,b)}return cb()}
 cb(null,chunk)},flush(cb){if(!aprovado&&!magica(mime,Buffer.concat(head)))return cb(Error('O conteúdo do arquivo não corresponde ao tipo informado'));cb()}});return{st,tr}};
const reply=(res,n,b)=>{res.writeHead(n,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(b))};
const data=req=>new Promise((ok,fail)=>{let s='';req.on('data',c=>{s+=c;if(s.length>16000){fail(Error('Requisição muito grande'));req.destroy()}});req.on('end',()=>{try{ok(JSON.parse(s||'{}'))}catch{fail(Error('JSON inválido'))}});req.on('error',fail)});
export function setupCourses(db,root,opts={}){
 const storage=(process.env.DATA_DIR?join(process.env.DATA_DIR,'videos'):process.env.VERCEL?'/tmp/plataforma-data/videos':join(root,'data','videos'));mkdirSync(storage,{recursive:true});
 const anexos=(process.env.DATA_DIR?join(process.env.DATA_DIR,'anexos'):process.env.VERCEL?'/tmp/plataforma-data/anexos':join(root,'data','anexos'));mkdirSync(anexos,{recursive:true});
 const capas=(process.env.DATA_DIR?join(process.env.DATA_DIR,'capas'):process.env.VERCEL?'/tmp/plataforma-data/capas':join(root,'data','capas'));mkdirSync(capas,{recursive:true});
 try{db.exec('ALTER TABLE lessons ADD COLUMN attachment_file TEXT')}catch{}
 const anexoTipos={'application/pdf':'.pdf','application/zip':'.zip','image/jpeg':'.jpg','image/png':'.png','audio/mpeg':'.mp3','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'.docx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'.xlsx'};
 db.exec('CREATE TABLE IF NOT EXISTS courses (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,description TEXT NOT NULL DEFAULT "",created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec('CREATE TABLE IF NOT EXISTS course_modules (id TEXT PRIMARY KEY,course_id TEXT NOT NULL REFERENCES courses(id),title TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0)');
 db.exec('CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY,module_id TEXT NOT NULL REFERENCES course_modules(id),title TEXT NOT NULL,video_file TEXT,video_mime TEXT,position INTEGER NOT NULL DEFAULT 0)');
 try{db.exec("ALTER TABLE lessons ADD COLUMN status TEXT NOT NULL DEFAULT 'published'")}catch{}
 db.exec('CREATE TABLE IF NOT EXISTS enrollments (course_id TEXT NOT NULL REFERENCES courses(id),user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(course_id,user_id))');
 try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}
 try{db.exec('ALTER TABLE enrollments ADD COLUMN created_at TEXT')}catch{}
 db.exec("UPDATE enrollments SET created_at=CURRENT_TIMESTAMP WHERE created_at IS NULL");
 db.exec("CREATE TRIGGER IF NOT EXISTS enrollments_created_at AFTER INSERT ON enrollments WHEN NEW.created_at IS NULL BEGIN UPDATE enrollments SET created_at=CURRENT_TIMESTAMP WHERE rowid=NEW.rowid; END");
 try{db.exec('ALTER TABLE course_modules ADD COLUMN unlock_days INTEGER NOT NULL DEFAULT 0')}catch{}
 try{db.exec('ALTER TABLE course_modules ADD COLUMN release_at TEXT')}catch{}
 try{db.exec('ALTER TABLE course_modules ADD COLUMN expires_at TEXT')}catch{}
 try{db.exec("ALTER TABLE courses ADD COLUMN timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo'")}catch{}
 // Janela civil no fuso do curso: [liberação 00:00, expiração fim do dia), convertida para UTC.
 const civilParaUtc=(d,tz,fim)=>{
  const alvo=Date.parse(d+(fim?'T23:59:59Z':'T00:00:00Z'));
  const p=new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).formatToParts(new Date(alvo)).reduce((a,x)=>(a[x.type]=x.value,a),{});
  const localComoUtc=Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+(p.hour==='24'?'00':p.hour)+':'+p.minute+':'+p.second+'Z');
  return new Date(alvo-(localComoUtc-alvo)).toISOString().slice(0,19).replace('T',' ');
 };
 const dataOk=s=>/^\d{4}-\d{2}-\d{2}$/.test(s);
 try{db.exec("ALTER TABLE courses ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''")}catch{}
 const ativa="(expires_at IS NULL OR expires_at>datetime('now'))";
 db.exec('INSERT OR IGNORE INTO enrollments(course_id,user_id) SELECT id,owner_id FROM courses');
 const owns=(courseId,userId)=>db.prepare('SELECT * FROM courses WHERE id=? AND owner_id=?').get(courseId,userId);
 const lesson=(lessonId)=>db.prepare('SELECT l.*,m.course_id,c.owner_id FROM lessons l JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=?').get(lessonId);
 // Texto que é instrução de configuração para o produtor (veio da importação), nunca conteúdo de aula.
 const PLACEHOLDER_CFG=/aqui\s+voc[eê]\s+vai\s+colocar|coloque\s+aqui|insira\s+aqui/i;
 const aulaComConteudo=l=>!!(l.video_file||l.youtube_url||l.attachment_file||(l.content_text&&l.content_text.trim()&&!PLACEHOLDER_CFG.test(l.content_text)));
 db.exec('CREATE TABLE IF NOT EXISTS app_settings(k TEXT PRIMARY KEY,v TEXT NOT NULL)');
 if(!db.prepare('SELECT v FROM app_settings WHERE k=?').get('media_secret'))db.prepare('INSERT INTO app_settings(k,v) VALUES(?,?)').run('media_secret',randomBytes(32).toString('hex'));
 const segredo=db.prepare('SELECT v FROM app_settings WHERE k=?').get('media_secret').v;
 const MEDIA_TTL=8*3600; // URLs de mídia expiram em 8h: link copiado para fora da plataforma morre sozinho
 const assina=(lid,uid,exp)=>createHmac('sha256',segredo).update(lid+':'+uid+':'+exp).digest('hex').slice(0,32);
 const midiaUrl=(lid,uid)=>{const exp=Math.floor(Date.now()/1000)+MEDIA_TTL;return '?e='+exp+'&u='+uid+'&s='+assina(lid,uid,exp)};
 const midiaUser=(lid,url)=>{try{const q=new URL(url,'http://x').searchParams;const e=Number(q.get('e')),u=q.get('u')||'',sg=q.get('s')||'';if(!Number.isSafeInteger(e)||e<Math.floor(Date.now()/1000)||!u||!sg)return null;const esp=Buffer.from(assina(lid,u,e)),rec=Buffer.from(sg);return esp.length===rec.length&&timingSafeEqual(esp,rec)?{id:u}:null}catch{return null}};
 const dripBloqueia=(l,userId)=>{if(l.owner_id===userId)return false;const dr=db.prepare('SELECT m.unlock_days dias,m.release_at,m.expires_at,e.created_at base FROM course_modules m JOIN enrollments e ON e.course_id=m.course_id AND e.user_id=? WHERE m.id=?').get(userId,l.module_id);if(!dr)return false;if(dr.dias>0&&dr.base&&db.prepare("SELECT datetime(?, '+'||?||' days')>datetime('now') bloq").get(dr.base,dr.dias).bloq)return true;if(dr.release_at&&db.prepare("SELECT ?>datetime('now') b").get(dr.release_at).b)return true;if(dr.expires_at&&db.prepare("SELECT ?<=datetime('now') b").get(dr.expires_at).b)return true;return false};
 async function handle(req,res,path,user){
  const method=req.method;
  // Capas de curso são públicas (aparecem na vitrine), como as imagens de produto.
  if(path.startsWith('/media/capa/')&&method==='GET'){
   const nome=path.slice('/media/capa/'.length);
   if(!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(nome))return reply(res,404,{error:'Imagem não encontrada'});
   let est;try{est=statSync(join(capas,nome))}catch{return reply(res,404,{error:'Imagem não encontrada'})}
   const mimeCapa=nome.endsWith('.png')?'image/png':nome.endsWith('.webp')?'image/webp':'image/jpeg';
   res.writeHead(200,{'Content-Type':mimeCapa,'Content-Length':est.size,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});
   return createReadStream(join(capas,nome)).pipe(res);
  }
  if(!user&&method==='GET'&&/^\/api\/lessons\/[^/]+\/(video|anexo)$/.test(path)){user=midiaUser(path.split('/')[3],req.url||path)}
  if(path==='/api/courses'&&method==='GET'){if(!user)return reply(res,401,{error:'Login necessário'});return reply(res,200,{courses:db.prepare('SELECT c.*, (SELECT COUNT(*) FROM course_modules m WHERE m.course_id=c.id) modules FROM courses c WHERE c.owner_id=? ORDER BY c.created_at DESC').all(user.id),enrolled:db.prepare("SELECT c.id,c.title,c.description,c.cover_url,e.expires_at,(e.expires_at IS NOT NULL AND e.expires_at<=datetime('now')) AS expired FROM enrollments e JOIN courses c ON e.course_id=c.id WHERE e.user_id=?").all(user.id)})}
  if(!user)return reply(res,401,{error:'Login necessário'});
  if(path==='/api/courses'&&method==='POST'){const b=await data(req),title=String(b.title||'').trim().slice(0,120),description=String(b.description||'').trim().slice(0,1500);if(title.length<3)return reply(res,400,{error:'Título do curso deve ter pelo menos 3 caracteres'});const cid=id();db.prepare('INSERT INTO courses(id,owner_id,title,description) VALUES(?,?,?,?)').run(cid,user.id,title,description);db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(cid,user.id);return reply(res,201,{id:cid})}
  if(path==='/api/courses/enroll-demo'&&method==='POST'){const b=await data(req),course=owns(String(b.course_id||''),user.id);if(!course)return reply(res,403,{error:'Somente o produtor pode liberar acesso de demonstração ao próprio curso'});db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(course.id,user.id);return reply(res,200,{ok:true,notice:'Matrícula de teste; não associada a compra real'})}
  if(path==='/api/product-courses'&&method==='GET'){return reply(res,200,{links:db.prepare('SELECT pc.product_id,pc.course_id,p.title AS product_title,c.title AS course_title FROM product_courses pc JOIN products p ON p.id=pc.product_id JOIN courses c ON c.id=pc.course_id WHERE p.owner_id=? AND c.owner_id=? ORDER BY p.title').all(user.id,user.id)})}
  if(path==='/api/product-courses'&&method==='POST'){
   const b=await data(req),p=db.prepare('SELECT id FROM products WHERE id=? AND owner_id=?').get(String(b.product_id||''),user.id),c=owns(String(b.course_id||''),user.id);
   if(!p||!c)return reply(res,403,{error:'Produto e curso devem pertencer à sua conta'});
   db.prepare('INSERT OR IGNORE INTO product_courses(product_id,course_id) VALUES(?,?)').run(p.id,c.id);
   return reply(res,200,{ok:true,notice:'Curso vinculado ao produto. Compras fictícias não liberam matrícula'});
  }
  if(path==='/api/courses/invite'&&method==='POST'){
   const b=await data(req),c=owns(String(b.course_id||''),user.id),mail=String(b.email||'').trim().toLowerCase();
   if(!c)return reply(res,403,{error:'Curso não pertence à sua conta'});
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)||mail.length>254)return reply(res,400,{error:'E-mail inválido'});
   const nome=String(b.name||'').trim().slice(0,120);
   const escHtml=t=>String(t).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
   let student=db.prepare('SELECT id,name FROM users WHERE email=?').get(mail),created=false,temp=null;
   if(!student){
    const ALFA='23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
    temp=Array.from(randomBytes(10)).map(x=>ALFA[x%ALFA.length]).join('');
    const sid=id(),final=nome||mail.split('@')[0].slice(0,120);
    db.prepare('INSERT INTO users(id,name,email,password_hash,must_change_password) VALUES(?,?,?,?,1)').run(sid,final,mail,opts.hashPassword?opts.hashPassword(temp):'!pendente');
    student={id:sid,name:final};created=true;
   }
   db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(c.id,student.id);
   db.prepare('UPDATE enrollments SET expires_at=NULL WHERE course_id=? AND user_id=?').run(c.id,student.id);
   db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(c.id,student.id,'producer_invite',user.id);
   const host=(process.env.TRUST_PROXY&&req.headers['x-forwarded-host'])||req.headers.host,base='https://'+host,link=base+'/student.html?course='+encodeURIComponent(c.id);
   // White-label: o convite sai com a marca do produtor (nome, cor, rodape), nunca da plataforma.
   const marca=marcaPublica(db,c.owner_id),corMarca=(marca&&marca.accent_color)||'#b8e62e';
   const embrulho=inner=>{
    const cab=marca&&marca.brand_name?'<div style="background:'+corMarca+';padding:14px 18px;border-radius:10px 10px 0 0;font-weight:700;font-family:sans-serif;color:#10130f;font-size:16px">'+(marca.logo_url?'<img src="'+base+marca.logo_url+'" alt="" style="height:26px;vertical-align:-6px;margin-right:8px">':'')+escHtml(marca.brand_name)+'</div>':'';
    const rod=marca&&(marca.footer_text||marca.support_whatsapp)?'<p style="color:#666;font-size:12px;border-top:1px solid #eee;padding-top:10px;margin-top:18px">'+escHtml(marca.footer_text||'')+(marca.footer_text&&marca.support_whatsapp?' · ':'')+(marca.support_whatsapp?'Suporte: '+escHtml(marca.support_whatsapp):'')+'</p>':'';
    const bv=marca&&marca.welcome_text?'<p style="background:#f6f6f2;border-left:3px solid '+corMarca+';padding:12px 14px;border-radius:0 8px 8px 0;font-size:14px;line-height:1.6">'+escHtml(marca.welcome_text).replace(/\n/g,'<br>')+'</p>':'';
    return cab+'<div style="padding:18px 4px;font-family:sans-serif">'+bv+inner.split('#b8e62e').join(corMarca)+rod+'</div>';
   };
   let aviso;
   if(created){
    const html='<p>Olá, '+escHtml(student.name)+'!</p><p>Você recebeu acesso ao curso <strong>'+escHtml(c.title)+'</strong>.</p><p>Seus dados de acesso:</p><p>Login: <strong>'+escHtml(mail)+'</strong><br>Senha temporária: <strong>'+temp+'</strong></p><p>No primeiro acesso, a plataforma vai pedir para você criar uma nova senha.</p><p><a href="'+link+'" style="display:inline-block;background:#b8e62e;color:#10130f;font-weight:700;padding:12px 22px;border-radius:8px;text-decoration:none">Acessar meu curso →</a></p><p style="color:#666;font-size:13px">Se o botão não abrir, copie este endereço: '+link+'</p>';
    if(opts.mailer?.configured)opts.mailer.send({to:mail,subject:(marca&&marca.brand_name?marca.brand_name+' — ':'')+'Seu acesso ao curso '+c.title,html:embrulho(html)}).then(r=>{if(!r.ok)console.info('[convite] envio falhou para '+mail+': '+r.error)});
    aviso='Conta criada para '+mail+' e matrícula liberada. '+(opts.mailer?.configured?'O aluno recebeu por e-mail o login, a senha temporária e o link direto do curso.':'Serviço de e-mail indisponível: peça ao aluno para usar "Esqueci minha senha" na página de login.');
   }else{
    if(opts.mailer?.configured)opts.mailer.send({to:mail,subject:(marca&&marca.brand_name?marca.brand_name+' — ':'')+'Você recebeu acesso ao curso '+c.title,html:embrulho('<p>Olá, '+escHtml(student.name)+'!</p><p>Você recebeu acesso ao curso <strong>'+escHtml(c.title)+'</strong>.</p><p>Entre com sua conta e o curso abre direto na sua área do aluno:</p><p><a href="'+link+'" style="display:inline-block;background:#b8e62e;color:#10130f;font-weight:700;padding:12px 22px;border-radius:8px;text-decoration:none">Acessar meu curso →</a></p><p style="color:#666;font-size:13px">Se o botão não abrir, copie este endereço: '+link+'</p>')}).then(r=>{if(!r.ok)console.info('[convite] envio falhou para '+mail+': '+r.error)});
    aviso='Acesso liberado para '+mail+' (a conta já existia). '+(opts.mailer?.configured?'Aviso enviado por e-mail com o link direto do curso.':'Serviço de e-mail indisponível: avise o aluno diretamente.');
   }
   return reply(res,200,{ok:true,created,notice:aviso});
  }
  if(path==='/api/courses/grant-demo'&&method==='POST'){
   const b=await data(req),c=owns(String(b.course_id||''),user.id),mail=String(b.email||'').trim().toLowerCase();
   if(!c)return reply(res,403,{error:'Curso não pertence à sua conta'});
   const student=db.prepare('SELECT id FROM users WHERE email=?').get(mail);
   if(!student)return reply(res,404,{error:'Aluno deve criar conta antes do convite de demonstração'});
   db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(c.id,student.id);
   db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(c.id,student.id,'producer_demo',user.id);
   return reply(res,200,{ok:true,notice:'Acesso de demonstração concedido manualmente; não representa venda'});
  }
  const parts=path.split('/').filter(Boolean);
  if(parts[0]==='api'&&parts[1]==='courses'&&parts[2]&&parts[3]==='capa'&&method==='PUT'){
   const course=owns(parts[2],user.id);if(!course)return reply(res,403,{error:'Curso não encontrado ou sem permissão'});
   const t=(req.headers['content-type']||'').split(';')[0],ext={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'}[t];
   if(!ext)return reply(res,415,{error:'Use JPG, PNG ou WebP'});
   const {tr}=filtroUpload(t,5*1024*1024,'Imagem acima de 5 MB'),nid=id(),arquivo=nid+ext;
   try{await pipeline(req,tr,createWriteStream(join(capas,arquivo)))}catch(e){try{unlinkSync(join(capas,arquivo))}catch{}return reply(res,400,{error:e.message})}
   const antiga=db.prepare('SELECT cover_url FROM courses WHERE id=?').get(course.id).cover_url;
   db.prepare('UPDATE courses SET cover_url=? WHERE id=?').run('/media/capa/'+arquivo,course.id);
   if(antiga&&antiga.startsWith('/media/capa/')){try{unlinkSync(join(capas,antiga.slice('/media/capa/'.length)))}catch{}}
   return reply(res,201,{url:'/media/capa/'+arquivo});
  }
  if(parts[0]==='api'&&parts[1]==='courses'&&parts[2]&&parts[3]==='modules'&&method==='POST'){const course=owns(parts[2],user.id);if(!course)return reply(res,403,{error:'Curso não encontrado ou sem permissão'});const b=await data(req),title=String(b.title||'').trim().slice(0,120);if(title.length<2)return reply(res,400,{error:'Título de módulo inválido'});const mid=id(),pos=db.prepare('SELECT COUNT(*) total FROM course_modules WHERE course_id=?').get(course.id).total;db.prepare('INSERT INTO course_modules(id,course_id,title,position) VALUES(?,?,?,?)').run(mid,course.id,title,pos);return reply(res,201,{id:mid})}
  if(parts[0]==='api'&&parts[1]==='modules'&&parts[2]&&parts[3]==='lessons'&&method==='POST'){const m=db.prepare('SELECT m.*,c.owner_id FROM course_modules m JOIN courses c ON c.id=m.course_id WHERE m.id=?').get(parts[2]);if(!m||m.owner_id!==user.id)return reply(res,403,{error:'Módulo não encontrado ou sem permissão'});const b=await data(req),title=String(b.title||'').trim().slice(0,120),yt=String(b.youtube_url||'').trim().slice(0,300);if(title.length<2)return reply(res,400,{error:'Título da aula inválido'});if(yt&&!/^https?:\/\/(www\.)?(youtube\.com\/|youtu\.be\/)/i.test(yt))return reply(res,400,{error:'Link do YouTube inválido (use youtube.com ou youtu.be)'});const lid=id(),pos=db.prepare('SELECT COUNT(*) total FROM lessons WHERE module_id=?').get(m.id).total;db.prepare("INSERT INTO lessons(id,module_id,title,position,youtube_url,status) VALUES(?,?,?,?,?,'draft')").run(lid,m.id,title,pos,yt||null);return reply(res,201,{id:lid})}
  const ytOk=u=>/^https?:\/\/(www\.)?(youtube\.com\/|youtu\.be\/)/i.test(u);
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&!parts[3]&&method==='PATCH'){
   const l=lesson(parts[2]);if(!l||l.owner_id!==user.id)return reply(res,403,{error:'Aula não encontrada ou sem permissão'});
   const b=await data(req),title=b.title===undefined?undefined:String(b.title||'').trim().slice(0,120),yt=b.youtube_url===undefined?undefined:String(b.youtube_url||'').trim().slice(0,300),pos=b.position===undefined?undefined:Number(b.position),st=b.status===undefined?undefined:String(b.status);
   if(title!==undefined&&title.length<2)return reply(res,400,{error:'Título da aula inválido'});
   if(yt&&yt!==''&&!ytOk(yt))return reply(res,400,{error:'Link do YouTube inválido (use youtube.com ou youtu.be)'});
   if(pos!==undefined&&(!Number.isInteger(pos)||pos<0||pos>10000))return reply(res,400,{error:'Posição inválida'});
   if(st!==undefined&&!['draft','published'].includes(st))return reply(res,400,{error:'Status inválido (use draft ou published)'});
   if(title!==undefined)db.prepare('UPDATE lessons SET title=? WHERE id=?').run(title,l.id);
   if(yt!==undefined)db.prepare('UPDATE lessons SET youtube_url=? WHERE id=?').run(yt||null,l.id);
   if(pos!==undefined)db.prepare('UPDATE lessons SET position=? WHERE id=?').run(pos,l.id);
   if(st!==undefined){
    const atual=db.prepare('SELECT * FROM lessons WHERE id=?').get(l.id);
    if(st==='published'&&!aulaComConteudo(atual))return reply(res,400,{error:'Para publicar, adicione antes um vídeo, link do YouTube, texto ou anexo à aula'});
    db.prepare('UPDATE lessons SET status=? WHERE id=?').run(st,l.id);
   }
   return reply(res,200,{ok:true});
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&!parts[3]&&method==='DELETE'){
   const l=lesson(parts[2]);if(!l||l.owner_id!==user.id)return reply(res,403,{error:'Aula não encontrada ou sem permissão'});
   db.prepare('DELETE FROM lessons WHERE id=?').run(l.id);
   if(l.video_file)try{unlinkSync(join(storage,l.video_file))}catch{}
   return reply(res,200,{ok:true});
  }
  if(parts[0]==='api'&&parts[1]==='modules'&&parts[2]&&!parts[3]&&method==='PATCH'){
   const m=db.prepare('SELECT m.*,c.owner_id FROM course_modules m JOIN courses c ON c.id=m.course_id WHERE m.id=?').get(parts[2]);if(!m||m.owner_id!==user.id)return reply(res,403,{error:'Módulo não encontrado ou sem permissão'});
   const b=await data(req),title=b.title===undefined?undefined:String(b.title||'').trim().slice(0,120),pos=b.position===undefined?undefined:Number(b.position);
   if(title!==undefined&&title.length<2)return reply(res,400,{error:'Título de módulo inválido'});
   if(pos!==undefined&&(!Number.isInteger(pos)||pos<0||pos>10000))return reply(res,400,{error:'Posição inválida'});
   if(title!==undefined)db.prepare('UPDATE course_modules SET title=? WHERE id=?').run(title,m.id);
   if(b.unlock_days!==undefined){const d=Number(b.unlock_days);if(!Number.isInteger(d)||d<0||d>3650)return reply(res,400,{error:'Liberação inválida (0 a 3650 dias)'});db.prepare('UPDATE course_modules SET unlock_days=? WHERE id=?').run(d,m.id)}
   if(b.release_at!==undefined||b.expires_at!==undefined){
    const tz=db.prepare('SELECT timezone FROM courses WHERE id=?').get(m.course_id).timezone||'America/Sao_Paulo';
    let rel=b.release_at===undefined?m.release_at:(b.release_at?String(b.release_at):null);
    let exp=b.expires_at===undefined?m.expires_at:(b.expires_at?String(b.expires_at):null);
    if(rel&&!dataOk(rel))return reply(res,400,{error:'Liberação: use AAAA-MM-DD (fuso do curso)'});
    if(exp&&!dataOk(exp))return reply(res,400,{error:'Expiração: use AAAA-MM-DD (fuso do curso)'});
    if(rel&&exp&&exp<rel)return reply(res,400,{error:'Expiração deve ser depois da liberação'});
    const relUtc=rel?civilParaUtc(rel,tz,false):null,expUtc=exp?civilParaUtc(exp,tz,true):null;
    db.prepare('UPDATE course_modules SET release_at=?,expires_at=? WHERE id=?').run(relUtc,expUtc,m.id);
   }
   if(pos!==undefined)db.prepare('UPDATE course_modules SET position=? WHERE id=?').run(pos,m.id);
   return reply(res,200,{ok:true});
  }
  if(parts[0]==='api'&&parts[1]==='modules'&&parts[2]&&!parts[3]&&method==='DELETE'){
   const m=db.prepare('SELECT m.*,c.owner_id FROM course_modules m JOIN courses c ON c.id=m.course_id WHERE m.id=?').get(parts[2]);if(!m||m.owner_id!==user.id)return reply(res,403,{error:'Módulo não encontrado ou sem permissão'});
   const arquivos=db.prepare('SELECT video_file FROM lessons WHERE module_id=? AND video_file IS NOT NULL').all(m.id);
   db.prepare('DELETE FROM lessons WHERE module_id=?').run(m.id);
   db.prepare('DELETE FROM course_modules WHERE id=?').run(m.id);
   for(const a of arquivos)try{unlinkSync(join(storage,a.video_file))}catch{}
   return reply(res,200,{ok:true});
  }
  if(parts[0]==='api'&&parts[1]==='courses'&&parts[2]&&!parts[3]&&method==='PATCH'){
   const c=owns(parts[2],user.id);if(!c)return reply(res,403,{error:'Curso não encontrado ou sem permissão'});
   const b=await data(req),capa=b.cover_url===undefined?undefined:String(b.cover_url||'').trim().slice(0,300),titulo=b.title===undefined?undefined:String(b.title||'').trim().slice(0,120),descr=b.description===undefined?undefined:String(b.description||'').trim().slice(0,1500);
   if(titulo!==undefined){if(titulo.length<3)return reply(res,400,{error:'Título do curso deve ter pelo menos 3 caracteres'});db.prepare('UPDATE courses SET title=? WHERE id=?').run(titulo,c.id)}
   if(descr!==undefined)db.prepare('UPDATE courses SET description=? WHERE id=?').run(descr,c.id);
   if(capa!==undefined){
    if(capa&&!(/^\/(?!\/)[^\s\\]*$/.test(capa)||/^https:\/\//i.test(capa)))return reply(res,400,{error:'Imagem de capa inválida (use um caminho do site, como /media/img/..., ou um link https)'});
    db.prepare('UPDATE courses SET cover_url=? WHERE id=?').run(capa,c.id);
   }
   return reply(res,200,{ok:true});
  }
  if(parts[0]==='api'&&parts[1]==='courses'&&parts[2]&&parts[3]==='structure'&&method==='GET'){const c=db.prepare('SELECT * FROM courses WHERE id=?').get(parts[2]);if(!c)return reply(res,404,{error:'Curso não encontrado'});const dono=c.owner_id===user.id;const enr=dono?null:db.prepare('SELECT created_at FROM enrollments WHERE course_id=? AND user_id=? AND '+ativa).get(c.id,user.id);if(!dono&&!enr)return reply(res,403,{error:'Seu acesso a este curso expirou ou ainda não foi liberado'});
  const agora=db.prepare("SELECT datetime('now') n").get().n;
  const modules=db.prepare('SELECT * FROM course_modules WHERE course_id=? ORDER BY position,id').all(c.id).map(m=>{
   const dias=m.unlock_days||0;let locked=false,unlocks_at=null,expirado=false;
   if(!dono&&dias>0&&enr&&enr.created_at){const u=db.prepare("SELECT datetime(?, '+'||?||' days') u").get(enr.created_at,dias).u;if(u>agora){locked=true;unlocks_at=u}}
   if(!dono&&m.release_at&&m.release_at>agora){locked=true;unlocks_at=m.release_at}
   if(!dono&&m.expires_at&&m.expires_at<=agora){locked=true;expirado=true}
   const lessons=db.prepare('SELECT id,title,position,status,video_file IS NOT NULL AS has_video,attachment_file IS NOT NULL AS has_attachment,youtube_url,content_text,attachment_name FROM lessons WHERE module_id=? ORDER BY position,id').all(m.id)
    .filter(l=>dono||l.status==='published')
    .map(l=>{
     if(locked)return{id:l.id,title:l.title,position:l.position,has_video:0,has_attachment:0,locked:true};
     const saida={...l};
     if(!dono){delete saida.status;if(saida.content_text&&PLACEHOLDER_CFG.test(saida.content_text))saida.content_text=null}
     return saida;
    });
   return {...m,locked,unlocks_at,expirado,lessons}});
  return reply(res,200,{course:c,modules,owner:dono})}
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='upload'&&method==='PUT'){
   const l=lesson(parts[2]);if(!l||l.owner_id!==user.id)return reply(res,403,{error:'Sem autorização para enviar vídeo'});const mime=(req.headers['content-type']||'').split(';')[0];if(!types[mime])return reply(res,415,{error:'Apenas MP4 e WebM'});const length=Number(req.headers['content-length']);if(!Number.isSafeInteger(length)||length<1||length>MAX)return reply(res,413,{error:'O vídeo deve ter entre 1 byte e 250 MB'});const filename=id()+types[mime],dest=join(storage,filename);const f=filtroUpload(mime,MAX,'Arquivo excede 250 MB');try{await pipeline(req,f.tr,createWriteStream(dest,{flags:'wx'}));if(f.st.seen!==length)throw Error('Tamanho divergente');const old=l.video_file;db.prepare('UPDATE lessons SET video_file=?,video_mime=? WHERE id=? AND module_id=?').run(filename,mime,l.id,l.module_id);if(old)try{unlinkSync(join(storage,old))}catch{};return reply(res,200,{ok:true,size:f.st.seen})}catch(e){try{unlinkSync(dest)}catch{};return reply(res,400,{error:'Upload não concluído: '+e.message})}
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='midia'&&method==='GET'){
   const l=lesson(parts[2]);if(!l)return reply(res,404,{error:'Aula não encontrada'});const access=l.owner_id===user.id||!!db.prepare('SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND '+ativa).get(l.course_id,user.id);if(!access)return reply(res,403,{error:'Acesso não autorizado'});if(l.status!=='published'&&l.owner_id!==user.id)return reply(res,404,{error:'Aula não encontrada'});if(dripBloqueia(l,user.id))return reply(res,403,{error:'Esta aula ainda não foi liberada'});const q=midiaUrl(l.id,user.id);return reply(res,200,{video:l.video_file?('/api/lessons/'+l.id+'/video'+q):null,anexo:l.attachment_file?('/api/lessons/'+l.id+'/anexo'+q):null})
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='video'&&method==='GET'){
   const l=lesson(parts[2]);if(!l||!l.video_file)return reply(res,404,{error:'Vídeo não encontrado'});const access=l.owner_id===user.id||!!db.prepare('SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND '+ativa).get(l.course_id,user.id);if(!access)return reply(res,403,{error:'Acesso não autorizado'});if(l.status!=='published'&&l.owner_id!==user.id)return reply(res,404,{error:'Vídeo não encontrado'});if(dripBloqueia(l,user.id))return reply(res,403,{error:'Esta aula ainda não foi liberada'});let stat;try{stat=statSync(join(storage,l.video_file))}catch{return reply(res,404,{error:'Arquivo indisponível'})}
   const size=stat.size,range=req.headers.range;let start=0,end=size-1,status=200;if(range){const match=/^bytes=(\d*)-(\d*)$/.exec(range);if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}if(!match[1]){const suffix=Number(match[2]);start=Math.max(0,size-suffix)}else{start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),size-1):end}if(start>end||start>=size||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}status=206}
   res.writeHead(status,{'Content-Type':l.video_mime,'Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(status===206?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});return createReadStream(join(storage,l.video_file),{start,end}).pipe(res);
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='anexo'&&method==='PUT'){
   const l=lesson(parts[2]);if(!l||l.owner_id!==user.id)return reply(res,403,{error:'Sem autorização para anexar arquivo'});
   const mime=(req.headers['content-type']||'').split(';')[0];if(!anexoTipos[mime])return reply(res,415,{error:'Tipo não permitido. Use PDF, ZIP, JPG, PNG, MP3, DOCX ou XLSX'});
   const LIM=100*1024*1024;const length=Number(req.headers['content-length']);if(!Number.isSafeInteger(length)||length<1||length>LIM)return reply(res,413,{error:'O anexo deve ter entre 1 byte e 100 MB'});
   const nome=String(new URL(req.url,'http://x').searchParams.get('nome')||'').slice(0,120)||('anexo'+anexoTipos[mime]);
   const filename=id()+anexoTipos[mime],dest=join(anexos,filename);const f=filtroUpload(mime,LIM,'Arquivo excede 100 MB');
   try{await pipeline(req,f.tr,createWriteStream(dest,{flags:'wx'}));if(f.st.seen!==length)throw Error('Tamanho divergente');const old=l.attachment_file;db.prepare('UPDATE lessons SET attachment_file=?,attachment_name=? WHERE id=? AND module_id=?').run(filename,nome,l.id,l.module_id);if(old)try{unlinkSync(join(anexos,old))}catch{};return reply(res,200,{ok:true,size:f.st.seen,name:nome})}catch(e){try{unlinkSync(dest)}catch{};return reply(res,400,{error:'Upload não concluído: '+e.message})}
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='anexo'&&method==='GET'){
   const l=lesson(parts[2]);if(!l||!l.attachment_file)return reply(res,404,{error:'Anexo não encontrado'});
   const access=l.owner_id===user.id||!!db.prepare('SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND '+ativa).get(l.course_id,user.id);if(!access)return reply(res,403,{error:'Acesso não autorizado'});if(l.status!=='published'&&l.owner_id!==user.id)return reply(res,404,{error:'Anexo não encontrado'});if(dripBloqueia(l,user.id))return reply(res,403,{error:'Esta aula ainda não foi liberada'});
   let stat;try{stat=statSync(join(anexos,l.attachment_file))}catch{return reply(res,404,{error:'Arquivo indisponível'})}
   const nome=(l.attachment_name||'anexo').replace(/["\r\n]/g,'_');
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':stat.size,'Content-Disposition':'attachment; filename="'+nome+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return createReadStream(join(anexos,l.attachment_file)).pipe(res);
  }
  if(parts[0]==='api'&&parts[1]==='lessons'&&parts[2]&&parts[3]==='anexo'&&method==='DELETE'){
   const l=lesson(parts[2]);if(!l||l.owner_id!==user.id)return reply(res,403,{error:'Sem autorização'});
   if(l.attachment_file)try{unlinkSync(join(anexos,l.attachment_file))}catch{}
   db.prepare('UPDATE lessons SET attachment_file=NULL WHERE id=? AND module_id=?').run(l.id,l.module_id);return reply(res,200,{ok:true,notice:'Anexo removido'})
  }
  return reply(res,404,{error:'Rota de curso não encontrada'});
 }
 return handle;
}
