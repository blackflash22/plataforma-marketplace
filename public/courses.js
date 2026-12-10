const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const call=async(path,method='GET',data)=>{const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const obj=await r.json();if(!r.ok)throw Error(obj.error||'Erro');return obj};
const alertMsg=(s,bad=false)=>{$('#feedback').className=bad?'error':'success';$('#feedback').textContent=s};
let selected=null,courseData=null;
async function list(){try{const result=await call('/courses');$('#course-list').innerHTML=result.courses.length?result.courses.map(c=>'<div class="item"><strong>'+esc(c.title)+'</strong><p class="tiny">'+c.modules+' módulo(s)</p><button data-course="'+esc(c.id)+'">Organizar aulas</button></div>').join(''):'<p>Nenhum curso criado.</p>';document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));}catch(e){$('#course-list').innerHTML='<p class="error">Faça login no painel para gerenciar cursos.</p>'}}
async function openCourse(id){try{courseData=await call('/courses/'+id+'/structure');selected=id;render()}catch(e){alertMsg(e.message,true)}}
const moveBtn=(id,dir,kind)=>'<button type="button" class="subtle" title="Mover" data-move="'+kind+':'+dir+':'+esc(id)+'">'+(dir<0?'↑':'↓')+'</button>';
const delBtn=(id,kind)=>'<button type="button" class="subtle" data-del="'+kind+':'+esc(id)+'">Excluir</button>';
// Mesma regra do servidor: texto de instrução ao produtor não é conteúdo de aula.
const PLACEHOLDER_CFG=/aqui\s+voc[eê]\s+vai\s+colocar|coloque\s+aqui|insira\s+aqui/i;
const tiposAula=l=>{const t=[];if(l.has_video)t.push('Vídeo');if(l.youtube_url)t.push('YouTube');if(l.has_attachment)t.push('Material');const tx=(l.content_text||'').trim();if(tx&&!PLACEHOLDER_CFG.test(tx))t.push('Texto');return t};
const semConteudo=l=>tiposAula(l).length===0;
let filtro='todas';
function render(){
 const {course,modules,owner}=courseData;
 let html='';
 if(!owner)html+='<h2>'+esc(course.title)+'</h2><p>'+esc(course.description)+'</p>';
 if(owner)html+='<div class="item"><label>Título do curso</label><input id="curso-titulo" value="'+esc(course.title)+'" maxlength="120"><label style="margin-top:10px">Descrição do curso</label><textarea id="curso-desc" rows="3" maxlength="1500">'+esc(course.description)+'</textarea><button type="button" class="alt" id="salvar-info" style="margin-top:10px">Salvar título e descrição</button><p class="tiny">É essa descrição que aparece para o aluno logo abaixo do título, na página do curso.</p></div>';
 if(owner)html+='<div class="item"><label>Imagem de capa do curso</label><div class="flex"><input id="capa-curso" value="'+esc(course.cover_url||'')+'" placeholder="/media/img/... ou https://..." maxlength="300" style="flex:1"><button type="button" class="alt" id="salvar-capa">Salvar capa</button></div><p class="tiny">Envie a imagem na página Imagens e cole o caminho aqui, ou use um link https. Ela aparece para o aluno nos cards e no topo do curso. Tamanho ideal: 1600×900 px (paisagem) ou 800×1000 px (retrato), até 5 MB.</p>'+(course.cover_url?'<img src="'+esc(course.cover_url)+'" alt="Prévia da capa" style="max-width:240px;border-radius:10px;margin-top:10px">':'')+'</div>';
 if(owner)html+='<div class="item"><strong>Configurações do curso</strong><label style="margin-top:10px"><input type="checkbox" id="curso-wm"'+(course.watermark?' checked':'')+'> Marca d\'água com o e-mail do aluno sobre o vídeo (anti-pirataria)</label><label style="margin-top:10px">E-mail de suporte aos alunos</label><input id="curso-suporte" type="email" value="'+esc(course.support_email||'')+'" maxlength="200" placeholder="suporte@suaempresa.com"><label style="margin-top:10px">Termos de uso do curso (opcional)</label><textarea id="curso-termos" rows="4" maxlength="20000">'+esc(course.terms||'')+'</textarea><button type="button" class="alt" id="salvar-config" style="margin-top:10px">Salvar configurações</button></div>';
 if(owner)html+='<form id="new-module"><label>Novo módulo</label><div class="flex"><input name="title" placeholder="Ex.: Módulo 1: Introdução" required minlength="2" style="flex:1"><button>Adicionar módulo</button></div></form><hr>';
 if(owner){
  const todas=modules.flatMap(m=>m.lessons),pub=todas.filter(l=>l.status!=='draft'),pend=pub.filter(semConteudo);
  html+='<div class="item"><strong>Checklist de publicação</strong><p class="tiny" style="margin-top:6px">'+pub.length+' publicada(s) · '+(todas.length-pub.length)+' rascunho(s) · '+pend.length+' publicada(s) sem conteúdo</p>'+(pend.length?'<p class="tiny" style="color:#b8860b;margin-top:4px">O aluno vê estas aulas na lista, mas elas não têm vídeo, texto nem material: '+esc(pend.map(l=>l.title).join(' · '))+'</p>':'<p class="tiny" style="margin-top:4px">Tudo que está publicado tem conteúdo.</p>')+'</div>';
  html+='<div class="flex" style="margin:4px 0 12px">'+[['todas','Todas'],['publicadas','Publicadas'],['rascunhos','Rascunhos'],['pendencias','Com pendências']].map(p=>'<button type="button" class="'+(filtro===p[0]?'alt':'subtle')+'" data-filtro="'+p[0]+'">'+p[1]+'</button>').join('')+'</div>';
 }
 modules.forEach((m,mi)=>{
  const visiveis=m.lessons.filter(l=>{
   if(!owner||filtro==='todas')return true;
   if(filtro==='publicadas')return l.status!=='draft';
   if(filtro==='rascunhos')return l.status==='draft';
   return l.status!=='draft'&&semConteudo(l);
  });
  if(owner&&filtro!=='todas'&&!visiveis.length)return;
  const ordenavel=filtro==='todas';
  html+='<div class="item">';
  if(owner){
   html+='<div class="flex"><input class="md-ren" data-ren="mod:'+esc(m.id)+'" value="'+esc(m.title)+'" maxlength="120" style="flex:1"><input type="number" min="0" max="3650" class="md-drip" data-drip="'+esc(m.id)+'" value="'+(m.unlock_days||0)+'" title="Liberação gradual: dias após a matrícula para este módulo ficar disponível (0 = imediato)" style="width:92px"><button type="button" class="alt" data-save="mod:'+esc(m.id)+'">Salvar</button>'+(mi>0?moveBtn(m.id,-1,'mod'):'')+(mi<modules.length-1?moveBtn(m.id,1,'mod'):'')+delBtn(m.id,'mod')+'</div>';
  }else html+='<h3>'+esc(m.title)+'</h3>';
  if(owner)html+='<form data-module="'+esc(m.id)+'" class="flex" style="margin-top:10px"><input name="title" required minlength="2" placeholder="Nome da nova aula" style="flex:1"><input name="youtube_url" placeholder="Link do YouTube (opcional)" maxlength="300" style="flex:1"><button>Adicionar aula</button></form>';
  visiveis.forEach((l,li)=>{
   const vazia=semConteudo(l),pendente=vazia&&l.status!=='draft';
   const tag=vazia?'Sem conteúdo':tiposAula(l).join(' + ');
   html+='<div class="item"><div class="flex"><strong>'+esc(l.title)+'</strong><span class="tag"'+(pendente?' style="color:#b8860b"':'')+'>'+tag+(pendente?' · pendência':'')+'</span>'+(owner?'<span class="tag" style="'+(l.status==='draft'?'color:#b8860b':'color:#0b8a5c')+'">'+(l.status==='draft'?'Rascunho · alunos não veem':'Publicada')+'</span>':'')+'</div>';
   if(owner){
    html+='<div class="flex" style="margin-top:8px"><input class="al-t" data-ren="aula:'+esc(l.id)+'" value="'+esc(l.title)+'" maxlength="120" style="flex:1"><input class="al-y" id="yt-'+esc(l.id)+'" value="'+esc(l.youtube_url||'')+'" placeholder="Link do YouTube" maxlength="300" style="flex:1"><button type="button" class="alt" data-save="aula:'+esc(l.id)+'">Salvar</button>'+(ordenavel&&li>0?moveBtn(l.id,-1,'aula'):'')+(ordenavel&&li<m.lessons.length-1?moveBtn(l.id,1,'aula'):'')+'<button type="button" class="alt" data-pub="'+esc(l.id)+'" data-st="'+esc(l.status||'published')+'">'+(l.status==='draft'?'Publicar':'Despublicar')+'</button>'+delBtn(l.id,'aula')+'</div>';
   }
   if(l.has_video)html+='<video controls preload="metadata" style="width:100%;max-height:420px;margin-top:12px;border-radius:12px" src="/api/lessons/'+esc(l.id)+'/video"></video>';
   if(owner)html+='<form data-upload="'+esc(l.id)+'"><label>Enviar vídeo MP4 ou WebM (máximo 250 MB)</label><input type="file" accept="video/mp4,video/webm" required><button style="margin-top:10px">Enviar vídeo</button><span class="tiny" data-progress="'+esc(l.id)+'"></span></form>';
   html+='</div>';
  });
  html+='</div>';
 });
 $('#editor').innerHTML=html;
 const si=$('#salvar-info');if(si)si.onclick=async()=>{try{await call('/courses/'+selected,'PATCH',{title:$('#curso-titulo').value,description:$('#curso-desc').value});await openCourse(selected);alertMsg('Título e descrição atualizados')}catch(x){alertMsg(x.message,true)}};
 const scg=$('#salvar-config');if(scg)scg.onclick=async()=>{try{await call('/membros/curso/'+selected+'/config','PUT',{watermark:$('#curso-wm').checked,support_email:$('#curso-suporte').value,terms:$('#curso-termos').value});await openCourse(selected);alertMsg('Configurações atualizadas')}catch(x){alertMsg(x.message,true)}};
 const sc=$('#salvar-capa');if(sc)sc.onclick=async()=>{try{await call('/courses/'+selected,'PATCH',{cover_url:$('#capa-curso').value});await openCourse(selected);alertMsg('Capa do curso atualizada')}catch(x){alertMsg(x.message,true)}};
 const nm=$('#new-module');if(nm)nm.onsubmit=async e=>{e.preventDefault();try{await call('/courses/'+selected+'/modules','POST',{title:new FormData(nm).get('title')});await openCourse(selected);alertMsg('Módulo criado')}catch(x){alertMsg(x.message,true)}};
 document.querySelectorAll('[data-filtro]').forEach(b=>b.onclick=()=>{filtro=b.dataset.filtro;render()});
 document.querySelectorAll('[data-module]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f);try{await call('/modules/'+f.dataset.module+'/lessons','POST',{title:d.get('title'),youtube_url:d.get('youtube_url')||undefined});await openCourse(selected);alertMsg('Aula criada como rascunho: adicione o conteúdo e clique em Publicar')}catch(x){alertMsg(x.message,true)}});
 document.querySelectorAll('[data-pub]').forEach(b=>b.onclick=async()=>{const novo=b.dataset.st==='draft'?'published':'draft';try{await call('/lessons/'+b.dataset.pub,'PATCH',{status:novo});await openCourse(selected);alertMsg(novo==='published'?'Aula publicada: alunos com acesso já podem ver':'Aula virou rascunho: alunos não veem mais')}catch(x){alertMsg(x.message,true)}});
 document.querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{
  const [kind,id]=b.dataset.save.split(':'),inp=document.querySelector('[data-ren="'+kind+':'+id+'"]');
  try{
   if(kind==='mod'){const drip=document.querySelector('[data-drip="'+id+'"]');await call('/modules/'+id,'PATCH',{title:inp.value,unlock_days:drip?Number(drip.value||0):0})}
   else{const yt=document.getElementById('yt-'+id);await call('/lessons/'+id,'PATCH',{title:inp.value,youtube_url:yt?yt.value:undefined})}
   await openCourse(selected);alertMsg(kind==='mod'?'Módulo renomeado':'Aula salva');
  }catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-move]').forEach(b=>b.onclick=async()=>{
  const [kind,dir,id]=b.dataset.move.split(':'),d=Number(dir);
  try{
   if(kind==='mod'){const i=modules.findIndex(m=>m.id===id),o=modules[i+d];await call('/modules/'+id,'PATCH',{position:o.position});await call('/modules/'+o.id,'PATCH',{position:modules[i].position})}
   else{const m=modules.find(m=>m.lessons.some(l=>l.id===id)),arr=m.lessons,i=arr.findIndex(l=>l.id===id),o=arr[i+d];await call('/lessons/'+id,'PATCH',{position:o.position});await call('/lessons/'+o.id,'PATCH',{position:arr[i].position})}
   await openCourse(selected);
  }catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{
  if(!b.dataset.arm){b.dataset.arm='1';b.textContent='Confirmar exclusão';b.style.color='#b00020';return}
  const [kind,id]=b.dataset.del.split(':');
  try{await call('/'+(kind==='mod'?'modules':'lessons')+'/'+id,'DELETE');await openCourse(selected);alertMsg(kind==='mod'?'Módulo excluído (aulas e vídeos junto)':'Aula excluída')}catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-upload]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const file=f.querySelector('input[type=file]').files[0];if(!file)return;if(file.size>250*1024*1024||!['video/mp4','video/webm'].includes(file.type))return alertMsg('Use MP4/WebM de até 250 MB',true);const btn=f.querySelector('button');btn.disabled=true;btn.textContent='Enviando...';const progress=f.querySelector('[data-progress]');progress.textContent=' Enviando '+(file.size/1048576).toFixed(1)+' MB';try{const r=await fetch('/api/lessons/'+f.dataset.upload+'/upload',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':file.type},body:file});const data=await r.json();if(!r.ok)throw Error(data.error);await openCourse(selected);alertMsg('Vídeo enviado com sucesso!')}catch(x){alertMsg(x.message,true);btn.disabled=false;btn.textContent='Enviar vídeo'}});
}
$('#new-course').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target);try{const c=await call('/courses','POST',Object.fromEntries(form));e.target.reset();await list();await openCourse(c.id);alertMsg('Curso criado com sucesso!')}catch(x){alertMsg(x.message,true)}};
list();
