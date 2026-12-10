const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let allCourses=[];
async function get(filter=''){
 const r=await fetch('/api/analytics/education'+(filter?'?course_id='+encodeURIComponent(filter):''),{credentials:'same-origin'}),j=await r.json();
 if(!r.ok)throw Error(j.error||'Não foi possível obter as métricas');
 return j;
}
function pct(n,d){return d?Math.round(n*100/d):0}
function metric(name,value,desc){return '<div class="stat"><div class="stat-head">'+esc(name)+'</div><b>'+esc(value)+'</b><small>'+esc(desc)+'</small></div>'}
function draw(result){
 const cs=result.courses,t=result.totals;
 const eligible=cs.filter(c=>c.lessons>0);
 const eligibleEnrollments=eligible.reduce((n,c)=>n+c.enrolled,0),completed=eligible.reduce((n,c)=>n+c.completed,0);
 $('#totals').innerHTML=
 metric('Matrículas',t.enrolled,'Soma por curso; não conta a sua conta de produtor')+
 metric('Conclusão',eligibleEnrollments?pct(completed,eligibleEnrollments)+'%':'—','Somente cursos com aulas')+
 metric('Atividade em 7 dias',t.active_7d,'Com atualização recente de progresso')+
 metric('Inativos há 7 dias',t.inactive_7d,'Já iniciaram; sem atualização recente');
 $('#per-course').innerHTML=cs.length?'<div class="panel-title"><h2>Resultados por curso</h2></div><div style="overflow:auto"><table><thead><tr><th>Curso</th><th>Matrículas</th><th>Iniciaram</th><th>Concluíram</th><th>Conclusão</th><th>Continuidade</th><th>Inativos 7d</th></tr></thead><tbody>'+cs.map(c=>'<tr><td><strong>'+esc(c.title)+'</strong><div class="tiny">'+c.lessons+' aula(s)</div></td><td>'+c.enrolled+'</td><td>'+c.started+'</td><td>'+c.completed+'</td><td>'+(c.lessons?c.completion_rate+'%':'—')+'</td><td>'+c.continuation_rate+'%</td><td>'+c.inactive_7d+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty"><h3>Nenhum curso cadastrado</h3><p>Crie um curso no estúdio para acompanhar seus indicadores.</p><a href="/courses.html">Abrir estúdio →</a></div>';
 const lessons=cs.flatMap(c=>c.lesson_stats.map(l=>({...l,course_title:c.title})));
 lessons.sort((a,b)=>b.inactive_incomplete_7d-a.inactive_incomplete_7d||b.incomplete-a.incomplete||a.position-b.position);
 $('#lessons').innerHTML=lessons.length?'<table><thead><tr><th>Curso / aula</th><th>Iniciaram</th><th>Concluíram</th><th>Incompletas</th><th>Incompletas sem atualização 7d</th><th>Iniciaram aula seguinte</th></tr></thead><tbody>'+lessons.map(l=>'<tr><td><strong>'+esc(l.title)+'</strong><div class="tiny">'+esc(l.course_title)+' · '+esc(l.module_title)+'</div></td><td>'+l.started+'</td><td>'+l.completed+'</td><td>'+l.incomplete+'</td><td>'+l.inactive_incomplete_7d+'</td><td>'+(l.next_rate===null?'—':l.next_rate+'%')+'</td></tr>').join('')+'</tbody></table>':'<div class="empty"><h3>Sem aulas para analisar</h3><p>Cadastre aulas e acompanhe o progresso dos alunos.</p></div>';
}
async function load(initial=false){
 try{
  const data=await get($('#course').value);
  if(initial){
   allCourses=data.courses;
   $('#course').innerHTML='<option value="">Todos os cursos</option>'+allCourses.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('');
  }
  draw(data);$('#feedback').className='success';$('#feedback').textContent='Indicadores calculados a partir dos registros atuais.';
 }catch(e){$('#feedback').className='error';$('#feedback').textContent=e.message}
}
$('#course').onchange=()=>load(false);
load(true);
