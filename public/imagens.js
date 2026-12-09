const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(t,e)=>{$('#msg').textContent=t||'';$('#msg').style.color=e?'#b00020':'#0b8a5c'};
async function req(url,opt){const r=await fetch(url,opt);const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Erro');return j}
async function produtos(){try{const j=await req('/api/products');$('#produto').innerHTML=j.products.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.title)+'</option>').join('');const pre=new URLSearchParams(location.search).get('produto');if(pre&&j.products.some(p=>p.id===pre))$('#produto').value=pre;if(j.products.length)galeria()}catch(e){msg('Entre pelo painel do produtor para gerenciar imagens.',true)}}
async function galeria(){const id=$('#produto').value;if(!id)return;const j=await req('/api/products/'+id+'/images');
 $('#galeria').innerHTML=j.images.length?j.images.map((i,n)=>'<figure style="width:160px;margin:0"><img src="/media/img/'+esc(i.id)+'" alt="Imagem do produto" style="width:160px;height:120px;object-fit:contain;background:#0D0F14;border-radius:8px"><figcaption>'+(n===0?'<b>Capa</b>':'<button class="btn" data-capa="'+esc(i.id)+'">Definir capa</button>')+' <button class="btn" data-del="'+esc(i.id)+'">Excluir</button></figcaption></figure>').join(''):'<p>Nenhuma imagem enviada.</p>';
 document.querySelectorAll('[data-capa]').forEach(b=>b.onclick=async()=>{try{await req('/api/products/'+id+'/images/'+b.dataset.capa+'/capa',{method:'POST'});galeria()}catch(e){msg(e.message,true)}});
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(!b.dataset.arm){b.dataset.arm='1';b.textContent='Confirmar exclusão';b.style.color='#b00020';return}try{await req('/api/products/'+id+'/images/'+b.dataset.del,{method:'DELETE'});galeria()}catch(e){msg(e.message,true)}})}
$('#produto').onchange=galeria;
$('#arquivo').onchange=async e=>{const id=$('#produto').value;for(const f of e.target.files){try{await req('/api/products/'+id+'/images',{method:'PUT',headers:{'Content-Type':f.type},body:f})}catch(x){msg(f.name+': '+x.message,true);return}}msg('Imagens enviadas');e.target.value='';galeria()};
produtos();
