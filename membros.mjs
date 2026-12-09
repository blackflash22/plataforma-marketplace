// Recursos da área de membros: comentários por aula, aceite de termos, marca d'água e suporte do curso.
export function setupMembros(db,{uid,json,body,limit}){
 const addCol=(table,col,def)=>{if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name===col))db.exec('ALTER TABLE '+table+' ADD COLUMN '+col+' '+def)};
 addCol('courses','terms','TEXT NOT NULL DEFAULT ""');
 addCol('courses','watermark','INTEGER NOT NULL DEFAULT 1');
 addCol('courses','support_email','TEXT NOT NULL DEFAULT ""');
 db.exec('CREATE TABLE IF NOT EXISTS lesson_comments(id TEXT PRIMARY KEY,lesson_id TEXT NOT NULL REFERENCES lessons(id),user_id TEXT NOT NULL REFERENCES users(id),body TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec('CREATE TABLE IF NOT EXISTS terms_acceptance(course_id TEXT NOT NULL REFERENCES courses(id),user_id TEXT NOT NULL REFERENCES users(id),terms_hash TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(course_id,user_id))');
 const acesso=(user,courseId,ownerId)=>ownerId===user.id||!!db.prepare("SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND (expires_at IS NULL OR expires_at>datetime('now'))").get(courseId,user.id);
 try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}
 const aula=id=>db.prepare('SELECT l.id,m.course_id,c.owner_id FROM lessons l JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=?').get(id);
 const hashTerms=t=>{let h=0;for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return String(h)};
 return async function membros(req,res,path,parts,user){
  const m=req.method;
  if(parts[3]==='curso'&&parts[4]){
   const c=db.prepare('SELECT id,owner_id,title,terms,watermark,support_email FROM courses WHERE id=?').get(parts[4]);
   if(!c)return json(res,404,{error:'Curso não encontrado'});
   if(parts[5]==='config'){
    if(c.owner_id!==user.id)return json(res,403,{error:'Curso não pertence à sua conta'});
    if(m==='PUT'){
     const b=await body(req);
     if(typeof b.terms!=='undefined')db.prepare('UPDATE courses SET terms=? WHERE id=?').run(String(b.terms||'').slice(0,20000),c.id);
     if(typeof b.watermark!=='undefined')db.prepare('UPDATE courses SET watermark=? WHERE id=?').run(b.watermark?1:0,c.id);
     if(typeof b.support_email!=='undefined'){const v=String(b.support_email||'').trim().slice(0,200);if(v&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return json(res,400,{error:'E-mail de suporte inválido'});db.prepare('UPDATE courses SET support_email=? WHERE id=?').run(v,c.id)}
     const up=db.prepare('SELECT terms,watermark,support_email FROM courses WHERE id=?').get(c.id);
     return json(res,200,{ok:true,terms:up.terms,watermark:!!up.watermark,support_email:up.support_email});
    }
    return json(res,405,{error:'Método inválido'});
   }
   if(!acesso(user,c.id,c.owner_id))return json(res,403,{error:'Sem acesso ao curso'});
   if(m==='GET'){
    const acc=db.prepare('SELECT terms_hash FROM terms_acceptance WHERE course_id=? AND user_id=?').get(c.id,user.id);
    return json(res,200,{curso:{id:c.id,title:c.title},termos:c.terms,aceito:!c.terms||(!!acc&&acc.terms_hash===hashTerms(c.terms)),watermark:!!c.watermark,suporte:c.support_email});
   }
   if(parts[5]==='aceitar-termos'&&m==='POST'){
    if(!c.terms)return json(res,200,{ok:true,aceito:true});
    db.prepare('INSERT INTO terms_acceptance(course_id,user_id,terms_hash) VALUES(?,?,?) ON CONFLICT(course_id,user_id) DO UPDATE SET terms_hash=excluded.terms_hash,created_at=CURRENT_TIMESTAMP').run(c.id,user.id,hashTerms(c.terms));
    return json(res,200,{ok:true,aceito:true});
   }
   return json(res,405,{error:'Método inválido'});
  }
  if(parts[3]==='aula'&&parts[4]&&parts[5]==='comentarios'){
   const l=aula(parts[4]);
   if(!l)return json(res,404,{error:'Aula não encontrada'});
   if(!acesso(user,l.course_id,l.owner_id))return json(res,403,{error:'Sem acesso ao curso'});
   if(m==='GET'){
    const rows=db.prepare('SELECT cm.id,cm.body,cm.created_at,cm.user_id,u.name,cm.user_id=? proprio FROM lesson_comments cm JOIN users u ON u.id=cm.user_id WHERE cm.lesson_id=? AND cm.deleted=0 ORDER BY cm.created_at').all(user.id,l.id);
    return json(res,200,{comentarios:rows,produtor:l.owner_id===user.id});
   }
   if(m==='POST'){
    if(limit(req,'membros-comentar',30,600000))return json(res,429,{error:'Muitos comentários. Tente mais tarde.'});
    const b=await body(req),texto=String(b.body||'').trim().slice(0,2000);
    if(texto.length<2)return json(res,400,{error:'Comentário vazio'});
    const id=uid();db.prepare('INSERT INTO lesson_comments(id,lesson_id,user_id,body) VALUES(?,?,?,?)').run(id,l.id,user.id,texto);
    return json(res,201,{id});
   }
   if(m==='DELETE'){
    const b=await body(req),cm=db.prepare('SELECT id,user_id FROM lesson_comments WHERE id=? AND lesson_id=?').get(String(b.id||''),l.id);
    if(!cm)return json(res,404,{error:'Comentário não encontrado'});
    if(cm.user_id!==user.id&&l.owner_id!==user.id)return json(res,403,{error:'Sem permissão'});
    db.prepare('UPDATE lesson_comments SET deleted=1 WHERE id=?').run(cm.id);
    return json(res,200,{ok:true});
   }
   return json(res,405,{error:'Método inválido'});
  }
  return json(res,404,{error:'Rota não encontrada'});
 };
}
