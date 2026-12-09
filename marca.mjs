// White-label por produtor ("Minha marca"): cada produtor personaliza logo,
// favicon, nome, CNPJ/CPF, WhatsApp de suporte, endereço, rodapé, redes
// sociais e cor de destaque. Aplica-se à área do aluno, aos e-mails e ao
// checkout dos produtos DELE. Sem custo adicional e sem dados de exemplo.
import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const COR=/^#[0-9a-fA-F]{6}$/;
const TIPOS={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'},MAX=2*1024*1024;
const magica=(b,t)=>t==='image/jpeg'?b[0]===0xFF&&b[1]===0xD8:t==='image/png'?b.slice(0,4).toString('hex')==='89504e47':b.slice(0,4).toString('latin1')==='RIFF'&&b.slice(8,12).toString('latin1')==='WEBP';
const lerBinario=req=>new Promise((ok,fail)=>{const p=[];let n=0;req.on('data',c=>{n+=c.length;if(n>MAX){fail(Error('Imagem acima de 2 MB'));req.destroy();return}p.push(c)});req.on('end',()=>ok(Buffer.concat(p)));req.on('error',fail)});
const txt=(v,max)=>String(v||'').trim().slice(0,max)||null;

export function setupMarca(db,{dir,json}){
 mkdirSync(dir,{recursive:true});
 db.exec("CREATE TABLE IF NOT EXISTS user_brand(user_id TEXT PRIMARY KEY REFERENCES users(id),brand_name TEXT,cnpj_cpf TEXT,support_whatsapp TEXT,address TEXT,footer_text TEXT,instagram TEXT,youtube TEXT,accent_color TEXT,logo_ext TEXT,favicon_ext TEXT,welcome_text TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 try{db.exec('ALTER TABLE user_brand ADD COLUMN welcome_text TEXT')}catch{}
 const get=uid=>db.prepare('SELECT * FROM user_brand WHERE user_id=?').get(uid)||{};
 const publica=b=>b&&b.user_id?{
  brand_name:b.brand_name,accent_color:b.accent_color,footer_text:b.footer_text,
  instagram:b.instagram,youtube:b.youtube,support_whatsapp:b.support_whatsapp,welcome_text:b.welcome_text,
  logo_url:b.logo_ext?'/media/brand/'+b.user_id+'/logo'+b.logo_ext:null,
  favicon_url:b.favicon_ext?'/media/brand/'+b.user_id+'/favicon'+b.favicon_ext:null
 }:null;
 return async function marca(req,res,path,me){
  const m=req.method,parts=path.split('/').filter(Boolean);
  // Público: arquivos de marca (logo/favicon) — como as imagens de produto.
  if(parts[0]==='media'&&parts[1]==='brand'&&parts[2]&&parts[3]&&m==='GET'){
   const b=get(parts[2]);
   const qual=parts[3].startsWith('logo')?'logo_ext':parts[3].startsWith('favicon')?'favicon_ext':null;
   const ext=b[qual];
   if(!ext||!parts[3].endsWith(ext))return json(res,404,{error:'Imagem não encontrada'});
   const arq=join(dir,parts[2]+'-'+qual.slice(0,-4)+ext);
   if(!existsSync(arq))return json(res,404,{error:'Imagem não encontrada'});
   const mime=ext==='.png'?'image/png':ext==='.webp'?'image/webp':'image/jpeg';
   res.writeHead(200,{'Content-Type':mime,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'});
   return res.end(readFileSync(arq));
  }
  // Público: marca do dono de um curso (área do aluno) — só campos públicos.
  if(parts[0]==='api'&&parts[1]==='marca-curso'&&m==='GET'){
   const cid=new URL(req.url,'http://x').searchParams.get('course')||'';
   const c=db.prepare('SELECT owner_id FROM courses WHERE id=?').get(cid);
   return json(res,200,{marca:c?publica(get(c.owner_id)):null});
  }
  if(!(parts[0]==='api'&&parts[1]==='painel'&&parts[2]==='marca'))return null;
  if(!me)return json(res,401,{error:'Login necessário'});
  if(m==='GET')return json(res,200,{marca:{...get(me.id),logo_url:get(me.id).logo_ext?'/media/brand/'+me.id+'/logo'+get(me.id).logo_ext:null,favicon_url:get(me.id).favicon_ext?'/media/brand/'+me.id+'/favicon'+get(me.id).favicon_ext:null}});
  if(m==='POST'){
   let b;try{let s='';for await(const c of req){s+=c;if(s.length>16000)throw 0}b=JSON.parse(s||'{}')}catch{return json(res,400,{error:'Requisição inválida'})}
   const cor=String(b.accent_color||'').trim();
   if(cor&&!COR.test(cor))return json(res,400,{error:'Cor de destaque deve ser hexadecimal (#RRGGBB)'});
   db.prepare("INSERT INTO user_brand(user_id,brand_name,cnpj_cpf,support_whatsapp,address,footer_text,instagram,youtube,accent_color,welcome_text,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET brand_name=excluded.brand_name,cnpj_cpf=excluded.cnpj_cpf,support_whatsapp=excluded.support_whatsapp,address=excluded.address,footer_text=excluded.footer_text,instagram=excluded.instagram,youtube=excluded.youtube,accent_color=excluded.accent_color,welcome_text=excluded.welcome_text,updated_at=CURRENT_TIMESTAMP")
    .run(me.id,txt(b.brand_name,80),txt(b.cnpj_cpf,20),txt(b.support_whatsapp,20),txt(b.address,200),txt(b.footer_text,200),txt(b.instagram,80),txt(b.youtube,200),cor||null,txt(b.welcome_text,2000));
   return json(res,200,{ok:true,notice:'Marca atualizada.'});
  }
  if(m==='PUT'&&(parts[3]==='logo'||parts[3]==='favicon')){
   const t=(req.headers['content-type']||'').split(';')[0];
   if(!TIPOS[t])return json(res,415,{error:'Use JPG, PNG ou WebP'});
   const buf=await lerBinario(req);
   if(buf.length<100||!magica(buf,t))return json(res,400,{error:'Arquivo de imagem inválido'});
   const ext=TIPOS[t],arq=join(dir,me.id+'-'+parts[3]+ext);
   const col=parts[3]==='logo'?'logo_ext':'favicon_ext';
   const ant=get(me.id)[col];
   db.prepare('INSERT INTO user_brand(user_id,'+col+') VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET '+col+'=excluded.'+col).run(me.id,ext);
   if(ant&&ant!==ext)try{unlinkSync(join(dir,me.id+'-'+parts[3]+ant))}catch{}
   writeFileSync(arq,buf);
   return json(res,200,{ok:true,url:'/media/brand/'+me.id+'/'+parts[3]+ext});
  }
  return json(res,405,{error:'Método inválido'});
 };
}
export const marcaPublica=(db,uid)=>{
 const b=db.prepare('SELECT * FROM user_brand WHERE user_id=?').get(uid);
 if(!b)return null;
 return {brand_name:b.brand_name,accent_color:b.accent_color,footer_text:b.footer_text,instagram:b.instagram,youtube:b.youtube,support_whatsapp:b.support_whatsapp,welcome_text:b.welcome_text,logo_url:b.logo_ext?'/media/brand/'+uid+'/logo'+b.logo_ext:null};
};
