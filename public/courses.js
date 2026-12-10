const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const call=async(path,method='GET',data)=>{const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const obj=await r.json();if(!r.ok)throw Error(obj.error||'Erro');return obj};
const alertMsg=(s,bad=false)=>{$('#feedback').className=bad?'error':'success';$('#feedback').textContent=s};
// Mesma regra do servidor: texto de instrução ao produtor não é conteúdo de aula.
const PLACEHOLDER_CFG=/aqui\s+voc[eê]\s+vai\s+colocar|coloque\s+aqui|insira\s+aqui/i;
const tiposAula=l=>{const t=[];if(l.has_video)t.push('Vídeo');if(l.youtube_url)t.push('YouTube');if(l.has_attachment)t.push('Material');const tx=(l.content_text||'').trim();if(tx&&!PLACEHOLDER_CFG.test(tx))t.push('Texto');return t};
const semConteudo=l=>tiposAula(l).length===0;
let selected=null,courseData=null,produtos=[],vinculos=[],aba='conteudo',filtro='todas',editando=null,sujo=false;
const ABAS=[['conteudo','Conteúdo'],['config','Configurações'],['ofertas','Ofertas e acesso'],['previa','Prévia do aluno']];
window.addEventListener('beforeunload',e=>{if(sujo){e.preventDefault();e.returnValue=''}});
async function list(){try{const result=await call('/courses');$('#course-list').innerHTML=result.courses.length?result.courses.map(c=>'<div class="item"><strong>'+esc(c.title)+'</strong><p class="tiny">'+c.modules+' módulo(s)</p><button data-course="'+esc(c.id)+'">Editar</button></div>').join(''):'<p>Nenhum curso criado.</p>';document.querySelectorAll('[data-course]').forEach(b=>b.onclick=()=>openCourse(b.dataset.course));}catch(e){$('#course-list').innerHTML='<p class="error">Faça login no painel para gerenciar cursos.</p>'}}
async function openCourse(id,manterAba=false){try{
 const fold=$('#novo-curso-fold');if(fold)fold.open=false;
 const [st,pr,pc]=await Promise.all([call('/courses/'+id+'/structure'),call('/products'),call('/product-courses')]);
 courseData=st;produtos=pr.products;vinculos=pc.links;selected=id;sujo=false;
 if(!manterAba){aba='conteudo';editando=null}
 render();
}catch(e){alertMsg(e.message,true)}}
const moveBtn=(id,dir,kind)=>{const nome=(kind==='mod'?'módulo':'aula')+' para '+(dir<0?'cima':'baixo');return '<button type="button" class="subtle" title="Mover '+nome+'" aria-label="Mover '+nome+'" data-move="'+kind+':'+dir+':'+esc(id)+'">'+(dir<0?'↑':'↓')+'</button>'};
const delBtn=(id,kind,rotulo,nome)=>'<button type="button" class="subtle" data-del="'+kind+':'+esc(id)+'"'+(nome?' data-nome="'+esc(nome)+'"':'')+'>'+(rotulo||'Excluir')+'</button>';
const tagStatus=l=>'<span class="tag" style="'+(l.status==='draft'?'color:#b8860b':'color:#0b8a5c')+'">'+(l.status==='draft'?'Rascunho · alunos não veem':'Publicada')+'</span>';
function render(){
 const {course,modules,owner}=courseData;
 if(!owner){
  let html='<h2>'+esc(course.title)+'</h2><p>'+esc(course.description)+'</p>';
  modules.forEach(m=>{html+='<div class="item"><h3>'+esc(m.title)+'</h3>'+m.lessons.map(l=>{const tipos=tiposAula(l);return '<p>'+esc(l.title)+' <span class="tag">'+(tipos.length?tipos.join(' + '):'Sem conteúdo')+'</span></p>'}).join('')+'</div>'});
  $('#editor').innerHTML=html;return;
 }
 const todas=modules.flatMap(m=>m.lessons.map(l=>({...l,modTitle:m.title}))),pub=todas.filter(l=>l.status!=='draft'),pend=pub.filter(semConteudo);
 let html='<h2 style="margin-bottom:2px">'+esc(course.title)+'</h2>'
  +'<nav class="tabbar" id="abas">'+ABAS.map(a=>'<button type="button" data-aba="'+a[0]+'" class="'+(aba===a[0]?'on':'')+'">'+a[1]+'</button>').join('')+'</nav>';
 if(aba==='conteudo'){
  html+='<div class="item"><strong>Checklist de publicação</strong><p class="tiny" style="margin-top:6px">'+pub.length+' publicada(s) · '+(todas.length-pub.length)+' rascunho(s) · '+pend.length+' publicada(s) sem conteúdo</p>'+(pend.length?'<details class="pend-resumo" style="margin-top:8px"><summary style="cursor:pointer;font-weight:700;color:#b8860b">'+pend.length+' aula(s) sem conteúdo · Revisar</summary><ul style="list-style:none;padding:0;margin:10px 0 0">'+pend.map(l=>'<li style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line)"><span class="tiny">'+esc(l.modTitle)+' · <strong>'+esc(l.title)+'</strong></span><button type="button" class="subtle" data-edit="'+esc(l.id)+'">Abrir edição</button></li>').join('')+'</ul></details>':'<p class="tiny" style="margin-top:4px">Tudo que está publicado tem conteúdo.</p>')+'</div>';
  html+='<div class="flex" style="margin:4px 0 6px"><input id="busca" placeholder="Buscar aula por nome" maxlength="120" style="flex:1"><button type="button" class="subtle" id="limpar-busca">Limpar</button></div>';
  html+='<div class="flex" style="margin:0 0 12px">'+[['todas','Todas'],['publicadas','Publicadas'],['rascunhos','Rascunhos'],['pendencias','Com pendências']].map(p=>'<button type="button" class="'+(filtro===p[0]?'alt':'subtle')+'" data-filtro="'+p[0]+'">'+p[1]+'</button>').join('')+'</div>';
  html+='<form id="new-module"><label>Novo módulo</label><div class="flex"><input name="title" placeholder="Ex.: Módulo 1: Introdução" required minlength="2" style="flex:1"><button>Adicionar módulo</button></div></form>';
  html+='<p id="sem-resultado" class="tiny" style="display:none">Nenhuma aula encontrada. <button type="button" class="subtle" data-limpar>Limpar busca</button></p>';
  const ordenavel=filtro==='todas';
  modules.forEach((m,mi)=>{
   const visiveis=m.lessons.filter(l=>{
    if(filtro==='todas')return true;
    if(filtro==='publicadas')return l.status!=='draft';
    if(filtro==='rascunhos')return l.status==='draft';
    return l.status!=='draft'&&semConteudo(l);
   });
   if(filtro!=='todas'&&!visiveis.length)return;
   const aberto=mi===0||filtro!=='todas'||editando&&m.lessons.some(l=>l.id===editando);
   html+='<details class="item" data-mod-d'+(aberto?' open':'')+'><summary style="cursor:pointer"><strong>'+esc(m.title)+'</strong> <span class="tiny">'+m.lessons.length+' aula(s)</span></summary>';
   html+='<div class="flex" style="margin:8px 0"><input class="md-ren" data-ren="mod:'+esc(m.id)+'" value="'+esc(m.title)+'" maxlength="120" style="flex:1" data-sujo><input type="number" min="0" max="3650" class="md-drip" data-drip="'+esc(m.id)+'" value="'+(m.unlock_days||0)+'" title="Liberação gradual: dias após a matrícula para este módulo ficar disponível (0 = imediato)" style="width:92px"><input type="date" data-rel="'+esc(m.id)+'" value="'+esc(m.release_at?m.release_at.slice(0,10):'')+'" title="Liberação em data certa (fuso do curso); vazio = sem data"><input type="date" data-exp="'+esc(m.id)+'" value="'+esc(m.expires_at?m.expires_at.slice(0,10):'')+'" title="Expiração: último dia de acesso (fuso do curso); vazio = sem expiração"><button type="button" class="alt" data-save="mod:'+esc(m.id)+'">Salvar módulo</button>'+(mi>0?moveBtn(m.id,-1,'mod'):'')+(mi<modules.length-1?moveBtn(m.id,1,'mod'):'')+delBtn(m.id,'mod','Excluir módulo',m.title)+'</div>';
   html+='<form data-module="'+esc(m.id)+'" class="flex" style="margin:0 0 10px"><input name="title" required minlength="2" placeholder="Nome da nova aula" style="flex:1"><input name="youtube_url" placeholder="Link do YouTube (opcional)" maxlength="300" style="flex:1"><button>Adicionar aula</button></form>';
   visiveis.forEach(l=>{
    const vazia=semConteudo(l),pendente=vazia&&l.status!=='draft';
    const tipos=tiposAula(l),tag=vazia?'Sem conteúdo':tipos.join(' + ');
    html+='<div class="item" data-aula-row data-nome="'+esc(l.title.toLowerCase())+'"><div class="flex"><strong>'+esc(l.title)+'</strong><span class="tag"'+(pendente?' style="color:#b8860b"':'')+'>'+tag+(pendente?' · pendência':'')+'</span>'+tagStatus(l)+'<button type="button" class="alt" data-edit="'+esc(l.id)+'">'+(editando===l.id?'Fechar edição':'Editar')+'</button></div>';
    if(editando===l.id){
     const li=m.lessons.findIndex(x=>x.id===l.id);
     html+='<div class="inline-box" data-sujo-box><p class="tiny" style="margin-top:0">Editando uma aula por vez — curso <strong>'+esc(course.title)+'</strong> · módulo <strong>'+esc(m.title)+'</strong></p>'
      +'<div class="flex"><input class="al-t" data-ren="aula:'+esc(l.id)+'" value="'+esc(l.title)+'" maxlength="120" style="flex:1" data-sujo><input class="al-y" id="yt-'+esc(l.id)+'" value="'+esc(l.youtube_url||'')+'" placeholder="Link do YouTube" maxlength="300" style="flex:1" data-sujo></div>'
      +'<div class="flex" style="margin-top:8px"><button type="button" class="btn" data-save="aula:'+esc(l.id)+'">Salvar aula</button>'+(ordenavel&&li>0?moveBtn(l.id,-1,'aula'):'')+(ordenavel&&li<m.lessons.length-1?moveBtn(l.id,1,'aula'):'')+'</div>'
      +'<div class="flex" style="margin-top:6px"><button type="button" class="alt" data-pub="'+esc(l.id)+'" data-st="'+esc(l.status||'published')+'">'+(l.status==='draft'?'Publicar':'Despublicar')+'</button><button type="button" class="subtle" data-cancel>Descartar alterações</button>'+delBtn(l.id,'aula','Excluir aula',l.title)+'</div>'
      +'<p class="tiny" data-dirty-hint style="display:none;color:#b8860b">Alterações não salvas.</p>';
     if(l.has_video)html+='<video controls preload="metadata" style="width:100%;max-height:420px;margin-top:12px;border-radius:12px" src="/api/lessons/'+esc(l.id)+'/video"></video>';
     html+='<form data-upload="'+esc(l.id)+'" style="margin-top:10px"><label>Enviar vídeo MP4 ou WebM (máximo 250 MB)</label><input type="file" accept="video/mp4,video/webm" required><button style="margin-top:10px">Enviar vídeo</button><span class="tiny" data-progress="'+esc(l.id)+'"></span></form>';
     html+='</div>';
    }
    html+='</div>';
   });
   html+='</details>';
  });
 }
 if(aba==='config'){
  html+='<div class="item"><label>Título do curso</label><input id="curso-titulo" value="'+esc(course.title)+'" maxlength="120" data-sujo><label style="margin-top:10px">Descrição do curso</label><textarea id="curso-desc" rows="3" maxlength="1500" data-sujo>'+esc(course.description)+'</textarea><button type="button" class="alt" id="salvar-info" style="margin-top:10px">Salvar título e descrição</button><p class="tiny">É essa descrição que aparece para o aluno logo abaixo do título, na página do curso.</p></div>';
  html+='<div class="item"><label>Imagem de capa do curso</label>'+(course.cover_url?'<img src="'+esc(course.cover_url)+'" alt="Prévia da capa" style="max-width:240px;border-radius:10px;margin-bottom:10px;display:block">':'<p class="tiny">Sem capa ainda.</p>')+'<input type="file" id="capa-file" accept="image/jpeg,image/png,image/webp"><p class="tiny">Envie JPG, PNG ou WebP de até 5 MB. Tamanho ideal: 1600×900 px (paisagem) ou 800×1000 px (retrato).</p><div class="flex" style="margin-top:8px"><input id="capa-curso" value="'+esc(course.cover_url||'')+'" placeholder="Ou cole um caminho /media/img/... ou link https" maxlength="300" style="flex:1" data-sujo><button type="button" class="alt" id="salvar-capa">Salvar caminho</button></div></div>';
  html+='<div class="item"><strong>Configurações do curso</strong><label style="margin-top:10px"><input type="checkbox" id="curso-wm"'+(course.watermark?' checked':'')+'> Marca d\'água com o e-mail do aluno sobre o vídeo (anti-pirataria)</label><label style="margin-top:10px"><input type="checkbox" id="curso-mod"'+((course.moderacao||course.comment_moderation)?' checked':'')+'> Moderar comentários: alunos só aparecem após aprovação</label><label style="margin-top:10px">E-mail de suporte aos alunos</label><input id="curso-suporte" type="email" value="'+esc(course.support_email||'')+'" maxlength="200" placeholder="suporte@suaempresa.com" data-sujo><label style="margin-top:10px">Termos de uso do curso (opcional)</label><textarea id="curso-termos" rows="4" maxlength="20000" data-sujo>'+esc(course.terms||'')+'</textarea><button type="button" class="alt" id="salvar-config" style="margin-top:10px">Salvar configurações</button></div>';
 }
 if(aba==='ofertas'){
  const deste=vinculos.filter(v=>v.course_id===selected);
  html+='<div class="item"><strong>Cursos vinculados a produtos</strong>'+(deste.length?deste.map(v=>'<p class="tiny" style="margin-top:6px">✓ '+esc(v.product_title)+' → este curso</p>').join(''):'<p class="tiny" style="color:#b8860b;margin-top:6px">Nenhum produto entrega este curso ainda.</p>')+'</div>';
  html+='<form id="link-course" class="item"><strong>Vincular produto a este curso</strong><p class="tiny">O acesso é liberado automaticamente após a confirmação do pagamento por um gateway homologado.</p><label>Produto</label><select name="product_id" required>'+produtos.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.title)+'</option>').join('')+'</select><button style="margin-top:10px">Vincular produto</button></form>';
  html+='<form id="grant-student" class="item"><strong>Convidar aluno por e-mail</strong><p class="tiny">Libera o acesso sem gerar venda. Se o e-mail ainda não tiver conta, a plataforma cria e envia o login e a senha temporária por e-mail.</p><label>E-mail do aluno</label><input type="email" name="email" required placeholder="aluno@exemplo.com"><label>Nome do aluno (opcional, só para conta nova)</label><input name="name" maxlength="120" placeholder="Nome completo"><button style="margin-top:12px">Liberar acesso</button></form>';
 }
 if(aba==='previa'){
  html+='<div class="item"><strong>Prévia do aluno</strong><p>Veja o curso exatamente como um aluno vê: player, lista de aulas e retomada.</p><p class="tiny">A prévia abre em outra aba e não grava nada: seu progresso e o dos alunos ficam intactos.</p><p style="margin-top:10px"><a class="alt" style="display:inline-block;padding:10px 18px;border-radius:8px;text-decoration:none" target="_blank" rel="noopener" href="/student.html?course='+encodeURIComponent(selected)+'&previa=1">Abrir prévia do aluno ↗</a></p></div>';
 }
 $('#editor').innerHTML=html;
 ligar();
}
function filtraBusca(){
 const q=($('#busca')?$('#busca').value:'').trim().toLowerCase(),rows=document.querySelectorAll('[data-aula-row]');let vis=0;
 rows.forEach(r=>{const ok=!q||r.dataset.nome.includes(q);r.style.display=ok?'':'none';if(ok)vis++});
 document.querySelectorAll('[data-mod-d]').forEach(d=>{if(!q){d.open=d.dataset.aberto==='1';return}const algum=[...d.querySelectorAll('[data-aula-row]')].some(r=>r.style.display!=='none');d.open=algum});
 const sr=$('#sem-resultado');if(sr)sr.style.display=q&&!vis?'':'none';
}
function ligar(){
 document.querySelectorAll('[data-mod-d]').forEach(d=>{d.dataset.aberto=d.open?'1':'0';d.querySelector('summary').addEventListener('click',()=>setTimeout(()=>{d.dataset.aberto=d.open?'1':'0'}))});
 document.querySelectorAll('#abas [data-aba]').forEach(b=>b.onclick=()=>{if(sujo&&aba!==b.dataset.aba&&!confirm('Há alterações não salvas. Trocar de aba descarta o que não foi salvo. Continuar?'))return;aba=b.dataset.aba;sujo=false;render()});
 document.querySelectorAll('[data-filtro]').forEach(b=>b.onclick=()=>{filtro=b.dataset.filtro;render()});
 const bq=$('#busca');if(bq)bq.oninput=filtraBusca;
 const lb=$('#limpar-busca');if(lb)lb.onclick=()=>{$('#busca').value='';filtraBusca()};
 document.querySelectorAll('[data-limpar]').forEach(b=>b.onclick=()=>{const i=$('#busca');if(i){i.value='';filtraBusca()}});
 document.querySelectorAll('[data-sujo]').forEach(el=>el.addEventListener('input',()=>{sujo=true;const h=document.querySelector('[data-dirty-hint]');if(h)h.style.display=''}));
 const si=$('#salvar-info');if(si)si.onclick=async()=>{try{await call('/courses/'+selected,'PATCH',{title:$('#curso-titulo').value,description:$('#curso-desc').value});await openCourse(selected,true);alertMsg('Título e descrição atualizados')}catch(x){alertMsg(x.message,true)}};
 const scg=$('#salvar-config');if(scg)scg.onclick=async()=>{try{await call('/membros/curso/'+selected+'/config','PUT',{watermark:$('#curso-wm').checked,comment_moderation:$('#curso-mod').checked,support_email:$('#curso-suporte').value,terms:$('#curso-termos').value});await openCourse(selected,true);alertMsg('Configurações atualizadas')}catch(x){alertMsg(x.message,true)}};
 const sc=$('#salvar-capa');if(sc)sc.onclick=async()=>{try{await call('/courses/'+selected,'PATCH',{cover_url:$('#capa-curso').value});await openCourse(selected,true);alertMsg('Capa do curso atualizada')}catch(x){alertMsg(x.message,true)}};
 const cf=$('#capa-file');if(cf)cf.onchange=async()=>{const f=cf.files[0];if(!f)return;if(f.size>5*1024*1024)return alertMsg('Imagem acima de 5 MB',true);try{const r=await fetch('/api/courses/'+selected+'/capa',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':f.type},body:f});const d=await r.json();if(!r.ok)throw Error(d.error||'Falha no envio');await openCourse(selected,true);alertMsg('Capa enviada e aplicada ao curso')}catch(x){alertMsg(x.message,true)}};
 const nm=$('#new-module');if(nm)nm.onsubmit=async e=>{e.preventDefault();try{await call('/courses/'+selected+'/modules','POST',{title:new FormData(nm).get('title')});await openCourse(selected,true);alertMsg('Módulo criado')}catch(x){alertMsg(x.message,true)}};
 const lc=$('#link-course');if(lc)lc.onsubmit=async e=>{e.preventDefault();try{await call('/product-courses','POST',{product_id:new FormData(lc).get('product_id'),course_id:selected});await openCourse(selected,true);alertMsg('Produto vinculado a este curso')}catch(x){alertMsg(x.message,true)}};
 const gs=$('#grant-student');if(gs)gs.onsubmit=async e=>{e.preventDefault();try{const r=await call('/courses/invite','POST',{...Object.fromEntries(new FormData(gs)),course_id:selected});gs.reset();alertMsg(r.notice||'Acesso liberado.')}catch(x){alertMsg(x.message,true)}};
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>{
  if(editando===b.dataset.edit){editando=null;sujo=false;render();return}
  if(sujo){alertMsg('Você tem alterações não salvas: salve a aula ou descarte antes de editar outra.',true);return}
  editando=b.dataset.edit;render();
  const box=document.querySelector('[data-sujo-box]');if(box)box.scrollIntoView({block:'start',behavior:'smooth'});
 });
 document.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=()=>{editando=null;sujo=false;render();alertMsg('Alterações descartadas')});
 document.querySelectorAll('[data-module]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f);try{await call('/modules/'+f.dataset.module+'/lessons','POST',{title:d.get('title'),youtube_url:d.get('youtube_url')||undefined});await openCourse(selected,true);alertMsg('Aula criada como rascunho: adicione o conteúdo e clique em Publicar')}catch(x){alertMsg(x.message,true)}});
 document.querySelectorAll('[data-pub]').forEach(b=>b.onclick=async()=>{const novo=b.dataset.st==='draft'?'published':'draft';try{await call('/lessons/'+b.dataset.pub,'PATCH',{status:novo});await openCourse(selected,true);alertMsg(novo==='published'?'Aula publicada: alunos com acesso já podem ver':'Aula virou rascunho: alunos não veem mais')}catch(x){alertMsg(x.message,true)}});
 document.querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{
  const [kind,id]=b.dataset.save.split(':'),inp=document.querySelector('[data-ren="'+kind+':'+id+'"]');
  try{
   if(kind==='mod'){const drip=document.querySelector('[data-drip="'+id+'"]'),rel=document.querySelector('[data-rel="'+id+'"]'),exp=document.querySelector('[data-exp="'+id+'"]');await call('/modules/'+id,'PATCH',{title:inp.value,unlock_days:drip?Number(drip.value||0):0,release_at:rel&&rel.value?rel.value:null,expires_at:exp&&exp.value?exp.value:null})}
   else{const yt=document.getElementById('yt-'+id);await call('/lessons/'+id,'PATCH',{title:inp.value,youtube_url:yt?yt.value:undefined})}
   sujo=false;await openCourse(selected,true);alertMsg(kind==='mod'?'Módulo salvo':'Aula salva');
  }catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-move]').forEach(b=>b.onclick=async()=>{
  const [kind,dir,id]=b.dataset.move.split(':'),d=Number(dir),modules=courseData.modules;
  try{
   if(kind==='mod'){const i=modules.findIndex(m=>m.id===id),o=modules[i+d];await call('/modules/'+id,'PATCH',{position:o.position});await call('/modules/'+o.id,'PATCH',{position:modules[i].position})}
   else{const m=modules.find(m=>m.lessons.some(l=>l.id===id)),arr=m.lessons,i=arr.findIndex(l=>l.id===id),o=arr[i+d];await call('/lessons/'+id,'PATCH',{position:o.position});await call('/lessons/'+o.id,'PATCH',{position:arr[i].position})}
   await openCourse(selected,true);
  }catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{
  if(!b.dataset.arm){b.dataset.arm='1';b.textContent='Confirmar exclusão'+(b.dataset.nome?' de "'+(b.dataset.nome.length>40?b.dataset.nome.slice(0,40)+'…':b.dataset.nome)+'"':'');b.style.color='#b00020';return}
  const [kind,id]=b.dataset.del.split(':');
  try{await call('/'+(kind==='mod'?'modules':'lessons')+'/'+id,'DELETE');if(editando===id)editando=null;await openCourse(selected,true);alertMsg(kind==='mod'?'Módulo excluído (aulas e vídeos junto)':'Aula excluída')}catch(x){alertMsg(x.message,true)}
 });
 document.querySelectorAll('[data-upload]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const file=f.querySelector('input[type=file]').files[0];if(!file)return;if(file.size>250*1024*1024||!['video/mp4','video/webm'].includes(file.type))return alertMsg('Use MP4/WebM de até 250 MB',true);const btn=f.querySelector('button');btn.disabled=true;btn.textContent='Enviando...';const progress=f.querySelector('[data-progress]');progress.textContent=' Enviando '+(file.size/1048576).toFixed(1)+' MB';try{const r=await fetch('/api/lessons/'+f.dataset.upload+'/upload',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':file.type},body:file});const data=await r.json();if(!r.ok)throw Error(data.error);await openCourse(selected,true);alertMsg('Vídeo enviado com sucesso!')}catch(x){alertMsg(x.message,true);btn.disabled=false;btn.textContent='Enviar vídeo'}});
}
$('#new-course').onsubmit=async e=>{e.preventDefault();const form=new FormData(e.target);try{const c=await call('/courses','POST',Object.fromEntries(form));e.target.reset();await list();await openCourse(c.id);alertMsg('Curso criado com sucesso!')}catch(x){alertMsg(x.message,true)}};
list().then(()=>{const alvo=new URLSearchParams(location.search).get('curso');if(alvo&&document.querySelector('[data-course="'+CSS.escape(alvo)+'"]'))openCourse(alvo)});
