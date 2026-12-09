const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const varTag=p=>p===null||p===undefined?'<small>sem base de comparação</small>':'<small class="'+(p>=0?'var-up':'var-down')+'">'+(p>=0?'▲ +':'▼ ')+p+'% vs. 30 dias anteriores</small>';
function card(name,value,varPct){return '<div class="stat"><div class="stat-head">'+esc(name)+'</div><b>'+esc(value)+'</b>'+varTag(varPct)+'</div>'}
function bars(serie,campo,cor,fmt){
 const height=220,left=46,right=16,top=16,bottom=42,width=Math.max(640,serie.length*24+left+right),inner=width-left-right,h=height-top-bottom;
 const max=Math.max(1,...serie.map(r=>Number(r[campo]||0)));
 const bw=Math.max(8,inner/serie.length*.6);
 const out=['<svg viewBox="0 0 '+width+' '+height+'" role="img" xmlns="http://www.w3.org/2000/svg">'];
 const eixo=v=>Number.isInteger(v)?String(v):v.toFixed(1);
 for(let i=0;i<=4;i++){const y=top+h-i*h/4;out.push('<line x1="'+left+'" y1="'+y+'" x2="'+(width-right)+'" y2="'+y+'" stroke="#e6edf1"/>','<text x="'+(left-8)+'" y="'+(y+4)+'" text-anchor="end" fill="#728599" font-size="11">'+eixo(max*i/4)+'</text>')}
 serie.forEach((r,i)=>{
  const v=Number(r[campo]||0),bh=h*v/max,x=left+(i+.5)*inner/serie.length-bw/2;
  if(v>0)out.push('<rect x="'+x+'" y="'+(top+h-bh)+'" width="'+bw+'" height="'+bh+'" rx="2" fill="'+cor+'"><title>'+esc(fmt(v))+' em '+esc(r.date.slice(5).split('-').reverse().join('/'))+'</title></rect>');
  if(i%3===0)out.push('<text x="'+(x+bw/2)+'" y="'+(height-16)+'" text-anchor="middle" fill="#82909d" font-size="10">'+esc(r.date.slice(8))+'</text>')
 });
 out.push('</svg>');return out.join('')
}
async function load(){
 try{
  const r=await fetch('/api/analytics/overview',{credentials:'same-origin'}),j=await r.json();
  if(!r.ok)throw Error(j.error||'Não foi possível obter a visão geral');
  const c=j.cards;
  $('#cards').innerHTML=
   card('Receita registrada (30d)',cash(c.receita_30d_cents),c.receita_var_pct)+
   card('Pedidos (30d)',c.pedidos_30d,c.pedidos_var_pct)+
   card('Novas matrículas (30d)',c.matriculas_30d,c.matriculas_var_pct)+
   card('Alunos ativos (7d)',c.ativos_7d,c.ativos_var_pct);
  $('#chart').innerHTML=j.serie.some(d=>d.pedidos>0)?bars(j.serie,'pedidos','#0b8a5c',v=>v+' pedido(s)'):'<div class="empty"><h3>Nenhum pedido nos últimos 30 dias</h3><p>Os pedidos registrados aparecem aqui por dia.</p></div>';
  $('#chart-mat').innerHTML=j.serie.some(d=>d.matriculas>0)?bars(j.serie,'matriculas','#2f6fdd',v=>v+' matrícula(s)'):'<div class="empty"><h3>Nenhuma matrícula nos últimos 30 dias</h3><p>Novas matrículas dos seus cursos aparecem aqui por dia.</p></div>';
  const b=j.bumps;
  $('#bumps').innerHTML='<div class="stat"><div class="stat-head">Receita com bumps</div><b>'+cash(b.receita_30d_cents)+'</b><small>somada ao valor dos pedidos</small></div><div class="stat"><div class="stat-head">Pedidos com bump</div><b>'+b.pedidos_com_bump_30d+'</b><small>com ao menos um bump marcado</small></div><div class="stat"><div class="stat-head">Taxa de adesão</div><b>'+(b.adesao_pct===null?'—':b.adesao_pct+'%')+'</b><small>pedidos com bump / pedidos no período</small></div>';
  $('#top').innerHTML=j.top_cursos.length&&j.top_cursos.some(t=>t.matriculas>0)?'<table><thead><tr><th>Curso</th><th>Matrículas</th><th>Conclusão</th></tr></thead><tbody>'+j.top_cursos.map(t=>'<tr><td><strong>'+esc(t.title)+'</strong></td><td>'+t.matriculas+'</td><td>'+(t.conclusao_pct===null?'—':t.conclusao_pct+'%')+'</td></tr>').join('')+'</tbody></table>':'<div class="empty"><h3>Sem matrículas ainda</h3><p>Quando alunos se matricularem, seus cursos mais procurados aparecem aqui.</p></div>';
  $('#feedback').className='success';$('#feedback').textContent='Indicadores calculados a partir dos registros atuais.';
 }catch(e){$('#feedback').className='error';$('#feedback').textContent=e.message}
}
load();
