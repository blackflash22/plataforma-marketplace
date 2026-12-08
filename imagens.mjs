// Galeria de imagens por produto: upload, escolha da capa e remoção.
import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const TIPOS={'image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp'},MAX=5*1024*1024;
const lerBinario=req=>new Promise((ok,fail)=>{const p=[];let n=0;req.on('data',c=>{n+=c.length;if(n>MAX){fail(Error('Imagem acima de 5 MB'));req.destroy();return}p.push(c)});req.on('end',()=>ok(Buffer.concat(p)));req.on('error',fail)});
const magica=(b,t)=>t==='image/jpeg'?b[0]===0xFF&&b[1]===0xD8:t==='image/png'?b.slice(0,4).toString('hex')==='89504e47':b.slice(0,4).toString()==='RIFF'&&b.slice(8,12).toString()==='WEBP';
export function setupImagens(db,{dir,json,limit}){
 mkdirSync(dir,{recursive:true});
 db.exec('CREATE TABLE IF NOT EXISTS product_images(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),file TEXT NOT NULL,mime TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 const dono=(pid,u)=>db.prepare('SELECT * FROM products WHERE id=? AND owner_id=?').get(pid,u.id);
 const capa=pid=>{const i=db.prepare('SELECT id FROM product_images WHERE product_id=? ORDER BY position,created_at LIMIT 1').get(pid);db.prepare('UPDATE products SET image_url=? WHERE id=?').run(i?'/media/img/'+i.id:null,pid)};
 return async function imagens(req,res,path,me){
  const m=req.method,parts=path.split('/').filter(Boolean);
  if(parts[0]==='media'&&parts[1]==='img'&&parts[2]&&m==='GET'){
   const i=db.prepare('SELECT * FROM product_images WHERE id=?').get(parts[2]);if(!i||!existsSync(join(dir,i.file)))return json(res,404,{error:'Imagem não encontrada'});
   res.writeHead(200,{'Content-Type':i.mime,'Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(readFileSync(join(dir,i.file)));
  }
  if(!(parts[0]==='api'&&parts[1]==='products'&&parts[3]==='images'))return null;
  if(!me)return json(res,401,{error:'Login necessário'});
  const p=dono(parts[2],me);if(!p)return json(res,403,{error:'Produto não encontrado ou sem permissão'});
  if(m==='GET'&&!parts[4])return json(res,200,{images:db.prepare('SELECT id,position,mime FROM product_images WHERE product_id=? ORDER BY position,created_at').all(p.id),cover:p.image_url});
  if(m==='PUT'&&!parts[4]){
   if(limit(req,'img-upload',30,3600000))return json(res,429,{error:'Muitos envios. Tente mais tarde.'});
   const t=(req.headers['content-type']||'').split(';')[0];if(!TIPOS[t])return json(res,415,{error:'Use JPG, PNG ou WebP'});
   if(db.prepare('SELECT COUNT(*) n FROM product_images WHERE product_id=?').get(p.id).n>=12)return json(res,400,{error:'Limite de 12 imagens por produto'});
   const b=await lerBinario(req);if(b.length<100||!magica(b,t))return json(res,400,{error:'Arquivo de imagem inválido'});
   const id=randomBytes(12).toString('hex'),file=id+TIPOS[t];writeFileSync(join(dir,file),b);
   const pos=db.prepare('SELECT COALESCE(MAX(position)+1,0) n FROM product_images WHERE product_id=?').get(p.id).n;
   db.prepare('INSERT INTO product_images(id,product_id,file,mime,position) VALUES(?,?,?,?,?)').run(id,p.id,file,t,pos);capa(p.id);
   return json(res,201,{id,url:'/media/img/'+id});
  }
  if(m==='POST'&&parts[4]&&parts[5]==='capa'){
   const i=db.prepare('SELECT * FROM product_images WHERE id=? AND product_id=?').get(parts[4],p.id);if(!i)return json(res,404,{error:'Imagem não encontrada'});
   const menor=db.prepare('SELECT COALESCE(MIN(position)-1,0) n FROM product_images WHERE product_id=?').get(p.id).n;db.prepare('UPDATE product_images SET position=? WHERE id=?').run(menor,i.id);capa(p.id);return json(res,200,{ok:true});
  }
  if(m==='DELETE'&&parts[4]){
   const i=db.prepare('SELECT * FROM product_images WHERE id=? AND product_id=?').get(parts[4],p.id);if(!i)return json(res,404,{error:'Imagem não encontrada'});
   db.prepare('DELETE FROM product_images WHERE id=?').run(i.id);try{unlinkSync(join(dir,i.file))}catch{}capa(p.id);return json(res,200,{ok:true});
  }
  return json(res,405,{error:'Método inválido'});
 };
}
