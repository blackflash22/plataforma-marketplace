// Recursos da área de membros: comentários por aula, aceite de termos, marca d'água e suporte do curso.
import {createHash} from 'node:crypto';
// Certificado de conclusão em PDF (sem dependências): página única, fontes base do PDF.
function pdfCertificado({nome,curso,marca,data,codigo}){
 const esc=t=>String(t).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
 const centro=(t,size,bold)=>{const w=String(t).length*size*(bold?0.56:0.5);return Math.max(36,Math.round(396-w/2))};
 const linhas=[
  [centro('CERTIFICADO DE CONCLUSÃO',26,1),540,26,2,'CERTIFICADO DE CONCLUSÃO'],
  [centro(marca,13,0),510,13,1,marca],
  [centro('Certificamos que',13,0),420,13,1,'Certificamos que'],
  [centro(nome,30,1),378,30,2,nome],
  [centro('concluiu 100% do curso',13,0),338,13,1,'concluiu 100% do curso'],
  [centro(curso,22,1),302,22,2,curso],
  [centro('Emitido em '+data,11,0),116,11,1,'Emitido em '+data],
  [centro('Código de verificação: '+codigo,9,0),88,9,1,'Código de verificação: '+codigo],
 ];
 let conteudo='2 w 11 906 570 400 re S 4 w 0.043 0.541 0.357 RG 36 64 720 40 re S\n';
 for(const [x,y,size,f,t] of linhas)conteudo+='BT /F'+f+' '+size+' Tf 0.13 0.13 0.16 rg '+x+' '+y+' Td ('+esc(t)+') Tj ET\n';
 const objs=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
  '<< /Length '+Buffer.byteLength(conteudo,'latin1')+' >>\nstream\n'+conteudo+'endstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
 ];
 let pdf='%PDF-1.4\n';const xref=[0];
 objs.forEach((o,i)=>{xref.push(Buffer.byteLength(pdf,'latin1'));pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const start=Buffer.byteLength(pdf,'latin1');
 pdf+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n';
 for(let i=1;i<xref.length;i++)pdf+=String(xref[i]).padStart(10,'0')+' 00000 n \n';
 pdf+='trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF';
 return Buffer.from(pdf,'latin1');
}
export function setupMembros(db,{uid,json,body,limit}){
 const addCol=(table,col,def)=>{if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name===col))db.exec('ALTER TABLE '+table+' ADD COLUMN '+col+' '+def)};
 addCol('courses','terms','TEXT NOT NULL DEFAULT ""');
 addCol('courses','watermark','INTEGER NOT NULL DEFAULT 1');
 addCol('courses','support_email','TEXT NOT NULL DEFAULT ""');
 addCol('lessons','status',"TEXT NOT NULL DEFAULT 'published'");
 addCol('courses','comment_moderation','INTEGER NOT NULL DEFAULT 0');
 // B10 — certificado versionado: o código e a grade da emissão nunca mudam,
 // mesmo que o curso seja editado depois.
 db.exec('CREATE TABLE IF NOT EXISTS certificates(course_id TEXT NOT NULL,user_id TEXT NOT NULL,curriculum_version INTEGER NOT NULL,code TEXT NOT NULL UNIQUE,issued_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(course_id,user_id))');
 db.exec('CREATE TABLE IF NOT EXISTS lesson_progress(user_id TEXT NOT NULL,lesson_id TEXT NOT NULL,position_seconds INTEGER NOT NULL DEFAULT 0,completed INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,lesson_id))'); // criada pelo learning; redeclarada para o certificado funcionar isolado
 db.exec('CREATE TABLE IF NOT EXISTS lesson_comments(id TEXT PRIMARY KEY,lesson_id TEXT NOT NULL REFERENCES lessons(id),user_id TEXT NOT NULL REFERENCES users(id),body TEXT NOT NULL,deleted INTEGER NOT NULL DEFAULT 0,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 addCol('lesson_comments','status',"TEXT NOT NULL DEFAULT 'approved'");
 addCol('lesson_comments','moderation_reply','TEXT');
 db.exec('CREATE TABLE IF NOT EXISTS terms_acceptance(course_id TEXT NOT NULL REFERENCES courses(id),user_id TEXT NOT NULL REFERENCES users(id),terms_hash TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(course_id,user_id))');
 const acesso=(user,courseId,ownerId)=>ownerId===user.id||!!db.prepare("SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND (expires_at IS NULL OR expires_at>datetime('now'))").get(courseId,user.id);
 try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}
 const aula=id=>db.prepare('SELECT l.id,m.course_id,c.owner_id FROM lessons l JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=?').get(id);
 const hashTerms=t=>{let h=0;for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return String(h)};
 return async function membros(req,res,path,parts,user){
  const m=req.method;
  // Verificação pública do certificado: o código é a credencial, sem login.
  if(parts[2]==='certificado'&&parts[3]){
   const cert=db.prepare('SELECT ct.*,c.title curso,u.name aluno FROM certificates ct JOIN courses c ON c.id=ct.course_id JOIN users u ON u.id=ct.user_id WHERE ct.code=?').get(String(parts[3]).toUpperCase());
   if(!cert)return json(res,404,{valido:false,error:'Certificado não encontrado'});
   return json(res,200,{valido:true,curso:cert.curso,aluno:cert.aluno,emitido_em:cert.issued_at,grade_curricular:'v'+cert.curriculum_version});
  }
  if(!user)return json(res,401,{error:'Login obrigatório'});
  if(parts[3]==='curso'&&parts[4]){
   const c=db.prepare('SELECT id,owner_id,title,terms,watermark,support_email,comment_moderation FROM courses WHERE id=?').get(parts[4]);
   if(!c)return json(res,404,{error:'Curso não encontrado'});
   if(parts[5]==='config'){
    if(c.owner_id!==user.id)return json(res,403,{error:'Curso não pertence à sua conta'});
    if(m==='PUT'){
     const b=await body(req);
     if(typeof b.terms!=='undefined')db.prepare('UPDATE courses SET terms=? WHERE id=?').run(String(b.terms||'').slice(0,20000),c.id);
     if(typeof b.watermark!=='undefined')db.prepare('UPDATE courses SET watermark=? WHERE id=?').run(b.watermark?1:0,c.id);
     if(typeof b.comment_moderation!=='undefined')db.prepare('UPDATE courses SET comment_moderation=? WHERE id=?').run(b.comment_moderation?1:0,c.id);
     if(typeof b.support_email!=='undefined'){const v=String(b.support_email||'').trim().slice(0,200);if(v&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return json(res,400,{error:'E-mail de suporte inválido'});db.prepare('UPDATE courses SET support_email=? WHERE id=?').run(v,c.id)}
     const up=db.prepare('SELECT terms,watermark,support_email,comment_moderation FROM courses WHERE id=?').get(c.id);
     return json(res,200,{ok:true,terms:up.terms,watermark:!!up.watermark,support_email:up.support_email,comment_moderation:!!up.comment_moderation});
    }
    return json(res,405,{error:'Método inválido'});
   }
   if(!acesso(user,c.id,c.owner_id))return json(res,403,{error:'Sem acesso ao curso'});
   if(parts[5]==='certificado.pdf'&&m==='GET'){
    const tot=db.prepare("SELECT COUNT(*) n FROM lessons l JOIN course_modules cm ON cm.id=l.module_id WHERE cm.course_id=? AND COALESCE(l.status,'published')='published'").get(c.id).n;
    const feitas=db.prepare("SELECT COUNT(*) n FROM lesson_progress lp JOIN lessons l ON lp.lesson_id=l.id JOIN course_modules cm ON cm.id=l.module_id WHERE cm.course_id=? AND lp.user_id=? AND lp.completed=1 AND COALESCE(l.status,'published')='published'").get(c.id,user.id).n;
    const dono=c.owner_id===user.id;
    const jaEmitido=db.prepare('SELECT 1 x FROM certificates WHERE course_id=? AND user_id=?').get(c.id,user.id);
    if(!dono&&!jaEmitido&&!(tot>0&&feitas>=tot))return json(res,403,{error:'O certificado é liberado ao concluir 100% das aulas.'});
    const owner=db.prepare('SELECT name FROM users WHERE id=?').get(c.owner_id);
    const brand=db.prepare('SELECT brand_name FROM user_brand WHERE user_id=?').get(c.owner_id);
    const codigo=createHash('sha256').update('cert:'+c.id+':'+(dono?c.owner_id:user.id)).digest('hex').slice(0,12).toUpperCase();
    // Emite uma vez: edições futuras do curso não invalidam nem alteram o certificado.
    db.prepare('INSERT OR IGNORE INTO certificates(course_id,user_id,curriculum_version,code) VALUES(?,?,?,?)').run(c.id,user.id,tot,codigo);
    const emitido=db.prepare('SELECT curriculum_version,issued_at FROM certificates WHERE course_id=? AND user_id=?').get(c.id,user.id);
    const pdf=pdfCertificado({nome:user.name,curso:c.title,marca:(brand&&brand.brand_name)||owner.name,data:new Date(emitido.issued_at.replace(' ','T')+'Z').toLocaleDateString('pt-BR'),codigo});
    res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="certificado.pdf"','Content-Length':pdf.length,'Cache-Control':'private, no-store'});
    return res.end(pdf);
   }
   if(m==='GET'){
    const acc=db.prepare('SELECT terms_hash FROM terms_acceptance WHERE course_id=? AND user_id=?').get(c.id,user.id);
    return json(res,200,{curso:{id:c.id,title:c.title},termos:c.terms,aceito:!c.terms||(!!acc&&acc.terms_hash===hashTerms(c.terms)),watermark:!!c.watermark,suporte:c.support_email,moderacao:!!c.comment_moderation});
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
    const produtor=l.owner_id===user.id;
    const rows=produtor
     ?db.prepare("SELECT cm.id,cm.body,cm.status,cm.moderation_reply,cm.created_at,cm.user_id,u.name,1 proprio0 FROM lesson_comments cm JOIN users u ON u.id=cm.user_id WHERE cm.lesson_id=? AND cm.deleted=0 ORDER BY cm.created_at").all(l.id).map(r=>({...r,proprio:r.user_id===user.id}))
     :db.prepare("SELECT cm.id,cm.body,cm.status,cm.moderation_reply,cm.created_at,cm.user_id,u.name,cm.user_id=? proprio FROM lesson_comments cm JOIN users u ON u.id=cm.user_id WHERE cm.lesson_id=? AND cm.deleted=0 AND (cm.status='approved' OR cm.user_id=?) ORDER BY cm.created_at").all(user.id,l.id,user.id);
    return json(res,200,{comentarios:rows,produtor});
   }
   if(parts[6]==='moderar'&&m==='POST'){
    if(l.owner_id!==user.id)return json(res,403,{error:'Só o produtor modera comentários'});
    const b=await body(req),ids=Array.isArray(b.ids)?b.ids.map(String).slice(0,100):[],acao=b.acao==='recusar'?'rejected':'approved',resp=String(b.resposta||'').trim();
    if(!ids.length)return json(res,400,{error:'Informe os comentários (lote de até 100)'});
    if(resp.length>300)return json(res,400,{error:'Resposta da moderação: até 300 caracteres'});
    let n=0;const up=db.prepare("UPDATE lesson_comments SET status=?,moderation_reply=? WHERE id=? AND lesson_id=? AND deleted=0");
    for(const cid of ids)n+=up.run(acao,resp||null,cid,l.id).changes;
    return json(res,200,{ok:true,moderados:n});
   }
   if(m==='POST'){
    if(limit(req,'membros-comentar',30,600000))return json(res,429,{error:'Muitos comentários. Tente mais tarde.'});
    const b=await body(req),texto=String(b.body||'').trim().slice(0,2000);
    if(texto.length<2)return json(res,400,{error:'Comentário vazio'});
    const cursoMod=db.prepare('SELECT comment_moderation FROM courses WHERE id=?').get(l.course_id);
    const pendente=cursoMod&&cursoMod.comment_moderation&&l.owner_id!==user.id;
    const id=uid();db.prepare("INSERT INTO lesson_comments(id,lesson_id,user_id,body,status) VALUES(?,?,?,?,?)").run(id,l.id,user.id,texto,pendente?'pending':'approved');
    return json(res,201,{id,status:pendente?'pending':'approved',aviso:pendente?'Comentário enviado para moderação do produtor.':undefined});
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
