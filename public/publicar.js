const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const msg=(t,e)=>{$('#msg').textContent=t||'';$('#msg').style.color=e?'#b00020':'#16865e';if(t)$('#msg').scrollIntoView({block:'nearest'})};
async function api(path,method='GET',data){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Erro');return j}
const st={product:null,offers:[],course:null,modulos:[]};
const ytOk=u=>!u||/(?:youtu\.be\/|v=)([\w-]{11})/.test(u);
function steps(n){$('#steps').innerHTML=['Dados e preço','Conteúdo','Publicar'].map((t,i)=>'<span class="tag" style="'+(i+1===n?'background:#16865e;color:#fff':'')+'">'+(i+1)+'. '+t+'</span>').join(' ');[1,2,3].forEach(i=>$('#passo'+i).hidden=i!==n)}
// Passo 1: ofertas dinâmicas
function addOferta(){const d=document.createElement('div');d.className='grid';d.innerHTML='<div><label>Nome do plano</label><input class="of-nome" placeholder="Ex.: Anual" maxlength="60"></div><div><label>Preço (R$)</label><input class="of-preco" type="number" min="1" step="0.01" placeholder="297.00"></div><div><label>Cobrança</label><select class="of-tipo"><option value="unico">Única</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></div><div style="align-self:end"><button type="button" class="subtle" onclick="this.parentElement.parentElement.remove()">remover</button></div>';$('#ofertas').appendChild(d)}
$('#add-oferta').onclick=addOferta;
$('#f-dados').onsubmit=async e=>{
 e.preventDefault();msg('');
 try{
  const d=Object.fromEntries(new FormData(e.target));
  const ofertas=[...document.querySelectorAll('#ofertas>div')].map(x=>({name:x.querySelector('.of-nome').value.trim(),price:Number(x.querySelector('.of-preco').value),billing:x.querySelector('.of-tipo').value})).filter(o=>o.name&&o.price>=1);
  const price=Number(d.price);
  if(!ofertas.length&&!(price>=1))throw Error('Informe o preço base ou crie um plano.');
  if(st.product){steps(2);return} // edição simples: segue sem recriar
  st.product=await api('/products','POST',{title:d.title,description:d.description,price:ofertas.length?(ofertas[0].price):price});
  for(const o of ofertas.slice(0,20))await api('/painel/ofertas','POST',{product_id:st.product.id,name:o.name,price:o.price,billing:o.billing});
  st.offers=ofertas;
  msg('Produto criado. Agora o conteúdo.');steps(2);
 }catch(x){msg(x.message,true)}
};
// Passo 2: módulos e aulas
function addModulo(titulo=''){const i=document.querySelectorAll('#modulos>div').length;const d=document.createElement('div');d.className='item';d.innerHTML='<label>Módulo '+(i+1)+'</label><input class="md-titulo" placeholder="Ex.: Módulo 1: Introdução" value="'+esc(titulo)+'" maxlength="120"><div class="md-aulas"></div><button type="button" class="subtle md-add">+ adicionar aula</button>';d.querySelector('.md-add').onclick=()=>addAula(d);$('#modulos').appendChild(d);addAula(d)}
function addAula(m){const a=m.querySelector('.md-aulas');const d=document.createElement('div');d.className='grid';d.style.margin='8px 0';d.innerHTML='<div><input class="al-titulo" placeholder="Nome da aula" maxlength="120"></div><div><input class="al-yt" placeholder="Link do YouTube (opcional)" maxlength="300"></div><div style="align-self:center"><button type="button" class="subtle" onclick="this.parentElement.parentElement.remove()">remover</button></div>';a.appendChild(d)}
$('#add-modulo').onclick=()=>addModulo();
document.querySelectorAll('input[name=modo]').forEach(r=>r.onchange=()=>{const novo=document.querySelector('input[name=modo]:checked').value==='novo';$('#f-curso-novo').hidden=!novo;$('#f-curso-existente').hidden=novo});
$('#volta1').onclick=()=>steps(1);
$('#continua2').onclick=async()=>{
 msg('');
 try{
  const novo=document.querySelector('input[name=modo]:checked').value==='novo';
  if(!st.course){
   if(novo){const t=$('#f-curso-novo').title.value.trim();if(t.length<3)throw Error('Dê um título ao curso (ou escolha um existente).');st.course=await api('/courses','POST',{title:t,description:''})}
   else{const cid=$('#cursos-sel').value;if(!cid)throw Error('Escolha um curso.');st.course={id:cid}}
   await api('/product-courses','POST',{product_id:st.product.id,course_id:st.course.id});
  }
  const mods=[...document.querySelectorAll('#modulos>div')];
  let criadas=0;
  for(const m of mods){
   const titulo=m.querySelector('.md-titulo').value.trim();if(titulo.length<2)continue;
   if(!m.dataset.id){const r=await api('/courses/'+st.course.id+'/modules','POST',{title:titulo});m.dataset.id=r.id}
   for(const a of m.querySelectorAll('.md-aulas>div')){
    if(a.dataset.id)continue;
    const t=a.querySelector('.al-titulo').value.trim(),yt=a.querySelector('.al-yt').value.trim();
    if(t.length<2)continue;
    if(!ytOk(yt)){a.querySelector('.al-yt').style.borderColor='#b00020';throw Error('Link do YouTube inválido na aula "'+t+'".')}
    const r=await api('/modules/'+m.dataset.id+'/lessons','POST',{title:t,youtube_url:yt||undefined});
    a.dataset.id=r.id;criadas++;
   }
  }
  msg(criadas?'Conteúdo salvo ('+criadas+' aulas).':'Conteúdo salvo.');
  checklist();steps(3);
 }catch(x){msg(x.message,true)}
};
$('#volta2').onclick=()=>steps(2);
// Passo 3: checklist
async function checklist(){
 const [prods,links,estrutura]=await Promise.all([api('/products'),api('/product-courses'),api('/courses/'+st.course.id+'/structure')]);
 const p=prods.products.find(x=>x.id===st.product.id);
 const ofertas=await api('/painel/ofertas?product_id='+st.product.id);
 const aulas=estrutura.modules.flatMap(m=>m.lessons);
 const comVideo=aulas.filter(l=>l.has_video||l.youtube_url).length;
 const itens=[
  ['Produto criado',!!p],
  ['Preço: planos ou preço base',ofertas.ofertas.length>0||p.price_cents>=100,ofertas.ofertas.length?ofertas.ofertas.length+' plano(s)':cash(p.price_cents)],
  ['Curso vinculado',links.links.some(l=>l.product_id===st.product.id&&l.course_id===st.course.id)],
  ['Aulas criadas',aulas.length>0,aulas.length+' aula(s), '+comVideo+' com vídeo'],
  ['Imagem do produto',!!p.image_url,'opcional — envie na página Imagens']
 ];
 $('#checklist').innerHTML='<ul>'+itens.map(i=>'<li>'+(i[1]?'✅':'⚠️')+' '+i[0]+(i[2]?' <span class="tiny">('+esc(i[2])+')</span>':'')+'</li>').join('')+'</ul>';
 const url=location.origin+'/?checkout='+encodeURIComponent(p.slug);
 $('#link-final').innerHTML='<p><strong>Seu link de checkout:</strong></p><p><code>'+esc(url)+'</code></p><button class="alt" id="copiar">Copiar link</button>';
 $('#abrir-checkout').href=url;
 $('#copiar').onclick=()=>{navigator.clipboard.writeText(url).then(()=>msg('Link copiado!'))};
}
(async()=>{
 try{
  await api('/me');
  const cs=await api('/courses');
  $('#cursos-sel').innerHTML=cs.courses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('');
  if(!cs.courses.length)document.querySelector('input[name=modo][value=existente]').disabled=true;
  addModulo();steps(1);
 }catch{msg('Faça login no painel para publicar um produto.',true)}
})();
