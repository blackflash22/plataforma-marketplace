// Coleta mínima: aluno autenticado, aula, tipo, faixa de 30 s, dia e timestamp.
// Sem IP, user-agent, trajetória de mouse ou URLs de acesso.
// TTL de 90 dias; agregações são expostas somente ao produtor e com supressão
// para grupos com menos de três estudantes distintos.
const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))};
const events=new Set(['play','pause','leave','ended']);
async function body(req){let raw='';for await(const c of req){raw+=c;if(raw.length>5000)throw Error('Payload excessivo')}try{return JSON.parse(raw||'{}')}catch{throw Error('JSON inválido')}}
export function setupTelemetry(db,{now=()=>Date.now()}={}){
 db.exec("CREATE TABLE IF NOT EXISTS lesson_playback_events(user_id TEXT NOT NULL REFERENCES users(id),lesson_id TEXT NOT NULL REFERENCES lessons(id),kind TEXT NOT NULL CHECK(kind IN ('play','pause','leave','ended')),second_bucket INTEGER NOT NULL,day TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(user_id,lesson_id,kind,second_bucket,day))");
 db.exec('CREATE INDEX IF NOT EXISTS idx_playback_day ON lesson_playback_events(day,lesson_id)');
 const lesson=db.prepare('SELECT l.id,m.course_id,c.owner_id FROM lessons l JOIN course_modules m ON m.id=l.module_id JOIN courses c ON c.id=m.course_id WHERE l.id=?');
 try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}
 const enrolled=db.prepare("SELECT 1 FROM enrollments WHERE course_id=? AND user_id=? AND (expires_at IS NULL OR expires_at>datetime('now'))");
 const count=db.prepare('SELECT COUNT(*) n FROM lesson_playback_events WHERE user_id=? AND day=?');
 const insert=db.prepare('INSERT OR IGNORE INTO lesson_playback_events(user_id,lesson_id,kind,second_bucket,day,created_at) VALUES(?,?,?,?,?,?)');
 const clean=db.prepare('DELETE FROM lesson_playback_events WHERE day<?');
 let lastCleanup=0;
 return async(req,res,user)=>{
  if(!user)return json(res,401,{error:'Login necessário'});
  if(req.method!=='POST')return json(res,405,{error:'Método inválido'});
  const b=await body(req),kind=String(b.kind||''),l=lesson.get(String(b.lesson_id||'')),position=Number(b.position_seconds);
  if(!l)return json(res,404,{error:'Aula não encontrada'});
  if(l.owner_id!==user.id&&!enrolled.get(l.course_id,user.id))return json(res,403,{error:'Sem acesso à aula'});
  if(!events.has(kind)||!Number.isSafeInteger(position)||position<0||position>86400)return json(res,400,{error:'Evento de reprodução inválido'});
  const ts=now(),day=new Date(ts).toISOString().slice(0,10);
  if(ts-lastCleanup>86400000){clean.run(new Date(ts-90*86400000).toISOString().slice(0,10));lastCleanup=ts}
  if(count.get(user.id,day).n>=250)return json(res,429,{error:'Limite diário de eventos atingido'});
  const secondBucket=Math.floor(position/30)*30;
  insert.run(user.id,l.id,kind,secondBucket,day,new Date(ts).toISOString());
  return json(res,202,{ok:true});
 };
}
