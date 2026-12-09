// Visão geral do produtor: KPIs de vendas e alunos com comparação ao período anterior e série diária.
const reply=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const dia=ms=>new Date(ms).toISOString().slice(0,10);
export function setupOverview(db,{now=()=>Date.now()}={}){
 // bump_cents é criada pelo checkout; garantimos aqui porque este módulo sobe antes dele no boot.
 if(!db.prepare('PRAGMA table_info(orders)').all().some(c=>c.name==='bump_cents'))db.exec('ALTER TABLE orders ADD COLUMN bump_cents INTEGER NOT NULL DEFAULT 0');
 const vendasDia=db.prepare("SELECT substr(o.created_at,1,10) d,COUNT(*) n,COALESCE(SUM(o.amount_cents),0) v FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.created_at>=? AND o.created_at<? GROUP BY d");
 const matriculasDia=db.prepare("SELECT substr(e.created_at,1,10) d,COUNT(*) n FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE c.owner_id=? AND e.user_id<>c.owner_id AND e.created_at>=? AND e.created_at<? GROUP BY d");
 const ativos7d=db.prepare("SELECT COUNT(DISTINCT lp.user_id) n FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE c.owner_id=? AND lp.user_id<>c.owner_id AND lp.updated_at>=datetime('now','-7 days')");
 const ativos7dAntes=db.prepare("SELECT COUNT(DISTINCT lp.user_id) n FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE c.owner_id=? AND lp.user_id<>c.owner_id AND lp.updated_at>=datetime('now','-14 days') AND lp.updated_at<datetime('now','-7 days')");
 const bumps30=db.prepare("SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN o.bump_cents>0 THEN 1 ELSE 0 END),0) combump,COALESCE(SUM(o.bump_cents),0) receita FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.created_at>=? AND o.created_at<?");
 const meusCursos=db.prepare('SELECT id,title FROM courses WHERE owner_id=? ORDER BY title,id');
 const matriculasCurso=db.prepare('SELECT COUNT(*) n FROM enrollments WHERE course_id=? AND user_id<>?');
 const aulasCurso=db.prepare('SELECT l.id FROM lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.course_id=?');
 const concluintesCurso=db.prepare("SELECT COUNT(DISTINCT e.user_id) n FROM enrollments e WHERE e.course_id=? AND e.user_id<>? AND NOT EXISTS(SELECT 1 FROM lessons l JOIN course_modules m ON m.id=l.module_id WHERE m.course_id=e.course_id AND COALESCE((SELECT lp.completed FROM lesson_progress lp WHERE lp.user_id=e.user_id AND lp.lesson_id=l.id),0)<>1)");
 return (req,res,user)=>{
  if(!user)return reply(res,401,{error:'Login obrigatório'});
  if(req.method!=='GET')return reply(res,405,{error:'Método inválido'});
  const fim=new Date(now()+86400000);fim.setUTCHours(0,0,0,0);
  const ini30=new Date(fim-30*86400000),ini60=new Date(fim-60*86400000);
  const iso=d=>d.toISOString().slice(0,19).replace('T',' ');
  const soma=(rows,campo)=>rows.reduce((a,r)=>a+r[campo],0);
  const v30=vendasDia.all(user.id,iso(ini30),iso(fim)),v60=vendasDia.all(user.id,iso(ini60),iso(ini30));
  const m30=matriculasDia.all(user.id,iso(ini30),iso(fim)),m60=matriculasDia.all(user.id,iso(ini60),iso(ini30));
  const variacao=(atual,antes)=>antes>0?Math.round((atual-antes)*100/antes):null;
  const mapaV=new Map(v30.map(r=>[r.d,r])),mapaM=new Map(m30.map(r=>[r.d,r.n]));
  const serie=[];for(let i=29;i>=0;i--){const d=dia(fim-1-i*86400000);serie.push({date:d,pedidos:mapaV.get(d)?.n||0,receita_cents:mapaV.get(d)?.v||0,matriculas:mapaM.get(d)||0})}
  const top=meusCursos.all(user.id).map(c=>{
   const matriculas=matriculasCurso.get(c.id,user.id).n;
   const aulas=aulasCurso.all(c.id).length;
   const concluintes=aulas?concluintesCurso.get(c.id,user.id).n:0;
   return {id:c.id,title:c.title,matriculas,conclusao_pct:matriculas&&aulas?Math.round(concluintes*100/matriculas):null};
  }).sort((a,b)=>b.matriculas-a.matriculas).slice(0,5);
  const pedidos30=soma(v30,'n'),pedidos60=soma(v60,'n'),receita30=soma(v30,'v'),receita60=soma(v60,'v');
  const mat30=soma(m30,'n'),mat60=soma(m60,'n');
  return reply(res,200,{
   bumps:(()=>{const b=bumps30.get(user.id,iso(ini30),iso(fim));return {receita_30d_cents:b.receita,pedidos_com_bump_30d:b.combump,adesao_pct:b.total?Math.round(b.combump*100/b.total):null}})(),
   cards:{
    receita_30d_cents:receita30,receita_var_pct:variacao(receita30,receita60),
    pedidos_30d:pedidos30,pedidos_var_pct:variacao(pedidos30,pedidos60),
    matriculas_30d:mat30,matriculas_var_pct:variacao(mat30,mat60),
    ativos_7d:ativos7d.get(user.id).n,ativos_var_pct:variacao(ativos7d.get(user.id).n,ativos7dAntes.get(user.id).n)
   },
   serie,top_cursos:top,
   aviso:'Valores de pedidos registrados na plataforma (demonstração/sandbox); não representam liquidação real. Variações comparativas com os 30 dias anteriores; “—” quando não há base de comparação.'
  });
 };
}
