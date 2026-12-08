// Migração de funcionalidades e importação do catálogo da Kiwify (conta Andreia Macena, autorizada por ela).
import {readFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const addCol=(db,t,c,def)=>{if(!db.prepare('PRAGMA table_info('+t+')').all().some(x=>x.name===c))db.exec('ALTER TABLE '+t+' ADD COLUMN '+c+' '+def)};
export function migrateKiwify(db){
 addCol(db,'products','image_url','TEXT');
 addCol(db,'products','kind','TEXT NOT NULL DEFAULT "unico"');
 addCol(db,'lessons','youtube_url','TEXT');
 addCol(db,'lessons','content_text','TEXT');
 addCol(db,'lessons','attachment_name','TEXT');
 addCol(db,'courses','cover_url','TEXT');
 addCol(db,'products','hidden','INTEGER NOT NULL DEFAULT 0');
 db.exec("UPDATE products SET hidden=1 WHERE hidden=0 AND owner_id IN (SELECT id FROM users WHERE email LIKE '%.demo@exemplo.com.br')");
 db.exec('CREATE TABLE IF NOT EXISTS product_coupons(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),code TEXT NOT NULL,percent_off INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1,UNIQUE(product_id,code))');
 db.exec('CREATE TABLE IF NOT EXISTS product_offers(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),name TEXT NOT NULL,price_cents INTEGER NOT NULL,billing TEXT NOT NULL DEFAULT "unico",position INTEGER NOT NULL DEFAULT 0)');
}
export function garantirCupons(db,uid){
 const p=db.prepare('SELECT id FROM products WHERE slug=?').get('secando-e-definindo-em-casa');
 if(p&&!db.prepare('SELECT 1 FROM product_coupons WHERE product_id=? AND code=?').get(p.id,'TROPAVKT'))db.prepare('INSERT INTO product_coupons(id,product_id,code,percent_off,active) VALUES(?,?,?,?,0)').run(uid(),p.id,'TROPAVKT',15);
}
const PRODUTOS=[
 {slug:'secando-e-definindo-em-casa',title:'SECANDO E DEFININDO EM CASA',price:4990,kind:'unico',img:'/kiwify-secando-capa.jpg',
  desc:'Programa de emagrecimento SECANDO E DEFININDO EM CASA. Elimine gordura treinando em casa de maneira dinamica e divertida com movimentos ritmados',
  offers:[['Mensal',5990,'mensal'],['Anual',30000,'anual'],['Anual Black',19700,'anual'],['Anual Pix',26990,'anual']],course:null},
 {slug:'secando-e-definindo-em-casa-mensal',title:'SECANDO E DEFININDO EM CASA - MENSAL',price:5990,kind:'assinatura',img:'/kiwify-secando-capa2.jpg',
  desc:'Programa mensal de emagrecimento Secando e Definindo em Casa, com treinos ritmados, aulas em vídeo e acompanhamento para treinar em casa.',
  offers:[['Mensal',5990,'mensal']],course:'mensal'},
 {slug:'secando-e-definindo-em-casa-anual',title:'SECANDO E DEFININDO EM CASA - ANUAL',price:29990,kind:'assinatura',img:'/kiwify-secando-anual.jpg',
  desc:'Programa anual de emagrecimento Secando e Definindo em Casa, com treinos ritmados, aulas em vídeo e acompanhamento para treinar em casa.',
  offers:[['Anual',29990,'anual']],course:'anual'},
 {slug:'secando-e-definindo-anual-renovacao',title:'SECANDO E DEFININDO ANUAL - RENOVAÇÃO',price:20000,kind:'assinatura',img:'/kiwify-secando-capa.jpg',
  desc:'Renovação do plano anual Secando e Definindo, para quem já é aluna(o) e quer continuar com os treinos em casa.',
  offers:[['Renovação anual',20000,'anual']],course:'anual'}];
export function importKiwify(db,{uid,hash,storage}){
 const slug0=PRODUTOS[0].slug;if(db.prepare('SELECT 1 FROM products WHERE slug=?').get(slug0))return;
 const email='andreia.macena@secandoedefinindo.exemplo.com.br';
 let u=db.prepare('SELECT id FROM users WHERE email=?').get(email);
 if(!u){const id=uid();db.prepare('INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)').run(id,'Andreia Macena',email,hash(uid()+uid()));u={id}}
 const estrutura=JSON.parse(readFileSync(join(root,'seed-data','kiwify-curso.json'),'utf8'));
 const cursos={};
 for(const [chave,titulo] of [['anual','SECANDO E DEFININDO EM CASA - ANUAL'],['mensal','SECANDO E DEFININDO EM CASA - MENSAL']]){
  const cid=uid();db.prepare('INSERT INTO courses(id,owner_id,title,description,cover_url) VALUES(?,?,?,?,?)').run(cid,u.id,titulo,'Curso importado da Kiwify: treinos, dança, zumba, nutrição e rotina.','/kiwify-secando-capa2.jpg');cursos[chave]=cid;
  estrutura.forEach((m,mi)=>{const mid=uid();db.prepare('INSERT INTO course_modules(id,course_id,title,position) VALUES(?,?,?,?)').run(mid,cid,m.title,mi);
   m.lessons.forEach((l,li)=>{const lid=uid();let vf=null,vm=null;
    if(l.kiwify_video&&storage&&existsSync(join(root,'seed-assets','aula-intro.mp4'))){mkdirSync(storage,{recursive:true});vf=lid+'.mp4';vm='video/mp4';copyFileSync(join(root,'seed-assets','aula-intro.mp4'),join(storage,vf))}
    db.prepare('INSERT INTO lessons(id,module_id,title,video_file,video_mime,position,youtube_url,content_text,attachment_name) VALUES(?,?,?,?,?,?,?,?,?)').run(lid,mid,l.title,vf,vm,li,l.youtube||null,l.text||null,(l.files&&l.files[0]&&l.files[0].name)||null)})});
 }
 for(const p of PRODUTOS){const pid=uid();
  db.prepare('INSERT INTO products(id,owner_id,title,description,slug,price_cents,affiliate_pct,image_url,kind) VALUES(?,?,?,?,?,?,?,?,?)').run(pid,u.id,p.title,p.desc,p.slug,p.price,30,p.img,p.kind);
  p.offers.forEach(([n,v,b],i)=>db.prepare('INSERT INTO product_offers(id,product_id,name,price_cents,billing,position) VALUES(?,?,?,?,?,?)').run(uid(),pid,n,v,b,i));
  if(p.slug===slug0)db.prepare('INSERT OR IGNORE INTO product_coupons(id,product_id,code,percent_off,active) VALUES(?,?,?,?,0)').run(uid(),pid,'TROPAVKT',15);
  if(p.course)db.prepare('INSERT OR IGNORE INTO product_courses(product_id,course_id) VALUES(?,?)').run(pid,cursos[p.course])}
}
// Define e-mail e senha da produtora importada a partir de variáveis de ambiente (uso único; remova as variáveis depois).
export function configurarProdutora(db,{hash}){
 const mail=String(process.env.PRODUTORA_EMAIL||'').trim().toLowerCase(),pass=process.env.PRODUTORA_SENHA;
 if(!mail||!pass||pass.length<10||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))return;
 const u=db.prepare('SELECT id FROM users WHERE email IN (?,?) ORDER BY email=? DESC').get('andreia.macena@secandoedefinindo.exemplo.com.br',mail,mail);
 if(!u)return;
 db.prepare('UPDATE users SET email=?,password_hash=? WHERE id=?').run(mail,hash(pass),u.id);
 db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
}
