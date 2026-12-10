const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let all=[];
async function api(path,method='GET',payload){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined});const j=await r.json();if(!r.ok)throw Error(j.error||'Falha');return j}
const notify=(s,bad=false)=>{$('#feedback').className=bad?'error':'success';$('#feedback').textContent=s};
const fmtDT=s=>{if(!s)return '—';const d=new Date(String(s).replace(' ','T')+(String(s).includes('T')||String(s).includes('Z')?'':'Z'));return Number.isNaN(d)?esc(s):d.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})};
const money=c=>'R$ '+(c/100).toLocaleString('pt-BR',{minimumFractionDigits:2});
const statusLabel={paid:'Pago',demo_approved:'Demo aprovado',pending_provider:'Aguardando provedor',refunded:'Reembolsado'};
async function load(){
 try{
  const {students,courses}=await api('/learning/students');all=students;
  $('#course').innerHTML='<option value="">Todos os meus cursos</option>'+courses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('');
  render();
 }catch(e){notify(e.message,true)}
}
function fichaHTML(d){
 const h=[];
 h.push('<h3>Ficha de '+esc(d.student.name)+' · '+esc(d.course_title)+'</h3>');
 h.push('<div class="tiny">'+esc(d.student.email)+'</div>');
 h.push('<div class="cards three" style="margin:12px 0">'
  +'<div class="stat"><small>Situação do acesso</small><b>'+(d.enrollment.situation==='ativa'?'Ativo':'Vencido')+'</b><div class="tiny">'+(d.enrollment.expires_at?'Vence em '+fmtDT(d.enrollment.expires_at):'Sem data de vencimento')+'</div></div>'
  +'<div class="stat"><small>Aulas iniciadas</small><b>'+d.activity.started+'</b></div>'
  +'<div class="stat"><small>Aulas concluídas</small><b>'+d.activity.completed+'</b></div></div>');
 if(d.enrollment.blocked)h.push('<p class="error" style="margin:8px 0">'+esc(d.enrollment.blocked)+'</p>');
 h.push('<p><strong>Última atividade:</strong> '+fmtDT(d.activity.last_seen)+(d.activity.last_lesson?' · última aula: '+esc(d.activity.last_lesson):'')+'</p>');
 h.push('<h4 style="margin:14px 0 6px">Origem do acesso (concessões)</h4>');
 h.push(d.grants.length?'<ul>'+d.grants.map(g=>'<li>'+esc(g.label)+' · '+fmtDT(g.created_at)+(g.state&&g.state!=='active'?' · <strong>'+esc(g.state_label||g.state)+'</strong>'+(g.valid_until?' até '+esc(String(g.valid_until).slice(0,10)):'')+(g.state_reason?' ('+esc(g.state_reason)+')':''):'')+'</li>').join('')+'</ul>':'<p class="tiny">Nenhuma concessão registrada.</p>');
 h.push('<h4 style="margin:14px 0 6px">Pedidos deste aluno neste curso</h4>');
 h.push(d.orders.length?'<ul>'+d.orders.map(o=>'<li>'+esc(o.title)+' · '+money(o.amount_cents)+' · '+esc(statusLabel[o.status]||o.status)+' · '+fmtDT(o.created_at)+'</li>').join('')+'</ul>':'<p class="tiny">Nenhum pedido vinculado a este curso.</p>');
 h.push('<h4 style="margin:14px 0 6px">Atendimento (solicitações do aluno)</h4>');
 h.push(d.support.length?'<ul>'+d.support.map(s=>'<li>'+esc(s.category)+' · '+esc(s.status)+' · '+fmtDT(s.created_at)+'<div class="tiny">'+esc(s.message.slice(0,120))+(s.message.length>120?'…':'')+'</div></li>').join('')+'</ul>':'<p class="tiny">Nenhuma solicitação de suporte registrada.</p>');
 return h.join('');
}
function render(){
 const c=$('#course').value,q=$('#search').value.trim().toLocaleLowerCase('pt-BR');
 const rows=all.filter(s=>(!c||s.course_id===c)&&(s.name+' '+s.email+' '+s.course_title).toLocaleLowerCase('pt-BR').includes(q));
 $('#stats').innerHTML='<div class="cards three"><div class="stat"><small>Matrículas nesta seleção</small><b>'+rows.length+'</b></div><div class="stat"><small>Alunos com aulas concluídas</small><b>'+rows.filter(s=>s.completed>0).length+'</b></div><div class="stat"><small>Progresso médio</small><b>'+(rows.length?Math.round(rows.reduce((a,s)=>a+s.percentage,0)/rows.length):0)+'%</b></div></div>';
 $('#rows').innerHTML=rows.length?'<div style="overflow:auto"><table><thead><tr><th>Aluno</th><th>Curso</th><th>Aulas concluídas</th><th>Progresso</th><th>Gestão</th></tr></thead><tbody>'+rows.map(s=>'<tr><td><strong>'+esc(s.name)+'</strong><div class="tiny">'+esc(s.email)+'</div></td><td>'+esc(s.course_title)+'</td><td>'+s.completed+' / '+s.lessons+'</td><td>'+s.percentage+'%</td><td><button class="alt" data-view="'+esc(s.course_id)+'" data-user="'+esc(s.user_id)+'">Ver aluno</button> <button class="alt" data-remove="'+esc(s.course_id)+'" data-user="'+esc(s.user_id)+'">Revogar</button></td></tr><tr data-detail="'+esc(s.course_id)+'|'+esc(s.user_id)+'" hidden><td colspan="5" class="ficha">Carregando…</td></tr>').join('')+'</tbody></table></div>':'<div class="empty"><h3>'+((q||c)?'Nenhum aluno corresponde aos filtros':'Sem matrículas nesta seleção')+'</h3><p>'+((q||c)?'Ajuste a busca ou limpe os filtros.':'Cadastre alunos pelo estúdio e acompanhe a evolução das aulas.')+'</p>'+((q||c)?'<button class="subtle" id="limpar-filtros">Limpar filtros</button>':'')+'</div>';
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=async()=>{
  const row=document.querySelector('[data-detail="'+CSS.escape(b.dataset.view+'|'+b.dataset.user)+'"]');
  if(!row.hidden){row.hidden=true;return}
  row.hidden=false;
  try{const d=await api('/learning/students/detail?course_id='+encodeURIComponent(b.dataset.view)+'&user_id='+encodeURIComponent(b.dataset.user));row.querySelector('.ficha').innerHTML=fichaHTML(d)}
  catch(e){row.querySelector('.ficha').innerHTML='<p class="error">'+esc(e.message)+'</p>'}
 });
 document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=async()=>{if(!b.dataset.arm){b.dataset.arm='1';b.textContent='Confirmar revogação (acesso pago não é afetado)';b.style.color='#b00020';return}try{await api('/learning/students','DELETE',{course_id:b.dataset.remove,user_id:b.dataset.user});notify('Solicitação processada.');const chosen=$('#course').value,query=$('#search').value;await load();$('#course').value=chosen;$('#search').value=query;render()}catch(e){notify(e.message,true)}});
}
$('#course').onchange=render;$('#search').oninput=render;
document.querySelector('#rows').addEventListener('click',e=>{if(e.target.id==='limpar-filtros'){$('#course').value='';$('#search').value='';render()}});
load();
