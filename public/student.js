const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,method='GET',data){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined}),j=await r.json();if(!r.ok)throw Error(j.error||'Falha');return j}
let enrolled=[],course=null,lessons=[],selected=0,progressById=new Map(),lastSaved=0;
const telemetry=(lessonId,kind,seconds,beacon=false)=>{const payload=JSON.stringify({lesson_id:lessonId,kind,position_seconds:Math.max(0,Math.min(86400,Math.floor(Number(seconds)||0)))});if(beacon&&navigator.sendBeacon){navigator.sendBeacon('/api/learning/playback-event',new Blob([payload],{type:'application/json'}));return}fetch('/api/learning/playback-event',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload,keepalive:kind==='leave'}).catch(()=>{})};
const leavingCurrentLesson=()=>{const video=$('#lesson-video');if(video&&lessons[selected]){const l=lessons[selected];telemetry(l.id,'leave',video.currentTime,true);if(video.currentTime>0)saveProgress(l.id,video.currentTime,done(l.id))}};
const flash=(s,bad)=>{$('#student-flash').className=bad?'flash bad':'flash good';$('#student-flash').textContent=s};
function renderLibrary(){
 const q=$('#course-search').value.trim().toLocaleLowerCase('pt-BR'),filtered=enrolled.filter(x=>(x.title+' '+x.description).toLocaleLowerCase('pt-BR').includes(q));
 $('#courses').innerHTML=filtered.length?'<div class="student-cards">'+filtered.map(c=>'<article class="student-course"><div class="student-course-art">▷</div><div class="student-course-info"><span class="eyebrow">CURSO DISPONÍVEL</span><h3>'+esc(c.title)+'</h3><p>'+esc(c.description)+'</p><button data-course="'+esc(c.id)+'">Acessar aulas →</button></div></article>').join('')+'</div>':'<div class="empty"><div class="empty-icon">◉</div><h3>'+(q?'Nenhum curso encontrado':'Nenhum curso liberado')+'</h3><p>'+(q?'Tente outro termo de pesquisa.':'Se você comprou um curso e ele não aparece, confirme a conta utilizada e entre em contato com o produtor. O acesso é liberado após a confirmação do pagamento.')+'</p></div>';
 document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course))
}
const done=id=>progressById.get(id)?.completed===true;
async function saveProgress(lessonId,seconds,completed,showError=false){
 if(!course)return;
 const pos=Math.max(0,Math.min(86400,Math.floor(Number(seconds)||0)));
 try{
  await api('/learning/progress','PUT',{lesson_id:lessonId,position_seconds:pos,completed});
  progressById.set(lessonId,{position_seconds:pos,completed});progress();drawOutline();
 }catch(e){if(showError)flash('Não foi possível sincronizar seu progresso: '+e.message,true)}
}
let membroInfo=null,userEmail='';
async function termosGate(id){
 if(!userEmail){try{const me=await api('/me');if(me.user.must_change_password){location.href='/';return}userEmail=me.user.email||''}catch{}}
 const info=await api('/membros/curso/'+encodeURIComponent(id));membroInfo=info;
 if(info.termos&&!info.aceito){
  $('#library').hidden=true;$('#viewer').hidden=true;$('#termos').hidden=false;
  $('#termos-texto').textContent=info.termos;
  $('#aceitar-termos').onclick=async()=>{await api('/membros/curso/'+encodeURIComponent(id)+'/aceitar-termos','POST');$('#termos').hidden=true;openCourse(id)};
  return false
 }
 $('#termos').hidden=true;
 if(info.watermark&&userEmail){$('#wm').textContent=userEmail;$('#wm').hidden=false}else $('#wm').hidden=true;
 return true
}
async function openCourse(id){
 try{
  if(!await termosGate(id))return;
  course=await api('/courses/'+encodeURIComponent(id)+'/structure');
  lessons=course.modules.flatMap(m=>m.lessons.map(l=>({...l,moduleTitle:m.title})));
  const response=await api('/learning/progress?course_id='+encodeURIComponent(id));
  progressById=new Map(response.progress.map(p=>[p.lesson_id,{position_seconds:p.position_seconds,completed:!!p.completed}]));
  $('#course-title').textContent=course.course.title;$('#course-desc').textContent=course.course.description;
  $('#library').hidden=true;$('#viewer').hidden=false;$('#lesson-search').value='';
  selected=lessons.findIndex(x=>!done(x.id));if(selected<0)selected=0;
  drawLesson();comentarios();$('#viewer').scrollIntoView({behavior:'smooth',block:'start'})
 }catch(e){flash(e.message,true)}
}
async function comentarios(){
 const l=lessons[selected];const box=$('#comentarios');
 if(!l){box.innerHTML='';return}
 const j=await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios');
 box.innerHTML='<h3>Comentários</h3>'+(j.comentarios.length?j.comentarios.map(c=>'<p class="comentario"><strong>'+esc(c.name)+'</strong>: '+esc(c.body)+' <span class="tiny">'+esc(c.created_at.slice(0,10))+'</span>'+(c.proprio||j.produtor?' <button class="subtle" data-cdel="'+esc(c.id)+'">excluir</button>':'')+'</p>').join(''):'<p class="tiny">Seja o primeiro a comentar.</p>')+'<form id="f-comentario"><input name="body" placeholder="Escreva um comentário" maxlength="2000" required><button class="btn">Comentar</button></form>';
 document.querySelectorAll('[data-cdel]').forEach(b=>b.onclick=async()=>{await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios','DELETE',{id:b.dataset.cdel});comentarios()});
 $('#f-comentario').onsubmit=async e=>{e.preventDefault();await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios','POST',{body:e.target.body.value});comentarios()};
}
function progress(){
 const total=lessons.length,finished=lessons.filter(l=>done(l.id)).length,pct=total?Math.round(finished/total*100):0;
 $('#course-progress').textContent=finished+' de '+total+' aulas concluídas';
 $('#progress-fill').style.width=pct+'%';$('#progress-fill').setAttribute('aria-valuenow',String(pct));
}
function drawOutline(){
 const q=$('#lesson-search').value.toLocaleLowerCase('pt-BR');
 const mods=[...new Set(lessons.map(l=>l.moduleTitle))];
 $('#outline').innerHTML=mods.map(title=>{
  const items=lessons.map((l,i)=>({...l,index:i})).filter(l=>l.moduleTitle===title&&(l.title.toLocaleLowerCase('pt-BR').includes(q)||title.toLocaleLowerCase('pt-BR').includes(q)));
  return items.length?'<div class="module-group"><h4>'+esc(title)+'</h4>'+items.map(l=>'<button class="outline-lesson '+(selected===l.index?'selected':'')+'" data-lesson="'+l.index+'"><span>'+(done(l.id)?'✓':String(l.index+1).padStart(2,'0'))+'</span><strong>'+esc(l.title)+'</strong></button>').join('')+'</div>':''
 }).join('');
 document.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>{const next=Number(b.dataset.lesson);if(next!==selected){leavingCurrentLesson();selected=next;drawLesson();comentarios()}})
}
function drawLesson(){
 if(!lessons.length){$('#media').innerHTML='<div class="student-video-empty">Este curso ainda não possui aulas.</div>';$('#lesson-title').textContent='Sem aulas';$('#prev-lesson').disabled=true;$('#next-lesson').disabled=true;$('#mark-complete').disabled=true;progress();drawOutline();return}
 const l=lessons[selected];$('#lesson-title').textContent=l.title;
 const yt=(/(?:youtu\.be\/|v=)([\w-]{11})/.exec(l.youtube_url||'')||[])[1];
 $('#media').innerHTML=(l.youtube_url&&!l.has_video&&yt)?'<iframe class="student-video" style="width:100%;aspect-ratio:16/9;border:0" src="https://www.youtube-nocookie.com/embed/'+esc(yt)+'" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>':l.has_video?'<video id="lesson-video" class="student-video" controls preload="metadata" playsinline src="/api/lessons/'+esc(l.id)+'/video"></video>':'<div class="student-video-empty"><span>▷</span><p>O produtor ainda não enviou um vídeo para esta aula.</p></div>';
 document.querySelectorAll('.lesson-extra').forEach(e=>e.remove());if(l.content_text||l.attachment_name)$('#media').insertAdjacentHTML('afterend','<div class="lesson-extra">'+(l.content_text?'<p class="lesson-text">'+esc(l.content_text)+'</p>':'')+(l.attachment_name?(l.has_attachment?'<a class="anexo-chip" href="/api/lessons/'+esc(l.id)+'/anexo">📎 '+esc(l.attachment_name)+'<span>baixar ↓</span></a>':'<p class="anexo-chip anexo-off">📎 '+esc(l.attachment_name)+'</p>'):'')+'</div>');
 $('#prev-lesson').disabled=selected===0;$('#next-lesson').disabled=selected>=lessons.length-1;
 $('#mark-complete').textContent=done(l.id)?'↶ Marcar como não concluída':'✓ Marcar como concluída';
 const video=$('#lesson-video');
 if(video){
  const saved=progressById.get(l.id)?.position_seconds||0;
  video.addEventListener('loadedmetadata',()=>{if(saved>0&&Number.isFinite(video.duration)&&saved<video.duration-1)video.currentTime=saved},{once:true});
  video.addEventListener('play',()=>telemetry(l.id,'play',video.currentTime));
  video.addEventListener('timeupdate',()=>{if(Date.now()-lastSaved>15000&&video.currentTime>0){lastSaved=Date.now();saveProgress(l.id,video.currentTime,done(l.id))}});
  video.addEventListener('pause',()=>{if(video.currentTime>0&&!video.ended){saveProgress(l.id,video.currentTime,done(l.id));telemetry(l.id,'pause',video.currentTime)}});
  video.addEventListener('ended',async()=>{telemetry(l.id,'ended',video.duration||video.currentTime);await saveProgress(l.id,video.duration||video.currentTime,true,true);if(selected<lessons.length-1){selected++;drawLesson()}else drawLesson()});
 }
 drawOutline();progress()
}
async function markComplete(){
 if(!lessons.length)return;
 const l=lessons[selected],video=$('#lesson-video'),time=video?.currentTime||progressById.get(l.id)?.position_seconds||0;
 const completed=!done(l.id);
 await saveProgress(l.id,time,completed,true);$('#mark-complete').textContent=completed?'↶ Marcar como não concluída':'✓ Marcar como concluída';
}
async function start(){try{enrolled=(await api('/courses')).enrolled;renderLibrary()}catch(e){flash('Entre pelo painel para acessar seus cursos. '+e.message,true);$('#courses').innerHTML='<div class="empty"><a class="btn" href="/">Entrar no painel</a></div>'}}
$('#course-search').oninput=renderLibrary;
$('#back-library').onclick=()=>{leavingCurrentLesson();$('#viewer').hidden=true;$('#library').hidden=false;$('#library').scrollIntoView({behavior:'smooth'})};
$('#lesson-search').oninput=drawOutline;
$('#prev-lesson').onclick=()=>{if(selected>0){leavingCurrentLesson();selected--;drawLesson()}};
$('#next-lesson').onclick=()=>{if(selected<lessons.length-1){leavingCurrentLesson();selected++;drawLesson();comentarios()}};
$('#mark-complete').onclick=markComplete;
window.addEventListener('pagehide',()=>{leavingCurrentLesson()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){const video=$('#lesson-video');if(video&&!video.paused)leavingCurrentLesson()}});
start().then(()=>{const c=new URLSearchParams(location.search).get('course');if(c&&enrolled.some(x=>x.id===c))openCourse(c)});
