import {randomBytes} from 'node:crypto';
const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
async function body(req){let text='';for await(const chunk of req){text+=chunk;if(text.length>7000)throw Error('Conteúdo muito grande')}return JSON.parse(text||'{}')}
const categories=new Set(['navegacao','video','acesso','financeiro','suporte','afiliados','outro','duvida_curso','problema_acesso','sugestao']);
export function setupFeedback(db){
 db.exec('CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),category TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT "new",created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
 return async(req,res,user)=>{
  if(!user)return send(res,401,{error:'Faça login para enviar sugestões'});
  if(req.method==='GET'){
   const list=db.prepare('SELECT id,category,message,status,created_at FROM feedback WHERE user_id=? ORDER BY created_at DESC LIMIT 30').all(user.id);
   return send(res,200,{suggestions:list});
  }
  if(req.method==='POST'){
   const b=await body(req),category=String(b.category||''),message=String(b.message||'').trim();
   if(!categories.has(category)||message.length<12||message.length>1500)return send(res,400,{error:'Escolha um assunto e descreva sua sugestão entre 12 e 1.500 caracteres'});
   const id=randomBytes(12).toString('hex');
   db.prepare('INSERT INTO feedback(id,user_id,category,message) VALUES(?,?,?,?)').run(id,user.id,category,message);
   return send(res,201,{id,status:'new',notice:'Solicitação registrada. Você acompanha o status nesta página.'});
  }
  return send(res,405,{error:'Método não permitido'});
 }
}
