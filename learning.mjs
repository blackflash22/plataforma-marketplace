const respond=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
async function jsonBody(req){
 let raw='';
 for await(const chunk of req){raw+=chunk;if(raw.length>16000)throw Error('Excesso de dados')}
 try{return JSON.parse(raw||'{}')}catch{throw Error('JSON inválido')}
}
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const statuses=new Set(['all','demo_approved','pending_provider','paid']);
export function setupLearning(db){
 db.exec('CREATE TABLE IF NOT EXISTS lesson_progress(user_id TEXT NOT NULL REFERENCES users(id),lesson_id TEXT NOT NULL REFERENCES lessons(id),position_seconds INTEGER NOT NULL DEFAULT 0,completed INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,lesson_id))');
 try{db.exec("ALTER TABLE lessons ADD COLUMN status TEXT NOT NULL DEFAULT 'published'")}catch{}
 const lesson=db.prepare('SELECT l.id,l.status,m.course_id,c.owner_id FROM lessons l JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=?');
 const access=(user,courseId,ownerId)=>ownerId===user.id||!!db.prepare("SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND (expires_at IS NULL OR expires_at>datetime('now'))").get(courseId,user.id);
 try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}
 // Job de expiração: o corte é aplicado na leitura (toda rota de acesso checa expires_at);
 // esta varredura periódica registra quantas matrículas estão vencidas no momento.
 const sweep=()=>{try{const n=db.prepare("SELECT COUNT(*) n FROM enrollments WHERE expires_at IS NOT NULL AND expires_at<=datetime('now')").get().n;if(n)console.info('[expiracao] matriculas vencidas bloqueadas: '+n)}catch{}};
 sweep();setInterval(sweep,6*3600000).unref();
 async function handle(req,res,path,url,user){
  if(!user)return respond(res,401,{error:'Login necessário'});
  if(path==='/api/learning/progress'&&req.method==='GET'){
   const cid=String(url.searchParams.get('course_id')||'');
   const course=db.prepare('SELECT owner_id FROM courses WHERE id=?').get(cid);
   if(!course)return respond(res,404,{error:'Curso não encontrado'});
   if(!access(user,cid,course.owner_id))return respond(res,403,{error:'Sem acesso ao curso'});
   const rows=db.prepare('SELECT lp.lesson_id,lp.position_seconds,lp.completed,lp.updated_at FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id JOIN course_modules m ON m.id=l.module_id WHERE lp.user_id=? AND m.course_id=?').all(user.id,cid);
   return respond(res,200,{progress:rows});
  }
  if(path==='/api/learning/progress'&&req.method==='PUT'){
   const b=await jsonBody(req),l=lesson.get(String(b.lesson_id||''));
   if(!l)return respond(res,404,{error:'Aula não encontrada'});
   if(!access(user,l.course_id,l.owner_id))return respond(res,403,{error:'Sem matrícula'});
   if(l.status&&l.status!=='published'&&l.owner_id!==user.id)return respond(res,404,{error:'Aula não encontrada'});
   const pos=Number(b.position_seconds),done=b.completed;
   if(!Number.isSafeInteger(pos)||pos<0||pos>86400||typeof done!=='boolean')return respond(res,400,{error:'Progresso inválido'});
   db.prepare("INSERT INTO lesson_progress(user_id,lesson_id,position_seconds,completed) VALUES(?,?,?,?) ON CONFLICT(user_id,lesson_id) DO UPDATE SET position_seconds=excluded.position_seconds,completed=excluded.completed,updated_at=CURRENT_TIMESTAMP").run(user.id,l.id,pos,Number(done));
   return respond(res,200,{ok:true,lesson_id:l.id,position_seconds:pos,completed:done});
  }
  if(path==='/api/learning/students'&&req.method==='GET'){
   const courseId=url.searchParams.get('course_id')||'';
   const courses=db.prepare('SELECT id,title FROM courses WHERE owner_id=? ORDER BY title').all(user.id);
   if(courseId&&!courses.some(c=>c.id===courseId))return respond(res,403,{error:'Curso não pertence à sua conta'});
   const chosen=courseId?courses.filter(c=>c.id===courseId):courses;
   const rows=[];
   for(const c of chosen){
    const enrolled=db.prepare('SELECT u.id,u.name,u.email FROM enrollments e JOIN users u ON u.id=e.user_id WHERE e.course_id=? AND e.user_id<>? ORDER BY u.name').all(c.id,user.id);
    const total=db.prepare("SELECT COUNT(*) n FROM lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.course_id=? AND COALESCE(l.status,'published')='published'").get(c.id).n;
    const done=db.prepare('SELECT COUNT(*) n FROM lesson_progress lp JOIN lessons l ON lp.lesson_id=l.id JOIN course_modules m ON m.id=l.module_id WHERE m.course_id=? AND lp.user_id=? AND lp.completed=1');
    for(const u of enrolled){
     const n=done.get(c.id,u.id).n;
     rows.push({course_id:c.id,course_title:c.title,user_id:u.id,name:u.name,email:u.email,completed:n,lessons:total,percentage:total?Math.round(n/total*100):0});
    }
   }
   return respond(res,200,{courses,students:rows});
  }
  if(path==='/api/learning/students/detail'&&req.method==='GET'){
   const cid=String(url.searchParams.get('course_id')||''),uid=String(url.searchParams.get('user_id')||'');
   const course=db.prepare('SELECT id,title,owner_id FROM courses WHERE id=?').get(cid);
   if(!course)return respond(res,404,{error:'Curso não encontrado'});
   if(course.owner_id!==user.id)return respond(res,403,{error:'Curso não pertence à sua conta'});
   const student=db.prepare('SELECT id,name,email FROM users WHERE id=?').get(uid);
   if(!student)return respond(res,404,{error:'Aluno não encontrado'});
   const enrollment=db.prepare('SELECT expires_at FROM enrollments WHERE course_id=? AND user_id=?').get(cid,uid);
   if(!enrollment)return respond(res,404,{error:'Matrícula não encontrada neste curso'});
   const grantLabels={payment:'Compra',producer_invite:'Convite do produtor',producer_demo:'Demonstração',group:'Grupo de alunos',manual:'Concessão manual',scholarship:'Bolsa integral'};
   const stateLabels={active:'ativa',grace:'em carência (atraso)',canceled:'cancelada, vale até o fim do período',revoked:'revogada',blocked:'bloqueada'};
   const grants=db.prepare("SELECT source,source_id,COALESCE(state,'active') state,valid_until,state_reason,state_actor,created_at FROM enrollment_grants WHERE course_id=? AND user_id=? ORDER BY created_at").all(cid,uid).map(g=>({source:g.source,label:grantLabels[g.source]||g.source,state:g.state,state_label:stateLabels[g.state]||g.state,valid_until:g.valid_until,state_reason:g.state_reason,state_actor:g.state_actor,created_at:g.created_at}));
   const orders=db.prepare('SELECT o.id,o.status,o.amount_cents,o.created_at,p.title FROM orders o JOIN product_courses pc ON pc.product_id=o.product_id JOIN products p ON p.id=o.product_id WHERE pc.course_id=? AND o.buyer_email=? ORDER BY o.created_at DESC').all(cid,student.email);
   const lp=db.prepare('SELECT lp.updated_at,lp.position_seconds,lp.completed,l.title FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id JOIN course_modules m ON m.id=l.module_id WHERE m.course_id=? AND lp.user_id=?');
   const prog=lp.all(cid,uid);
   const last=prog.filter(r=>r.position_seconds>0||r.completed).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))[0]||null;
   const now=db.prepare("SELECT datetime('now') n").get().n;
   const expired=enrollment.expires_at&&enrollment.expires_at<=now;
   const blocked=!expired&&!grants.length?'Matrícula sem concessão ativa (acesso bloqueado)':expired?'Matrícula vencida em '+enrollment.expires_at.slice(0,10):null;
   const support=db.prepare('SELECT category,status,message,created_at FROM feedback WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(uid);
   return respond(res,200,{student:{name:student.name,email:student.email},course_title:course.title,enrollment:{expires_at:enrollment.expires_at,situation:expired?'vencida':'ativa',blocked},grants,orders,activity:{last_seen:last?last.updated_at:null,last_lesson:last?last.title:null,started:prog.filter(r=>!r.completed&&r.position_seconds>0).length,completed:prog.filter(r=>r.completed).length},support});
  }
  if(path==='/api/learning/students'&&req.method==='DELETE'){
   const b=await jsonBody(req),cid=String(b.course_id||''),uid=String(b.user_id||'');
   if(!db.prepare('SELECT 1 FROM courses WHERE id=? AND owner_id=?').get(cid,user.id))return respond(res,403,{error:'Curso não pertence à sua conta'});
   if(uid===user.id)return respond(res,409,{error:'O acesso do dono ao próprio curso não pode ser revogado'});
   const grants=db.prepare("SELECT source FROM enrollment_grants WHERE course_id=? AND user_id=?").all(cid,uid);
   if(grants.some(g=>g.source==='payment'))return respond(res,409,{error:'Matrícula de pagamento: exige fluxo de reembolso/revogação validado'});
   db.exec('BEGIN IMMEDIATE');
   try{
    db.prepare("DELETE FROM enrollment_grants WHERE course_id=? AND user_id=? AND source='producer_demo'").run(cid,uid);
    const remains=db.prepare('SELECT 1 FROM enrollment_grants WHERE course_id=? AND user_id=?').get(cid,uid);
    if(!remains)db.prepare('DELETE FROM enrollments WHERE course_id=? AND user_id=?').run(cid,uid);
    db.exec('COMMIT');return respond(res,200,{ok:true,notice:'Acesso de demonstração revogado, quando não havia outras concessões'});
   }catch(e){db.exec('ROLLBACK');throw e}
  }
  if(path==='/api/reports/sales'&&req.method==='GET'){
   const from=url.searchParams.get('from')||'',to=url.searchParams.get('to')||'',status=url.searchParams.get('status')||'all';
   if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to)||!statuses.has(status))return respond(res,400,{error:'Filtros de período ou status inválidos'});
   const rows=db.prepare("SELECT o.id,o.product_id,p.title,o.buyer_name,o.amount_cents,o.platform_fee_cents,o.affiliate_fee_cents,o.producer_net_cents,o.status,o.created_at FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND (?='' OR o.created_at>=?) AND (?='' OR o.created_at<?) AND (?='all' OR o.status=?) ORDER BY o.created_at DESC,o.id DESC LIMIT 1000").all(user.id,from,from,to,to+'T23:59:59.999Z',status,status);
   // SQLite datetime default is 'YYYY-MM-DD HH:MM:SS' (space); upper bound uses ' YYYY...' to include last day.
   const totals=rows.reduce((a,r)=>{a.count++;a.gross+=r.amount_cents;a.fees+=r.platform_fee_cents;a.affiliate+=r.affiliate_fee_cents;a.net+=r.producer_net_cents;return a},{count:0,gross:0,fees:0,affiliate:0,net:0});
   return respond(res,200,{filters:{from,to,status},totals,orders:rows,limited:rows.length===1000,notice:'Valores de pedidos locais (demonstração/Sandbox), não representam liquidação real'});
  }
  return respond(res,404,{error:'Endpoint não encontrado'});
 }
 return handle;
}
