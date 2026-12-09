const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=c=>(Number(c||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
async function api(path,method='GET',data){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined}),j=await r.json();if(!r.ok)throw Error(j.error||'Falha');return j}
const flash=(s,bad)=>{const f=$('#flash');f.className=bad?'flash bad':'flash good';f.textContent=s};
async function load(){
 const [ov,us]=await Promise.all([api('/admin/overview'),api('/admin/users')]);
 $('#cards').innerHTML=
  '<div class="stat"><small>CONTAS</small><b>'+ov.users+'</b></div>'+
  '<div class="stat"><small>PRODUTORES</small><b>'+ov.producers+'</b></div>'+
  '<div class="stat"><small>PRODUTOS</small><b>'+ov.products+'</b></div>'+
  '<div class="stat"><small>CURSOS</small><b>'+ov.courses+'</b></div>'+
  '<div class="stat"><small>ALUNOS</small><b>'+ov.students+'</b></div>'+
  '<div class="stat"><small>PEDIDOS</small><b>'+ov.orders+'</b></div>'+
  '<div class="stat"><small>VENDAS</small><b>'+cash(ov.gross_cents)+'</b></div>';
 $('#rows').innerHTML=us.users.map(x=>'<tr>'+
  '<td><strong>'+esc(x.name)+'</strong>'+(x.is_admin?' <span class="tag admin">ADMIN</span>':'')+'</td>'+
  '<td>'+esc(x.email)+'</td>'+
  '<td class="num">'+x.products+'</td><td class="num">'+x.courses+'</td><td class="num">'+x.students+'</td><td class="num">'+x.orders+'</td><td class="num">'+cash(x.gross_cents)+'</td>'+
  '<td>'+(x.suspended?'<span class="tag suspenso">SUSPENSO</span>':'<span class="tag ativo">ATIVO</span>')+'</td>'+
  '<td>'+(x.is_admin?'':'<button class="acao '+(x.suspended?'':'danger')+'" data-sus="'+esc(x.id)+'" data-s="'+(x.suspended?'0':'1')+'">'+(x.suspended?'Reativar':'Suspender')+'</button>')+'</td>'+
  '</tr>').join('');
 document.querySelectorAll('[data-sus]').forEach(b=>b.onclick=async()=>{
  try{const r=await api('/admin/suspend','POST',{user_id:b.dataset.sus,suspended:b.dataset.s==='1'});flash(r.notice||'Atualizado.');load()}
  catch(e){flash(e.message,true)}
 });
}
(async()=>{
 let me;
 try{me=(await api('/me')).user}catch{location.href='/?next='+encodeURIComponent('/admin.html');return}
 if(!me.is_admin){location.href='/';return}
 $('#avatar').textContent=me.name.slice(0,1).toUpperCase();
 try{await load()}catch(e){flash(e.message,true)}
})();
