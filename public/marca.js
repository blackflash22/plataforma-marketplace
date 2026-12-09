// Minha marca: formulario de personalizacao white-label do produtor.
const $=s=>document.querySelector(s);
const esc=t=>String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
let cor='#C6F24E',logoUrl=null;
function aplicaCor(c){cor=c;document.documentElement.style.setProperty('--acc',c);document.querySelectorAll('.sw').forEach(s=>s.classList.toggle('on',s.dataset.c===c));const p=$('#picker');if(p.value.toLowerCase()!==c.toLowerCase())p.value=c;}
function preview(){
 const nome=$('#f-nome').value.trim()||'Sua marca';
 $('#pv-nome').textContent=nome;
 $('#em-topo').innerHTML=(logoUrl?'<img src="'+esc(logoUrl)+'" alt=""> ':'')+esc(nome);
 const rod=[];
 if($('#f-rodape').value.trim())rod.push($('#f-rodape').value.trim());
 if($('#f-end').value.trim())rod.push($('#f-end').value.trim());
 if($('#f-zap').value.trim())rod.push('Suporte: '+$('#f-zap').value.trim());
 $('#pv-rodape').textContent=rod.join(' · ');
 $('#em-rodape').textContent=rod.join(' · ');
 const soc=[];
 if($('#f-ig').value.trim())soc.push('ig');
 if($('#f-yt').value.trim())soc.push('yt');
 if($('#f-zap').value.trim())soc.push('wa');
 $('#pv-soc').innerHTML=soc.map(s=>'<span>'+s+'</span>').join('');
 const bv=$('#f-boasvindas').value.trim(),bvBox=$('#pv-bv');
 if(bv){bvBox.style.display='block';$('#pv-bv-nome').textContent=nome;$('#pv-bv-txt').textContent=bv}else bvBox.style.display='none';
}
function desenhaLogo(){const b=$('#logo-box');b.innerHTML=logoUrl?'<img src="'+esc(logoUrl)+'" alt="">':'<span>Enviar logo<br>PNG ou JPG<br>até 2 MB</span>';$('#pv-logo').innerHTML=logoUrl?'<img src="'+esc(logoUrl)+'" alt="">':'';preview();}
async function carrega(){
 const r=await fetch('/api/painel/marca');
 if(r.status===401){location.href='/';return}
 if(!r.ok)return;
 const j=await r.json().catch(()=>({}));
 const m=j&&j.marca;
 if(!m){desenhaLogo();return}
 $('#f-nome').value=m.brand_name||'';$('#f-cnpj').value=m.cnpj_cpf||'';$('#f-zap').value=m.support_whatsapp||'';
 $('#f-end').value=m.address||'';$('#f-rodape').value=m.footer_text||'';$('#f-ig').value=m.instagram||'';$('#f-yt').value=m.youtube||'';$('#f-boasvindas').value=m.welcome_text||'';
 aplicaCor(m.accent_color||'#C6F24E');
 logoUrl=m.logo_url||null;
 $('#favicon-estado').textContent=m.favicon_url?'✓ favicon enviado':'';
 desenhaLogo();
}
async function enviaArquivo(input,rota){
 const f=input.files&&input.files[0];if(!f)return;
 const r=await fetch(rota,{method:'PUT',headers:{'Content-Type':f.type},body:f});
 const j=await r.json().catch(()=>({}));
 if(!r.ok){msg(j.error||'Não foi possível enviar o arquivo.',false);return}
 return j;
}
async function salvar(){
 const b=$('#btn-salvar');b.disabled=true;
 const corpo={brand_name:$('#f-nome').value.trim(),cnpj_cpf:$('#f-cnpj').value.trim(),support_whatsapp:$('#f-zap').value.trim(),address:$('#f-end').value.trim(),footer_text:$('#f-rodape').value.trim(),instagram:$('#f-ig').value.trim(),youtube:$('#f-yt').value.trim(),accent_color:cor,welcome_text:$('#f-boasvindas').value.trim()};
 try{
  const r=await fetch('/api/painel/marca',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){msg(j.error||'Não foi possível salvar.',false)}
  else{msg('Personalização salva. Já vale para a área do aluno, o checkout e os próximos e-mails.',true)}
 }catch(e){msg('Erro de conexão ao salvar.',false)}
 b.disabled=false;
}
function msg(t,ok){const m=$('#msg');m.textContent=t||'';m.className='msg '+(ok?'ok':'erro');}
$('#swatches').addEventListener('click',e=>{const s=e.target.closest('.sw');if(s)aplicaCor(s.dataset.c)});
$('#picker').addEventListener('input',e=>aplicaCor(e.target.value));
document.querySelectorAll('input.txt,textarea').forEach(i=>i.addEventListener('input',preview));
$('#btn-salvar').addEventListener('click',salvar);
$('#logo-box').addEventListener('click',()=>$('#arq-logo').click());
$('#arq-logo').addEventListener('change',async e=>{const j=await enviaArquivo(e.target,'/api/painel/marca/logo');if(j&&j.url){logoUrl=j.url;desenhaLogo();msg('Logo atualizada.',true)}});
$('#btn-favicon').addEventListener('click',()=>$('#arq-favicon').click());
$('#arq-favicon').addEventListener('change',async e=>{const j=await enviaArquivo(e.target,'/api/painel/marca/favicon');if(j&&j.url){$('#favicon-estado').textContent='✓ favicon enviado';msg('Favicon atualizado.',true)}});
carrega();
