const reply=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
const day=ms=>new Date(ms).toISOString().slice(0,10);
export function setupEducationTrends(db,{now=()=>Date.now()}={}){
 const courses=db.prepare('SELECT id,title FROM courses WHERE owner_id=? ORDER BY title,id');
 const lessonList=db.prepare('SELECT l.id,l.title,m.title AS module_title FROM lessons l JOIN course_modules m ON l.module_id=m.id WHERE m.course_id=? ORDER BY m.position,m.id,l.position,l.id');
 const countEnrolled=db.prepare('SELECT COUNT(*) n FROM enrollments WHERE course_id=?');
 const eventsByDate=db.prepare('SELECT e.day,e.kind,COUNT(*) n,COUNT(DISTINCT e.user_id) students FROM lesson_playback_events e JOIN lessons l ON l.id=e.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id JOIN enrollments en ON en.course_id=c.id AND en.user_id=e.user_id WHERE e.lesson_id=? AND e.user_id<>c.owner_id AND e.day>=? AND e.day<=? GROUP BY e.day,e.kind HAVING COUNT(DISTINCT e.user_id)>=3 ORDER BY e.day');
 const stops=db.prepare("SELECT e.second_bucket,e.kind,COUNT(*) n,COUNT(DISTINCT e.user_id) students FROM lesson_playback_events e JOIN lessons l ON l.id=e.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id JOIN enrollments en ON en.course_id=c.id AND en.user_id=e.user_id WHERE e.lesson_id=? AND e.user_id<>c.owner_id AND e.day>=? AND e.day<=? AND e.kind IN ('pause','leave') GROUP BY e.second_bucket,e.kind HAVING COUNT(DISTINCT e.user_id)>=3 ORDER BY e.second_bucket");
 const cohort=db.prepare('SELECT COUNT(DISTINCT e.user_id) n FROM lesson_playback_events e JOIN lessons l ON l.id=e.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id JOIN enrollments en ON en.course_id=c.id AND en.user_id=e.user_id WHERE c.owner_id=? AND e.user_id<>c.owner_id AND (?=\'\' OR c.id=?) AND e.day>=? AND e.day<=?');
 const distinctStudents=db.prepare("SELECT COUNT(DISTINCT e.user_id) n FROM lesson_playback_events e JOIN lessons l ON l.id=e.lesson_id JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id JOIN enrollments en ON en.course_id=c.id AND en.user_id=e.user_id WHERE e.lesson_id=? AND e.user_id<>c.owner_id AND e.day>=? AND e.day<=? AND e.kind IN ('pause','leave')");
 return (req,res,url,user)=>{
  if(!user)return reply(res,401,{error:'Login obrigatório'});
  if(req.method!=='GET')return reply(res,405,{error:'Método inválido'});
  const days=Number(url.searchParams.get('days')||14),courseId=url.searchParams.get('course_id')||'';
  if(![7,14,30].includes(days))return reply(res,400,{error:'Período inválido'});
  const own=courses.all(user.id);
  if(courseId&&!own.some(x=>x.id===courseId))return reply(res,403,{error:'Curso sem permissão'});
  const end=day(now()),start=day(now()-(days-1)*86400000);
  const dates=Array.from({length:days},(_,i)=>day(now()-(days-1-i)*86400000));
  const series=new Map(dates.map(d=>[d,{date:d,play:0,pause:0,leave:0,ended:0}]));
  const lessons=[];
  for(const course of (courseId?own.filter(c=>c.id===courseId):own)){
   const enrolled=countEnrolled.get(course.id).n;
   for(const l of lessonList.all(course.id)){
    for(const r of eventsByDate.all(l.id,start,end)){const row=series.get(r.day);if(row)row[r.kind]+=r.n}
    const subjects=distinctStudents.get(l.id,start,end).n;
    const bins=new Map();
    if(subjects>=3){
     for(const r of stops.all(l.id,start,end)){
      const key=r.second_bucket;
      const bucket=bins.get(key)||{second:key,pause:0,leave:0};
      bucket[r.kind]=r.n;bins.set(key,bucket);
     }
    }
    const points=[...bins.values()].sort((a,b)=>a.second-b.second);
    const stopTotal=points.reduce((sum,b)=>sum+b.pause+b.leave,0);
    lessons.push({id:l.id,title:l.title,course_id:course.id,course_title:course.title,module_title:l.module_title,enrolled,distinct_stopping_students:subjects>=3?subjects:null,privacy_suppressed:subjects<3,stop_events:subjects>=3?stopTotal:null,buckets:points});
   }
  }
  const timelineUsers=cohort.get(user.id,courseId,courseId,start,end).n;
  const timelineSuppressed=timelineUsers<3;
  return reply(res,200,{period:{days,start,end},series:timelineSuppressed?[]:[...series.values()],timeline_suppressed:timelineSuppressed,lessons,privacy:{
   note:'Faixas de 30 segundos; pausa ou saída não significa abandono. Dados de uma aula com menos de 3 alunos distintos com eventos de interrupção são ocultados.',
   timeline:'O gráfico mostra contagens de eventos do player por dia, não estudantes únicos nem visualizações completas.',
   retention:'Não há cálculo de abandono ou retenção por coorte.',
   collection:'O player registra play, pause, leave e ended, com posição aproximada. Nenhum IP ou user-agent é gravado nesta tabela. Retenção de até 90 dias.'
  }});
 };
}
