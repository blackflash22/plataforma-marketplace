// Colaboradores da conta do produtor: convite, aceite, revogação e acesso por papel.
const ROLES={admin:'Acesso total (exceto dados bancários)',financeiro:'Vê saldo e movimentações',suporte:'Vê alunos e comentários'};
export function setupColaboradores(db,{uid,json,body}){
 db.exec("CREATE TABLE IF NOT EXISTS withdrawals(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,amount_cents INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'simulado',created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 db.exec("CREATE TABLE IF NOT EXISTS collaborators(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),user_id TEXT NOT NULL REFERENCES users(id),role TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pendente',created_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(owner_id,user_id))");
 const papel=(ownerId,userId)=>{const r=db.prepare("SELECT role FROM collaborators WHERE owner_id=? AND user_id=? AND status='ativo'").get(ownerId,userId);return r?r.role:null};
 const saldo=ownerId=>{
  const v=db.prepare("SELECT COUNT(*) qty,COALESCE(SUM(o.producer_net_cents),0) liquido FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.status='paid'").get(ownerId);
  const s=db.prepare('SELECT COALESCE(SUM(amount_cents),0) s FROM withdrawals WHERE owner_id=?').get(ownerId).s;
  return {vendas_pagas:v.qty,liquido_cents:v.liquido,sacado_cents:s,disponivel_cents:v.liquido-s};
 };
 return async function colaboradores(req,res,path,me){
  const m=req.method;
  if(!me)return json(res,401,{error:'Login obrigatório'});
  if(path==='/api/painel/colaboradores'){
   if(m==='GET'){
    const rows=db.prepare('SELECT c.id,c.user_id,c.role,c.status,c.created_at,u.name,u.email FROM collaborators c JOIN users u ON u.id=c.user_id WHERE c.owner_id=? ORDER BY c.created_at DESC').all(me.id);
    return json(res,200,{colaboradores:rows,papeis:ROLES});
   }
   if(m==='POST'){
    const b=await body(req),u=db.prepare('SELECT id FROM users WHERE email=?').get(String(b.email||'').trim().toLowerCase());
    if(!u)return json(res,404,{error:'Nenhuma conta com esse e-mail. A pessoa precisa se cadastrar primeiro.'});
    if(u.id===me.id)return json(res,400,{error:'Você já é o dono da conta'});
    if(!ROLES[b.role])return json(res,400,{error:'Papel inválido: admin, financeiro ou suporte'});
    const existing=db.prepare('SELECT id,status FROM collaborators WHERE owner_id=? AND user_id=?').get(me.id,u.id);
    if(existing&&existing.status!=='revogado')return json(res,409,{error:'Já existe convite para essa pessoa'});
    if(existing)db.prepare("UPDATE collaborators SET role=?,status='pendente',created_at=CURRENT_TIMESTAMP WHERE id=?").run(b.role,existing.id);
    else db.prepare("INSERT INTO collaborators(id,owner_id,user_id,role) VALUES(?,?,?,?)").run(uid(),me.id,u.id,b.role);
    return json(res,201,{ok:true,aviso:'Convite criado. A pessoa aceita no painel dela (convite sem e-mail real, fluxo simulado).'});
   }
   if(m==='DELETE'){
    const b=await body(req);
    const r=db.prepare("UPDATE collaborators SET status='revogado' WHERE owner_id=? AND user_id=?").run(me.id,String(b.user_id||''));
    return r.changes?json(res,200,{ok:true}):json(res,404,{error:'Colaborador não encontrado'});
   }
   return json(res,405,{error:'Método inválido'});
  }
  if(path==='/api/colab/convites'){
   if(m==='GET'){
    const rows=db.prepare("SELECT c.id,c.role,c.created_at,u.name dono,u.email dono_email FROM collaborators c JOIN users u ON u.id=c.owner_id WHERE c.user_id=? AND c.status='pendente'").all(me.id);
    const ativos=db.prepare("SELECT c.owner_id,c.role,u.name dono FROM collaborators c JOIN users u ON u.id=c.owner_id WHERE c.user_id=? AND c.status='ativo'").all(me.id);
    return json(res,200,{convites:rows,contas:ativos,papeis:ROLES});
   }
   if(m==='POST'){
    const b=await body(req);
    const c=db.prepare("SELECT * FROM collaborators WHERE id=? AND user_id=? AND status='pendente'").get(String(b.id||''),me.id);
    if(!c)return json(res,404,{error:'Convite não encontrado'});
    db.prepare('UPDATE collaborators SET status=? WHERE id=?').run(b.accept?'ativo':'revogado',c.id);
    return json(res,200,{ok:true,status:b.accept?'ativo':'recusado'});
   }
   return json(res,405,{error:'Método inválido'});
  }
  if(path==='/api/colab/financeiro'&&m==='GET'){
   const ownerId=String(new URL(req.url,'http://localhost').searchParams.get('owner_id')||'');
   const r=papel(ownerId,me.id);
   if(r!=='admin'&&r!=='financeiro')return json(res,403,{error:'Sem acesso ao financeiro dessa conta'});
   return json(res,200,{saldo:saldo(ownerId)});
  }
  if(path==='/api/colab/alunos'&&m==='GET'){
   const ownerId=String(new URL(req.url,'http://localhost').searchParams.get('owner_id')||'');
   const r=papel(ownerId,me.id);
   if(r!=='admin'&&r!=='suporte')return json(res,403,{error:'Sem acesso aos alunos dessa conta'});
   const rows=db.prepare('SELECT c.title curso,u.name,u.email FROM enrollments e JOIN courses c ON c.id=e.course_id JOIN users u ON u.id=e.user_id WHERE c.owner_id=? ORDER BY c.title,u.name LIMIT 200').all(ownerId);
   return json(res,200,{alunos:rows});
  }
  return json(res,404,{error:'Rota não encontrada'});
 };
}
