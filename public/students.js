const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let all=[];
async function api(path,method='GET',payload){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined});const j=await r.json();if(!r.ok)throw Error(j.error||'Falha');return j}
const notify=(s,bad=false)=>{$('#feedback').className=bad?'error':'success';$('#feedback').textContent=s};
async function load(){
 try{
  const {students,courses}=await api('/learning/students');all=students;
  $('#course').innerHTML='<option value="">Todos os meus cursos</option>'+courses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('');
  render();
 }catch(e){notify(e.message,true)}
}
function render(){
 const c=$('#course').value,q=$('#search').value.trim().toLocaleLowerCase('pt-BR');
 const rows=all.filter(s=>(!c||s.course_id===c)&&(s.name+' '+s.email+' '+s.course_title).toLocaleLowerCase('pt-BR').includes(q));
 $('#stats').innerHTML='<div class="cards three"><div class="stat"><small>Matrículas nesta seleção</small><b>'+rows.length+'</b></div><div class="stat"><small>Alunos com aulas concluídas</small><b>'+rows.filter(s=>s.completed>0).length+'</b></div><div class="stat"><small>Progresso médio</small><b>'+(rows.length?Math.round(rows.reduce((a,s)=>a+s.percentage,0)/rows.length):0)+'%</b></div></div>';
 $('#rows').innerHTML=rows.length?'<div style="overflow:auto"><table><thead><tr><th>Aluno</th><th>Curso</th><th>Aulas concluídas</th><th>Progresso</th><th>Gestão</th></tr></thead><tbody>'+rows.map(s=>'<tr><td><strong>'+esc(s.name)+'</strong><div class="tiny">'+esc(s.email)+'</div></td><td>'+esc(s.course_title)+'</td><td>'+s.completed+' / '+s.lessons+'</td><td>'+s.percentage+'%</td><td><button class="alt" data-remove="'+esc(s.course_id)+'" data-user="'+esc(s.user_id)+'">Revogar teste</button></td></tr>').join('')+'</tbody></table></div>':'<div class="empty"><h3>Sem matrículas nesta seleção</h3><p>Cadastre alunos pelo estúdio e acompanhe a evolução das aulas.</p></div>';
 document.querySelectorAll('[data-remove]').forEach(b=>b.onclick=async()=>{if(!b.dataset.arm){b.dataset.arm='1';b.textContent='Confirmar revogação (acesso pago não é afetado)';b.style.color='#b00020';return}try{await api('/learning/students','DELETE',{course_id:b.dataset.remove,user_id:b.dataset.user});notify('Solicitação processada.');const chosen=$('#course').value,query=$('#search').value;await load();$('#course').value=chosen;$('#search').value=query;render()}catch(e){notify(e.message,true)}});
}
$('#course').onchange=render;$('#search').oninput=render;load();
