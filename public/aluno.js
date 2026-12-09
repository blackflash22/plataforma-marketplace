const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(t,erro)=>{$('#msg').textContent=t||'';$('#msg').style.color=erro?'#b00020':'#0b8a5c'};
const show=id=>{for(const s of ['entrar','cadastro','meus'])$('#'+s).hidden=s!==id};
async function post(url,d){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Erro');return j}
async function cursos(){
 const r=await fetch('/api/aluno/cursos');if(!r.ok){show('entrar');return}
 const j=await r.json();show('meus');
 $('#lista').innerHTML=j.cursos.length?j.cursos.map(c=>'<article class="panel"><h3>'+esc(c.title)+'</h3><p>'+esc(c.aulas)+' aulas</p><a class="btn" href="/student.html?course='+encodeURIComponent(c.id)+'">Assistir</a></article>').join(''):'<p>Você ainda não tem cursos liberados. Use o mesmo e-mail da compra.</p>';
}
$('#f-login').onsubmit=async e=>{e.preventDefault();try{await post('/api/aluno/login',Object.fromEntries(new FormData(e.target)));msg('');cursos()}catch(x){msg(x.message,true)}};
$('#f-reg').onsubmit=async e=>{e.preventDefault();try{await post('/api/aluno/registrar',Object.fromEntries(new FormData(e.target)));msg('');cursos()}catch(x){msg(x.message,true)}};
$('#ir-cadastro').onclick=e=>{e.preventDefault();show('cadastro')};$('#ir-login').onclick=e=>{e.preventDefault();show('entrar')};
$('#sair').onclick=async e=>{e.preventDefault();await fetch('/api/logout',{method:'POST'});show('entrar')};
cursos();
