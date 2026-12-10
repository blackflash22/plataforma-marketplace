const send=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
const percentage=(part,total)=>total?Math.round(part*100/total):0;
const ageMs=value=>{if(!value)return NaN;const s=String(value).trim().replace(' ','T');return Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(s)?s:s+'Z')};
export function setupEducationAnalytics(db,{now=()=>Date.now()}={}){
 const courseQuery=db.prepare('SELECT id,title FROM courses WHERE owner_id=? ORDER BY title,id');
 const enrolledQuery=db.prepare('SELECT user_id FROM enrollments WHERE course_id=? AND user_id<>?');
 const lessonsQuery=db.prepare('SELECT l.id,l.title,m.title AS module_title,m.position AS module_position,l.position AS lesson_position FROM lessons l JOIN course_modules m ON l.module_id=m.id WHERE m.course_id=? ORDER BY m.position,m.id,l.position,l.id');
 const activityQuery=db.prepare('SELECT lp.user_id,lp.lesson_id,lp.completed,lp.position_seconds,lp.updated_at FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN enrollments e ON e.course_id=m.course_id AND e.user_id=lp.user_id WHERE m.course_id=?');
 return async(req,res,path,url,user)=>{
  if(!user)return send(res,401,{error:'Login obrigatório'});
  if(path!=='/api/analytics/education'||req.method!=='GET')return send(res,404,{error:'Rota não encontrada'});
  const selected=url.searchParams.get('course_id')||'';
  const all=courseQuery.all(user.id);
  if(selected&&!all.some(c=>c.id===selected))return send(res,403,{error:'Curso não encontrado ou sem permissão'});
  const courses=(selected?all.filter(c=>c.id===selected):all).map(c=>{
   const members=enrolledQuery.all(c.id,user.id),memberIds=new Set(members.map(m=>m.user_id));
   const lessons=lessonsQuery.all(c.id),progress=activityQuery.all(c.id),byUser=new Map();
   for(const p of progress){if(!memberIds.has(p.user_id))continue;let map=byUser.get(p.user_id);if(!map){map=new Map();byUser.set(p.user_id,map)}map.set(p.lesson_id,p)}
   let startedStudents=0,completedStudents=0,active7d=0,inactive7d=0,continuedStudents=0;
   const nowMs=now(),limit=nowMs-7*86400000;
   for(const member of members){
    const records=byUser.get(member.user_id)||new Map();
    if(!records.size)continue;
    startedStudents++;
    if(records.size>=2)continuedStudents++;
    if(lessons.length>0&&lessons.every(l=>records.get(l.id)?.completed===1))completedStudents++;
    const latest=Math.max(...[...records.values()].map(p=>ageMs(p.updated_at)).filter(Number.isFinite));
    if(Number.isFinite(latest)&&latest>=limit&&latest<=nowMs+300000)active7d++;
    else inactive7d++;
   }
   const lessonStats=lessons.map((l,i)=>{
    let started=0,completed=0,stopped=0,inactive=0,nextStarted=0;
    const next=lessons[i+1];
    for(const member of members){
     const rec=byUser.get(member.user_id)?.get(l.id);
     if(!rec)continue;
     started++;
     if(rec.completed===1)completed++;else{stopped++;const update=ageMs(rec.updated_at);if(Number.isFinite(update)&&update<limit)inactive++}
     if(next&&byUser.get(member.user_id)?.has(next.id))nextStarted++;
    }
    return {id:l.id,title:l.title,module_title:l.module_title,position:i+1,started,completed,incomplete:stopped,inactive_incomplete_7d:inactive,completion_rate:percentage(completed,started),next_started:next?nextStarted:null,next_rate:next?percentage(nextStarted,started):null};
   });
   return {
    id:c.id,title:c.title,lessons:lessons.length,enrolled:members.length,
    started:startedStudents,not_started:members.length-startedStudents,
    completed:completedStudents,completion_rate:percentage(completedStudents,members.length),
    active_7d:active7d,inactive_7d:inactive7d,
    continued:continuedStudents,continuation_rate:percentage(continuedStudents,startedStudents),
    lesson_stats:lessonStats
   };
  });
  const totals=courses.reduce((a,c)=>{for(const k of ['enrolled','started','not_started','completed','active_7d','inactive_7d','continued'])a[k]+=c[k];return a},{enrolled:0,started:0,not_started:0,completed:0,active_7d:0,inactive_7d:0,continued:0});
  return send(res,200,{courses,totals,definitions:{
   scope:'Matrículas de alunos por curso (a conta da produtora não entra nas contagens); não são alunos únicos entre cursos.',
   completion:'Todas as aulas do curso marcadas como concluídas / matrículas, somente cursos com aulas.',
   activity:'Acesso com ao menos uma atualização de progresso nos últimos 7 dias; não mede presença em vídeo.',
   inactivity:'Aluno com progresso salvo, mas sem atualizações nos últimos 7 dias; não comprova abandono.',
   continuation:'Alunos com progresso em 2 ou mais aulas / alunos com algum progresso; não representa retenção por coorte.',
   per_lesson:'Incompleta: progresso registrado sem conclusão. Próxima: aluno iniciou a aula seguinte após ter registro nesta aula (não implica ordem temporal).'
  }});
 };
}
