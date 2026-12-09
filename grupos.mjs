// Grupos de alunos e liberação de cursos por oferta (plano).
export function setupGrupos(db,{uid,json,body}){
 const addCol=(table,col,def)=>{if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name===col))db.exec('ALTER TABLE '+table+' ADD COLUMN '+col+' '+def)};
 addCol('orders','offer_id','TEXT');
 db.exec('CREATE TABLE IF NOT EXISTS offer_courses(offer_id TEXT NOT NULL REFERENCES product_offers(id),course_id TEXT NOT NULL REFERENCES courses(id),PRIMARY KEY(offer_id,course_id))');
 db.exec('CREATE TABLE IF NOT EXISTS enrollment_grants(course_id TEXT NOT NULL,user_id TEXT NOT NULL,source TEXT NOT NULL,source_id TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(course_id,user_id,source,source_id))');
 db.exec('CREATE TABLE IF NOT EXISTS student_groups(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),name TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 db.exec('CREATE TABLE IF NOT EXISTS group_members(group_id TEXT NOT NULL REFERENCES student_groups(id),user_id TEXT NOT NULL REFERENCES users(id),PRIMARY KEY(group_id,user_id))');
 const dono=(id,me)=>db.prepare('SELECT id FROM student_groups WHERE id=? AND owner_id=?').get(id,me.id);
 const cursoMeu=(cid,me)=>db.prepare('SELECT id FROM courses WHERE id=? AND owner_id=?').get(cid,me.id);
 function grantCourseToUser(courseId,userId,source,sourceId){
  db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(courseId,userId);
  return db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(courseId,userId,source,sourceId).changes;
 }
 function revokeGroupCourse(groupId,courseId){
  db.exec('BEGIN IMMEDIATE');
  try{
   const grants=db.prepare("SELECT user_id FROM enrollment_grants WHERE course_id=? AND source='group' AND source_id=?").all(courseId,groupId);
   let revoked=0;
   for(const gRow of grants){
    revoked+=db.prepare("DELETE FROM enrollment_grants WHERE course_id=? AND user_id=? AND source='group' AND source_id=?").run(courseId,gRow.user_id,groupId).changes;
    const resto=db.prepare('SELECT 1 FROM enrollment_grants WHERE course_id=? AND user_id=?').get(courseId,gRow.user_id);
    if(!resto)db.prepare('DELETE FROM enrollments WHERE course_id=? AND user_id=?').run(courseId,gRow.user_id);
   }
   db.exec('COMMIT');return revoked;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return async function grupos(req,res,path,me){
  const m=req.method;
  if(!me)return json(res,401,{error:'Login obrigatório'});
  if(path==='/api/painel/grupos'){
   if(m==='GET'){
    const rows=db.prepare('SELECT g.id,g.name,g.created_at,(SELECT COUNT(*) FROM group_members gm WHERE gm.group_id=g.id) membros FROM student_groups g WHERE g.owner_id=? ORDER BY g.created_at DESC').all(me.id);
    return json(res,200,{grupos:rows});
   }
   if(m==='POST'){
    const b=await body(req),name=String(b.name||'').trim().slice(0,80);
    if(name.length<2)return json(res,400,{error:'Nome do grupo obrigatório'});
    const id=uid();db.prepare('INSERT INTO student_groups(id,owner_id,name) VALUES(?,?,?)').run(id,me.id,name);
    return json(res,201,{id});
   }
   return json(res,405,{error:'Método inválido'});
  }
  if(path==='/api/painel/oferta-cursos'){
   const b=m==='GET'?{offer_id:new URL(req.url,'http://localhost').searchParams.get('offer_id')}:await body(req);
   const o=db.prepare('SELECT o.id,o.product_id FROM product_offers o JOIN products p ON p.id=o.product_id WHERE o.id=? AND p.owner_id=?').get(String(b.offer_id||''),me.id);
   if(!o)return json(res,403,{error:'Oferta não encontrada ou sem permissão'});
   if(m==='GET'){
    const cursos=db.prepare('SELECT id,title FROM courses WHERE owner_id=? ORDER BY title').all(me.id);
    const marc=db.prepare('SELECT course_id FROM offer_courses WHERE offer_id=?').all(o.id).map(r=>r.course_id);
    return json(res,200,{oferta:o.id,cursos:cursos.map(c=>({...c,vinculado:marc.includes(c.id)}))});
   }
   if(m==='PUT'){
    const ids=Array.isArray(b.course_ids)?b.course_ids.map(String).slice(0,50):[];
    for(const cid of ids)if(!cursoMeu(cid,me))return json(res,403,{error:'Curso não pertence à sua conta'});
    db.exec('BEGIN IMMEDIATE');
    try{db.prepare('DELETE FROM offer_courses WHERE offer_id=?').run(o.id);for(const cid of ids)db.prepare('INSERT INTO offer_courses(offer_id,course_id) VALUES(?,?)').run(o.id,cid);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
    return json(res,200,{ok:true,vinculados:ids.length});
   }
   return json(res,405,{error:'Método inválido'});
  }
  const mg=path.match(/^\/api\/painel\/grupos\/([^/]+)(\/(membros|curso))?$/);
  if(!mg)return json(res,404,{error:'Rota não encontrada'});
  if(!dono(mg[1],me))return json(res,403,{error:'Grupo não pertence à sua conta'});
  const gid=mg[1],sub=mg[3];
  if(!sub&&m==='DELETE'){db.prepare('DELETE FROM student_groups WHERE id=?').run(gid);db.prepare('DELETE FROM group_members WHERE group_id=?').run(gid);return json(res,200,{ok:true})}
  if(sub==='membros'){
   if(m==='GET'){
    const rows=db.prepare('SELECT u.id,u.name,u.email FROM group_members gm JOIN users u ON u.id=gm.user_id WHERE gm.group_id=? ORDER BY u.name').all(gid);
    return json(res,200,{membros:rows});
   }
   if(m==='POST'){
    const b=await body(req),u=db.prepare('SELECT id FROM users WHERE email=?').get(String(b.email||'').trim().toLowerCase());
    if(!u)return json(res,404,{error:'Nenhuma conta com esse e-mail. O aluno precisa se cadastrar primeiro.'});
    db.prepare('INSERT OR IGNORE INTO group_members(group_id,user_id) VALUES(?,?)').run(gid,u.id);
    return json(res,200,{ok:true});
   }
   if(m==='DELETE'){
    const b=await body(req);db.prepare('DELETE FROM group_members WHERE group_id=? AND user_id=?').run(gid,String(b.user_id||''));
    return json(res,200,{ok:true});
   }
   return json(res,405,{error:'Método inválido'});
  }
  if(sub==='curso'){
   const b=await body(req),cid=String(b.course_id||'');
   if(!cursoMeu(cid,me))return json(res,403,{error:'Curso não pertence à sua conta'});
   if(m==='POST'){
    const members=db.prepare('SELECT user_id FROM group_members WHERE group_id=?').all(gid);
    let n=0;for(const mm of members)n+=grantCourseToUser(cid,mm.user_id,'group',gid);
    return json(res,200,{ok:true,liberados:n});
   }
   if(m==='DELETE')return json(res,200,{ok:true,revogados:revokeGroupCourse(gid,cid)});
   return json(res,405,{error:'Método inválido'});
  }
  return json(res,405,{error:'Método inválido'});
 };
}
