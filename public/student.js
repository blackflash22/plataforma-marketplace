const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,method='GET',data){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined}),j=await r.json();if(!r.ok)throw Error(j.error||'Falha');return j}
let me=null,userEmail='',membroInfo=null,enrolled=[],libProg=new Map(),course=null,lessons=[],selected=0,progressById=new Map(),lastSaved=0,wmOn=false,nextTimer=null;
// Modo prévia do produtor (?previa=1): navega como aluno, mas nada é gravado —
// nem progresso, nem telemetria (aceite EDT-01: a prévia não altera progresso real).
const PREVIA=new URLSearchParams(location.search).get('previa')==='1';
const telemetry=(lessonId,kind,seconds,beacon=false)=>{if(PREVIA)return;const payload=JSON.stringify({lesson_id:lessonId,kind,position_seconds:Math.max(0,Math.min(86400,Math.floor(Number(seconds)||0)))});if(beacon&&navigator.sendBeacon){navigator.sendBeacon('/api/learning/playback-event',new Blob([payload],{type:'application/json'}));return}fetch('/api/learning/playback-event',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload,keepalive:kind==='leave'}).catch(()=>{})};
const done=id=>progressById.get(id)?.completed===true;
const flash=(s,bad)=>{const f=$('#student-flash');f.className=bad?'flash bad':'flash good';f.textContent=s;clearTimeout(f._t);f._t=setTimeout(()=>{f.className='flash'},6000)};
const fmt=s=>{s=Math.max(0,Math.floor(Number(s)||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
// Sem capa pré-definida: a imagem é sempre a que o produtor configurou no curso.
const coverFor=c=>{const u=(c&&c.cover_url||'').trim();return u||null};
async function saveProgress(lessonId,seconds,completed,showError=false){
 if(!course)return;
 const pos=Math.max(0,Math.min(86400,Math.floor(Number(seconds)||0)));
 // Na prévia, só atualiza a tela desta sessão: nada vai para o servidor.
 if(PREVIA){progressById.set(lessonId,{position_seconds:pos,completed});progress();drawOutline();return}
 try{
  await api('/learning/progress','PUT',{lesson_id:lessonId,position_seconds:pos,completed});
  progressById.set(lessonId,{position_seconds:pos,completed});progress();drawOutline();
 }catch(e){if(showError)flash('Não foi possível sincronizar seu progresso: '+e.message,true)}
}
const leavingCurrentLesson=()=>{const video=$('#lesson-video');if(video&&lessons[selected]){const l=lessons[selected];telemetry(l.id,'leave',video.currentTime,true);if(video.currentTime>0)saveProgress(l.id,video.currentTime,done(l.id))}};
async function loadLibrary(){
 enrolled=(await api('/courses')).enrolled;
 libProg=new Map();
 for(const c of enrolled){
  if(c.expired){libProg.set(c.id,{expired:true,total:0,fin:0,pct:0,modules:0});continue}
  try{
   const st=await api('/courses/'+encodeURIComponent(c.id)+'/structure');
   const all=st.modules.flatMap(m=>m.lessons.map(l=>({...l,moduleTitle:m.title})));
   const pr=await api('/learning/progress?course_id='+encodeURIComponent(c.id));
   const pm=new Map(pr.progress.map(p=>[p.lesson_id,{pos:p.position_seconds,done:!!p.completed}]));
   const total=all.length,fin=all.filter(l=>pm.get(l.id)?.done).length;
   const next=all.find(l=>!l.locked&&!pm.get(l.id)?.done&&(l.has_video||l.youtube_url||l.content_text||l.attachment_name))||null;
   const started=all.some(l=>{const r=pm.get(l.id);return r&&(r.pos>0||r.done)});
   libProg.set(c.id,{total,fin,pct:total?Math.round(fin/total*100):0,started,next,nextPos:next?pm.get(next.id)?.pos||0:0,modules:st.modules.length});
  }catch{}
 }
}
const heroPick=()=>{
 const cands=enrolled.map(c=>({c,p:libProg.get(c.id)})).filter(x=>x.p&&!x.p.expired&&x.p.total);
 return cands.find(x=>x.p.pct>0&&x.p.pct<100)||cands.find(x=>x.p.pct<100)||cands[0]||null;
}
function renderLibrary(){
 course=null;cancelNextup();
 const aj=document.getElementById('ajuda-link');if(aj)aj.href='/help.html?area=aluno';
 const pick=heroPick();
 let html='';
 if(pick){
  const {c,p}=pick,cov=coverFor(c);
  const where=p.next?('Módulo '+esc(p.next.moduleTitle||'')+' · '+esc(p.next.title)+(p.nextPos>0?' · você parou em '+fmt(p.nextPos):'')):(p.pct>=100?'Curso concluído — revise quando quiser':'Sem aulas novas no momento — revise o conteúdo disponível');
  html+='<section class="hero"><div class="hero-bg" style="'+(cov?"background-image:url('"+cov+"')":'background:#14171d')+'"></div><div class="hero-in">'+(cov?'<img src="'+cov+'" alt="">':'')+'<div><span class="eyebrow">CONTINUE DE ONDE PAROU</span><h1>'+esc(c.title)+'</h1><p>'+where+'</p><button class="btn-play" id="hero-play">▶ Continuar assistindo</button></div></div></section>';
 }
 html+='<h2 class="row-t">Meus cursos <small>'+enrolled.length+(enrolled.length===1?' curso':' cursos')+'</small></h2>';
 if(!enrolled.length)html+='<div class="empty"><h3>Nenhum curso liberado</h3><p>Se você recebeu um convite, confirme que entrou com a mesma conta do convite. O acesso é liberado pelo produtor.</p></div>';
 else html+='<div class="rail">'+enrolled.map(c=>{
  const p=libProg.get(c.id),cov=coverFor(c),pct=p?p.pct:0;
  if(p&&p.expired)return '<div class="card expired"><div class="thumb" style="'+(cov?"--img:url('"+cov+"')":'background:#14171d')+'">'+(cov?'<img class="fit" src="'+cov+'" alt="">':'')+'<span class="resume">acesso expirado</span><div class="meta"><h3>'+esc(c.title)+'</h3><div class="sub">Seu acesso expirou'+(c.expires_at?' em '+esc(c.expires_at.slice(0,10).split('-').reverse().join('/')):'')+'. Renove para continuar.</div></div></div></div>';
  const validade=c.expires_at?' · acesso até '+esc(c.expires_at.slice(0,10).split('-').reverse().join('/')):'';
  return '<div class="card" data-course="'+esc(c.id)+'"><div class="thumb" style="'+(cov?"--img:url('"+cov+"')":'background:#14171d')+'">'+(cov?'<img class="fit" src="'+cov+'" alt="">':'')+'<span class="resume">'+(pct>=100?'concluído ✓':pct>0?pct+'% concluído':p&&p.started?'em andamento':'não iniciado')+'</span><div class="meta"><h3>'+esc(c.title)+'</h3><div class="sub">'+(p?p.modules+' módulos · '+p.total+' aulas':'')+validade+'</div><div class="pbar"><i style="width:'+pct+'%"></i></div></div></div></div>';
 }).join('')+'</div>';
 html+=rodapeMarca();
 $('#view').innerHTML=html;
 if(pick)$('#hero-play').onclick=()=>openCourse(pick.c.id);
 document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));
}
// White-label: aplica a marca do produtor dono do curso (nome/logo, cor, rodapé).
let marcaCurso=null;
async function aplicaMarca(courseId){
 if(!courseId)return;
 try{
  const j=await api('/marca-curso?course='+encodeURIComponent(courseId));const m=j.marca;
  if(!m)return;marcaCurso=m;
  if(m.accent_color)document.documentElement.style.setProperty('--acc',m.accent_color);
  const b=document.querySelector('.brand');
  if(m.brand_name&&b)b.innerHTML=(m.logo_url?'<img src="'+esc(m.logo_url)+'" alt="" style="height:26px;vertical-align:-6px;margin-right:8px">':'◉ ')+esc(m.brand_name)+'<span>área do aluno</span>';
  if(m.brand_name)document.title='Meus cursos • '+m.brand_name;
 }catch{}
}
function rodapeMarca(){
 const m=marcaCurso;if(!m)return '';
 const soc=(m.instagram?'<a href="'+esc(/^https?:\/\//.test(m.instagram)?m.instagram:'https://instagram.com/'+m.instagram.replace(/^@/,''))+'" target="_blank" rel="noopener">Instagram</a>':'')+(m.youtube?'<a href="'+esc(/^https?:\/\//.test(m.youtube)?m.youtube:'https://youtube.com/'+m.youtube.replace(/^@/,''))+'" target="_blank" rel="noopener">YouTube</a>':'');
 const contato=(m.support_whatsapp?'Suporte: '+esc(m.support_whatsapp):'');
 const rod=(m.footer_text||contato)?'<div>'+esc(m.footer_text||'')+(m.footer_text&&contato?' · ':'')+contato+'</div>':'';
 return (rod||soc)?'<footer style="margin:34px 0 10px;color:var(--sf-texto2);font-size:12px;display:flex;gap:14px;flex-wrap:wrap;align-items:center">'+rod+(soc?'<div style="display:flex;gap:10px">'+soc+'</div>':'')+'</footer>':'';
}
// Boas-vindas do produtor: cartao da marca na primeira abertura do curso (por aluno).
function mostraBoasVindas(courseId){
 const m=marcaCurso;if(!m||!m.welcome_text)return;
 let chave='wl-'+courseId;
 try{if(localStorage.getItem(chave))return}catch{}
 const ov=document.createElement('div');
 ov.style.cssText='position:fixed;inset:0;background:rgba(5,7,10,.78);display:grid;place-items:center;z-index:60;padding:20px';
 const texto=esc(m.welcome_text).replace(/\n/g,'<br>');
 ov.innerHTML='<div style="max-width:460px;width:100%;background:var(--sf-painel);border:1px solid var(--sf-borda2);border-radius:14px;padding:28px 26px;text-align:center">'
 +(m.logo_url?'<img src="'+esc(m.logo_url)+'" alt="" style="height:44px;border-radius:10px;margin-bottom:14px">':'')
 +'<div style="font-family:Sora,sans-serif;font-weight:700;font-size:20px;color:var(--acc-txt);margin-bottom:10px">'+esc(m.brand_name||'Boas-vindas!')+'</div>'
 +'<p style="color:var(--sf-texto6);font-size:14px;line-height:1.65;margin-bottom:20px;text-align:left">'+texto+'</p>'
 +'<button id="wl-ok" style="background:var(--acc,#C6F24E);color:#09090B;font-weight:700;font-family:Sora,sans-serif;font-size:14px;padding:12px 30px;border-radius:9px;border:0;cursor:pointer">Começar</button></div>';
 document.body.appendChild(ov);
 ov.querySelector('#wl-ok').onclick=()=>{try{localStorage.setItem(chave,'1')}catch{};ov.remove()};
}
async function termosGate(id){
 const info=await api('/membros/curso/'+encodeURIComponent(id));membroInfo=info;
 if(info.termos&&!info.aceito){
  $('#view').hidden=true;$('#termos').hidden=false;
  $('#termos-texto').textContent=info.termos;
  $('#aceitar-termos').onclick=async()=>{await api('/membros/curso/'+encodeURIComponent(id)+'/aceitar-termos','POST');$('#termos').hidden=true;$('#view').hidden=false;openCourse(id)};
  return false
 }
 $('#termos').hidden=true;$('#view').hidden=false;
 wmOn=!!(info.watermark&&userEmail);
 return true
}
const temConteudo=l=>!!(l.has_video||l.youtube_url||l.content_text||l.attachment_name);
const proximaDisponivel=de=>{for(let i=de+1;i<lessons.length;i++){if(!lessons[i].locked&&temConteudo(lessons[i]))return i}return -1};
async function openCourse(id){
 aplicaMarca(id);
 modsAbertos.clear();modsFechados.clear();
 try{
  const item=enrolled.find(x=>x.id===id);
  if(item&&item.expired){flash('Seu acesso a este curso expirou. Renove o plano para continuar assistindo.',true);return}
  if(!await termosGate(id))return;
  course=await api('/courses/'+encodeURIComponent(id)+'/structure');
  lessons=course.modules.flatMap(m=>m.lessons.map(l=>({...l,moduleTitle:m.title,locked:!!m.locked,unlocks_at:m.unlocks_at||null})));
  const r=await api('/learning/progress?course_id='+encodeURIComponent(id));
  progressById=new Map(r.progress.map(p=>[p.lesson_id,{position_seconds:p.position_seconds,completed:!!p.completed}]));
  const prim=lessons.findIndex(x=>!done(x.id)&&temConteudo(x));
  selected=prim>=0?prim:lessons.findIndex(x=>!done(x.id));if(selected<0)selected=0;
  renderCourse();drawLesson();comentarios();mostraBoasVindas(id);window.scrollTo({top:0,behavior:'smooth'});
 }catch(e){flash(e.message,true)}
}
function renderCourse(){
 const cov=coverFor(course.course);
 const item=enrolled.find(x=>x.id===course.course.id);
 const acesso=item?(item.expires_at?'Acesso até '+new Date(item.expires_at.replace(' ','T')+'Z').toLocaleDateString('pt-BR'):'Acesso sem data de vencimento'):'';
 $('#view').innerHTML='<button class="subtle backrow" id="back-library">← Meus cursos</button>'
 +'<div class="course-head">'+(cov?'<img src="'+cov+'" alt="">':'')+'<div><span class="eyebrow">CURSO</span><h1>'+esc(course.course.title)+'</h1>'+(course.course.description?'<p>'+esc(course.course.description)+'</p>':'')+(acesso?'<div class="acesso">'+esc(acesso)+'</div>':'')+'<div class="prog-big"><div class="pbar"><i id="prog-fill" style="width:0%"></i></div><b id="prog-pct">0%</b></div></div></div>'
 +'<div class="player-grid">'
 +'<div class="pm-stage"><div class="stage"><button class="teatro-btn" id="teatro-btn" title="Modo cinema (T)">⛶</button><div id="media"></div><span class="lesson-tag" id="stage-tag"></span><div id="wm" hidden></div></div>'
 +'<div class="player-tools" id="tools-bar" hidden></div>'
 +'<div class="lesson-info"><div><span class="eyebrow" id="li-tag"></span><h2 id="li-title"></h2></div><div class="lesson-nav"><button class="btn-alt" id="prev-lesson">← Anterior</button><button class="btn-alt" id="next-lesson">Próxima →</button></div></div></div>'
 +'<aside class="playlist"><div class="playlist-h"><div class="pl-top"><h3>Conteúdo do curso</h3><b id="pl-count"></b></div><div class="pbar"><i id="pl-fill" style="width:0%"></i></div><input id="lesson-search" class="dark" placeholder="Buscar aula" aria-label="Buscar aula no curso"></div><div class="playlist-list" id="outline"></div></aside>'
 +'<div class="pm-extra"><div id="banner-slot"></div><section class="secao" id="material"></section><section class="secao" id="comentarios"></section></div>'
 +'</div>';
 $('#teatro-btn').onclick=()=>{const on=document.body.classList.toggle('teatro');$('#teatro-btn').textContent=on?'✕':'⛶';$('#teatro-btn').title=on?'Sair do modo cinema (T)':'Modo cinema (T)'};
 $('#back-library').onclick=()=>{leavingCurrentLesson();renderLibrary();window.scrollTo({top:0,behavior:'smooth'})};
 $('#lesson-search').oninput=drawOutline;
 $('#prev-lesson').onclick=()=>{if(selected>0){leavingCurrentLesson();selected--;drawLesson();comentarios()}};
 $('#next-lesson').onclick=()=>{if(selected<lessons.length-1){leavingCurrentLesson();selected++;drawLesson();comentarios()}};
 if(wmOn){$('#wm').textContent=userEmail;$('#wm').hidden=false}
 const aj=document.getElementById('ajuda-link');if(aj)aj.href='/help.html?area=aluno&curso='+encodeURIComponent(course.course.id);
 progress();
}
function progress(){
 const total=lessons.length,fin=lessons.filter(l=>done(l.id)).length,pct=total?Math.round(fin/total*100):0;
 const f=$('#prog-fill');if(f)f.style.width=pct+'%';
 const b=$('#prog-pct');if(b)b.textContent=pct+'%';
 const pf=$('#pl-fill');if(pf)pf.style.width=pct+'%';
 const pc=$('#pl-count');if(pc)pc.textContent=fin+'/'+total+' aulas';
 const slot=$('#banner-slot');if(!slot)return;
 if(pct===100&&total>0){slot.innerHTML='<div class="concluido-banner">🎉 Parabéns, você concluiu este curso. <a href="/api/membros/curso/'+esc(course.course.id)+'/certificado.pdf" target="_blank" rel="noopener">Baixar certificado (PDF)</a></div>'}
 else slot.innerHTML='';
}
const modsAbertos=new Set(),modsFechados=new Set();
function tipoAula(l){if(l.has_video||l.youtube_url)return 'vídeo';if(l.content_text||l.attachment_name)return 'leitura';return 'sem conteúdo'}
function drawOutline(){
 const q=($('#lesson-search')?.value||'').toLocaleLowerCase('pt-BR');
 const mods=[...new Set(lessons.map(l=>l.moduleTitle))];
 const modAtual=lessons[selected]?.moduleTitle;
 let mostradas=0;
 const html=mods.map(title=>{
  const items=lessons.map((l,i)=>({...l,index:i})).filter(l=>l.moduleTitle===title&&(l.title.toLocaleLowerCase('pt-BR').includes(q)||String(title).toLocaleLowerCase('pt-BR').includes(q)));
  if(!items.length)return '';
  mostradas+=items.length;
  const open=q?true:(modsAbertos.has(title)||(modAtual===title&&!modsFechados.has(title)));
  const lis=items.map(l=>{
   const w=done(l.id),playing=selected===l.index,saved=progressById.get(l.id)?.position_seconds||0;
   if(l.locked)return '<li class="ep locked" title="Este módulo ainda não foi liberado"><span class="num">🔒</span><span class="t">'+esc(l.title)+'</span><span class="dur">libera em '+(l.unlocks_at?new Date(l.unlocks_at.replace(' ','T')+'Z').toLocaleDateString('pt-BR'):'breve')+'</span></li>';
   const durTxt=(!w&&saved>0)?'retomar '+fmt(saved):(l.dur?fmt(l.dur):tipoAula(l));
   return '<li><button type="button" class="ep'+(w?' watched':'')+(playing?' playing':'')+'" data-lesson="'+l.index+'"'+(playing?' aria-current="true"':'')+'><span class="num">'+(w?'✓':l.index+1)+'</span><span class="t">'+esc(l.title)+(l.status==='draft'?' <span class="dur">rascunho</span>':'')+'</span><span class="dur" data-dur="'+l.index+'">'+durTxt+'</span></button></li>';
  }).join('');
  return '<div class="mod"><button type="button" class="mod-h" data-mod="'+esc(title)+'" aria-expanded="'+open+'"><h4>'+esc(title)+'</h4><span>'+items.length+(items.length>1?' aulas':' aula')+(open?' ▾':' ▸')+'</span></button>'+(open?'<ul class="eps">'+lis+'</ul>':'')+'</div>';
 }).join('');
 if(!mostradas){
  $('#outline').innerHTML='<div class="pl-empty">Nenhuma aula encontrada'+(q?' para "'+esc(q)+'"':'')+'.<br><button type="button" class="subtle" id="pl-clear">Limpar busca</button></div>';
  const c=$('#pl-clear');if(c)c.onclick=()=>{$('#lesson-search').value='';drawOutline();$('#lesson-search').focus()};
  return
 }
 $('#outline').innerHTML=html;
 document.querySelectorAll('[data-mod]').forEach(b=>b.onclick=()=>{const t=b.dataset.mod,aberto=b.getAttribute('aria-expanded')==='true';if(aberto){modsAbertos.delete(t);modsFechados.add(t)}else{modsFechados.delete(t);modsAbertos.add(t)}drawOutline()});
 document.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>{const n=Number(b.dataset.lesson);if(lessons[n]&&lessons[n].locked){flash('Este módulo ainda não foi liberado para você.',true);return}if(n!==selected){leavingCurrentLesson();selected=n;drawLesson();comentarios()}});
}
function cancelNextup(){
 if(nextTimer){clearInterval(nextTimer);nextTimer=null}
 const o=$('#nextup');if(o)o.remove();
}
function showNextup(){
 drawOutline();progress();
 const nextIdx=proximaDisponivel(selected);
 if(nextIdx<0)return;
 const l=lessons[nextIdx],stage=$('.stage');if(!stage)return;
 cancelNextup();
 const ov=document.createElement('div');ov.className='nextup';ov.id='nextup';
 ov.innerHTML='<div class="nextup-in"><div class="done">AULA CONCLUÍDA ✓</div><h3>'+esc(l.title)+'</h3><p>é a próxima aula</p><div class="count" id="nx-count">5</div><div class="btns"><button class="btn-play" id="nx-now">Assistir agora</button><button class="btn-alt" id="nx-cancel">Ficar aqui</button></div></div>';
 stage.appendChild(ov);
 let n=5;
 const go=()=>{if(nextTimer){clearInterval(nextTimer);nextTimer=null}selected=nextIdx;drawLesson();comentarios();const v=$('#lesson-video');if(v)v.play().catch(()=>{})};
 nextTimer=setInterval(()=>{n--;const c=$('#nx-count');if(!c){clearInterval(nextTimer);nextTimer=null;return}if(n<=0){go()}else c.textContent=n},1000);
 ov.querySelector('#nx-now').onclick=go;
 ov.querySelector('#nx-cancel').onclick=()=>{cancelNextup()};
}
function setLessonMeta(tag,title){
 const st=$('#stage-tag');if(st)st.textContent=tag;
 const lt=$('#li-tag');if(lt)lt.textContent=tag;
 const lh=$('#li-title');if(lh)lh.textContent=title;
}
function drawLesson(){
 cancelNextup();
 const tools=$('#tools-bar');if(tools){tools.hidden=true;tools.innerHTML=''}
 if(!lessons.length){
  $('#media').innerHTML='<div class="vempty">Este curso ainda não possui aulas.</div>';
  setLessonMeta('','Sem aulas');
  $('#material').innerHTML='<h3>Material da aula</h3><p class="tiny2">Nenhum material disponível.</p>';
  $('#prev-lesson').disabled=true;$('#next-lesson').disabled=true;
  progress();drawOutline();return
 }
 const l=lessons[selected];
 const stage=document.querySelector('.stage');
 if(l.locked){
  if(stage)stage.classList.add('vazia');
  $('#media').innerHTML='<div class="vempty"><span style="font-size:26px">🔒</span><p>Este módulo ainda não foi liberado. Ele fica disponível automaticamente na data indicada.</p></div>';
  setLessonMeta((l.moduleTitle||'')+' · BLOQUEADO',l.title);
  $('#material').innerHTML='<h3>Material da aula</h3><p class="tiny2">Disponível quando o módulo for liberado.</p>';
  $('#prev-lesson').disabled=selected===0;$('#next-lesson').disabled=selected>=lessons.length-1;
  drawOutline();progress();return
 }
 if(stage)stage.classList.remove('vazia');
 setLessonMeta((l.moduleTitle||'')+' · AULA '+(selected+1),l.title);
 // Aula sem nenhum conteúdo: explicar a situação e guiar a navegação, sem player preto.
 const ytId=(/(?:youtu\.be\/|v=)([\w-]{11})/.exec(l.youtube_url||'')||[])[1];
 const temMat=!!(l.content_text||l.attachment_name);
 if(!l.has_video&&!ytId&&!temMat){
  if(stage)stage.classList.add('vazia');
  const prox=proximaDisponivel(selected);
  $('#media').innerHTML='<div class="vempty"><span style="font-size:26px">◌</span><p><strong>Esta aula ainda não tem conteúdo.</strong></p><p class="tiny2" style="max-width:420px;margin:0 auto">O produtor ainda não publicou vídeo, texto ou material aqui. Você não perde progresso por causa disso.</p><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:12px"><button type="button" class="btn-alt" id="v-conteudo">Ver conteúdo do curso</button>'+(prox>=0?'<button type="button" class="btn-play" id="v-prox" style="margin:0">Ir para a próxima aula disponível →</button>':'')+'</div></div>';
  const vc=$('#v-conteudo');if(vc)vc.onclick=()=>{const p=document.querySelector('.playlist');if(p)p.scrollIntoView({behavior:'smooth',block:'start'})};
  const vp=$('#v-prox');if(vp)vp.onclick=()=>{leavingCurrentLesson();selected=prox;drawLesson();comentarios()};
  $('#material').innerHTML='<h3>Material da aula</h3><p class="tiny2">Nenhum material nesta aula.</p>';
  $('#prev-lesson').disabled=selected===0;$('#next-lesson').disabled=selected>=lessons.length-1;
  drawOutline();progress();return
 }
 const yt=(/(?:youtu\.be\/|v=)([\w-]{11})/.exec(l.youtube_url||'')||[])[1];
 $('#media').innerHTML=(l.youtube_url&&!l.has_video&&yt)?'<iframe id="yt-frame" src="https://www.youtube-nocookie.com/embed/'+esc(yt)+'?enablejsapi=1" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>':l.has_video?'<video id="lesson-video" controls preload="metadata" playsinline></video>':'<div class="vempty"><span style="font-size:26px">▷</span><p>O produtor ainda não enviou um vídeo para esta aula.</p></div>';
 let mat='<h3>Material da aula</h3>';
 if(l.content_text)mat+='<p class="lesson-text">'+esc(l.content_text)+'</p>';
 if(l.attachment_name)mat+=l.has_attachment?'<a class="anexo" href="/api/lessons/'+esc(l.id)+'/anexo">⬇ '+esc(l.attachment_name)+'</a>':'<p class="tiny2">📎 '+esc(l.attachment_name)+' (arquivo indisponível)</p>';
 if(!l.content_text&&!l.attachment_name)mat+='<p class="tiny2">Nenhum material nesta aula.</p>';
 // Aula sem vídeo: conclusão só por comando explícito do aluno, e só quando há material para consumir.
 const semVideo=!l.has_video&&!yt,temMaterial=!!(l.content_text||l.attachment_name);
 if(semVideo&&temMaterial)mat+=done(l.id)?'<p class="tiny2" style="margin-top:12px">✓ Aula concluída</p>':'<button type="button" id="concluir-aula" class="btn-concluir">✓ Concluir aula</button>';
 $('#material').innerHTML=mat;
 const cbtn=$('#concluir-aula');if(cbtn)cbtn.onclick=()=>concluiu(l,progressById.get(l.id)?.position_seconds||0);
 const ytfr=$('#yt-frame');if(ytfr)ytfr.addEventListener('load',()=>{try{ytfr.contentWindow.postMessage(JSON.stringify({event:'listening',id:1}),'*')}catch{}});
 if(l.has_video||l.has_attachment)fetch('/api/lessons/'+l.id+'/midia').then(r=>r.ok?r.json():null).then(m=>{const v=$('#lesson-video');if(v&&m&&m.video)v.src=m.video;else if(v&&l.has_video)v.src='/api/lessons/'+l.id+'/video';const a=$('#material .anexo');if(a&&m&&m.anexo)a.href=m.anexo}).catch(()=>{const v=$('#lesson-video');if(v&&l.has_video)v.src='/api/lessons/'+l.id+'/video'});
 $('#prev-lesson').disabled=selected===0;$('#next-lesson').disabled=selected>=lessons.length-1;
 const video=$('#lesson-video');
 if(video){
  tools.hidden=false;
  tools.innerHTML='<button type="button" data-skip="-10" title="Voltar 10s (←)">−10s</button><button type="button" data-skip="10" title="Avançar 10s (→)">+10s</button><label class="vel">Velocidade <select id="vel"><option value="0.75">0,75x</option><option value="1" selected>1x</option><option value="1.25">1,25x</option><option value="1.5">1,5x</option><option value="2">2x</option></select></label><span class="tiny2">espaço: pausar · ← →: 10s · F: tela cheia</span>';
  tools.querySelectorAll('[data-skip]').forEach(b=>b.onclick=()=>{video.currentTime=Math.min(Math.max(0,video.currentTime+Number(b.dataset.skip)),video.duration||1e9)});
  tools.querySelector('#vel').onchange=e=>{video.playbackRate=Number(e.target.value)};
  const saved=progressById.get(l.id)?.position_seconds||0;
  video.addEventListener('loadedmetadata',()=>{if(saved>0&&Number.isFinite(video.duration)&&saved<video.duration-1)video.currentTime=saved;if(Number.isFinite(video.duration)&&video.duration>0){l.dur=Math.round(video.duration);const d=document.querySelector('[data-dur="'+selected+'"]');if(d&&!(saved>0&&!done(l.id)))d.textContent=fmt(l.dur)}},{once:true});
  video.addEventListener('play',()=>telemetry(l.id,'play',video.currentTime));
  video.addEventListener('timeupdate',()=>{if(Date.now()-lastSaved>15000&&video.currentTime>0){lastSaved=Date.now();saveProgress(l.id,video.currentTime,done(l.id))}});
  video.addEventListener('pause',()=>{if(video.currentTime>0&&!video.ended){saveProgress(l.id,video.currentTime,done(l.id));telemetry(l.id,'pause',video.currentTime)}});
  video.addEventListener('ended',async()=>{telemetry(l.id,'ended',video.duration||video.currentTime);concluiu(l,video.duration||video.currentTime)});
 }
 drawOutline();progress()
}
// Conclusão por regra explícita: vídeo (próprio ou YouTube) conclui ao terminar de assistir; aula sem vídeo conclui só pelo botão "Concluir aula".
async function concluiu(l,pos){
 await saveProgress(l.id,pos,true,true);
 showNextup();
}
window.addEventListener('message',e=>{
 if(e.origin!=='https://www.youtube-nocookie.com'&&e.origin!=='https://www.youtube.com')return;
 let d;try{d=JSON.parse(e.data)}catch{return}
 if(d.event==='infoDelivery'&&d.info&&d.info.playerState===0){const l=lessons[selected];if(l&&!l.locked&&!done(l.id)){telemetry(l.id,'ended',0);concluiu(l,0)}}
});
async function comentarios(){
 const l=lessons[selected];const box=$('#comentarios');
 if(!l||!box){if(box)box.innerHTML='';return}
 const j=await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios');
 box.innerHTML='<h3>Comentários</h3>'+(j.comentarios.length?j.comentarios.map(c=>'<p class="comentario"><strong>'+esc(c.name)+'</strong>: '+esc(c.body)+' <span class="data">'+esc(c.created_at.slice(0,10))+'</span>'+(c.status==='pending'?' <span class="data">(aguardando moderação)</span>':'')+(c.status==='rejected'?' <span class="data">(recusado)</span>':'')+(c.moderation_reply?'<br><span class="tiny2">Moderação: '+esc(c.moderation_reply)+'</span>':'')+(c.proprio||j.produtor?' <button class="subtle" data-cdel="'+esc(c.id)+'">excluir</button>':'')+(j.produtor&&c.status==='pending'?' <button class="subtle" data-capr="'+esc(c.id)+'">aprovar</button> <button class="subtle" data-crej="'+esc(c.id)+'">recusar</button>':'')+'</p>').join(''):'<p class="tiny2">Seja o primeiro a comentar. Tire dúvidas com o produtor nesta aula.</p>')+'<form class="f-comentario" id="f-comentario"><input class="dark" name="body" placeholder="Escreva um comentário" maxlength="2000" required><button>Comentar</button></form>';
 document.querySelectorAll('[data-cdel]').forEach(b=>b.onclick=async()=>{await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios','DELETE',{id:b.dataset.cdel});comentarios()});
 document.querySelectorAll('[data-capr]').forEach(b=>b.onclick=async()=>{await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios/moderar','POST',{ids:[b.dataset.capr],acao:'aprovar'});comentarios()});
 document.querySelectorAll('[data-crej]').forEach(b=>b.onclick=async()=>{await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios/moderar','POST',{ids:[b.dataset.crej],acao:'recusar'});comentarios()});
 $('#f-comentario').onsubmit=async e=>{e.preventDefault();const r=await api('/membros/aula/'+encodeURIComponent(l.id)+'/comentarios','POST',{body:e.target.body.value});if(r.aviso)flash(r.aviso);comentarios()};
}
document.addEventListener('keydown',e=>{
 const tag=(e.target.tagName||'').toLowerCase();if(tag==='input'||tag==='textarea'||tag==='select'||e.target.isContentEditable)return;
 const video=$('#lesson-video');if(!video)return;
 if(e.key===' '||e.key==='k'){e.preventDefault();video.paused?video.play():video.pause()}
 else if(e.key==='ArrowLeft'){e.preventDefault();video.currentTime=Math.max(0,video.currentTime-10)}
 else if(e.key==='ArrowRight'){e.preventDefault();video.currentTime=Math.min(video.duration||1e9,video.currentTime+10)}
 else if(e.key==='f'||e.key==='F'){e.preventDefault();if(document.fullscreenElement)document.exitFullscreen();else video.requestFullscreen?.()}
 else if(e.key==='m'||e.key==='M'){video.muted=!video.muted}
 else if(e.key==='t'||e.key==='T'){e.preventDefault();$('#teatro-btn')?.click()}
});
window.addEventListener('pagehide',()=>{leavingCurrentLesson()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){const video=$('#lesson-video');if(video&&!video.paused)leavingCurrentLesson()}});
async function start(){
 try{me=(await api('/me')).user}catch{location.href='/?next='+encodeURIComponent('/student.html'+location.search);return}
 if(me.must_change_password){location.href='/?next='+encodeURIComponent('/student.html'+location.search);return}
 userEmail=me.email||'';
 $('#user-name').textContent=me.name;$('#user-avatar').textContent=me.name.slice(0,1).toUpperCase();
 $('#view').innerHTML='<div class="skel-hero"></div><div class="skel-row"><div class="skel-card"></div><div class="skel-card"></div><div class="skel-card"></div></div>';
 try{await loadLibrary();if(enrolled.length)await aplicaMarca(enrolled[0].id);renderLibrary()}catch(e){flash(e.message,true)}
 if(PREVIA){const av=document.createElement('div');av.style.cssText='background:#fff7e0;border:1px solid #e6d48a;color:#6b5b1e;padding:10px 14px;border-radius:10px;margin:12px 0;font-size:14px';av.textContent='Prévia do produtor: você está vendo o curso como um aluno. Nada do que fizer aqui altera seu progresso nem o dos alunos.';const wrap=document.querySelector('.wrap');if(wrap)wrap.prepend(av)}
 const c=new URLSearchParams(location.search).get('course');
 if(c&&enrolled.some(x=>x.id===c))openCourse(c);
}
start();
