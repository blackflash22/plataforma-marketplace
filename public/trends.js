const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let current=null;
const svgBars=(series,{labels,keys,colors,maxValue})=>{
 const height=245,left=45,right=20,top=20,bottom=48,width=Math.max(650,series.length*28+left+right),inner=width-left-right,h=height-top-bottom;
 const max=Math.max(1,maxValue||Math.max(0,...series.map(row=>keys.reduce((n,k)=>n+Number(row[k]||0),0))));
 const barW=Math.max(9,inner/Math.max(series.length,1)*.64);
 const chunks=['<svg viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Gráfico de eventos por dia" xmlns="http://www.w3.org/2000/svg">'];
 for(let i=0;i<=4;i++){const y=top+h-i*h/4;chunks.push('<line x1="'+left+'" y1="'+y+'" x2="'+(width-right)+'" y2="'+y+'" stroke="#e6edf1"/>','<text x="'+(left-8)+'" y="'+(y+4)+'" text-anchor="end" fill="#728599" font-size="11">'+Math.round(max*i/4)+'</text>')}
 series.forEach((row,i)=>{
  const x=left+(i+.5)*inner/series.length-barW/2;
  let cursor=top+h;
  keys.forEach((k,j)=>{const val=Number(row[k]||0),bh=h*val/max;if(!val)return;cursor-=bh;chunks.push('<rect x="'+x+'" y="'+cursor+'" width="'+barW+'" height="'+bh+'" rx="2" fill="'+colors[j]+'"><title>'+esc(labels[j])+': '+val+' em '+esc(row.date)+'</title></rect>')});
  if(series.length<=14||i%3===0)chunks.push('<text x="'+(x+barW/2)+'" y="'+(height-19)+'" text-anchor="middle" fill="#82909d" font-size="10">'+esc(row.date.slice(5).replace('-','/'))+'</text>')
 });
 chunks.push('</svg>');return chunks.join('')
};
const timeLabel=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function drawTrend(data){
 const box=$('#trend-chart');
 if(data.timeline_suppressed){box.innerHTML='<div class="empty"><h3>Dados insuficientes para exibir o gráfico</h3><p>São necessários eventos de pelo menos três alunos distintos no período para preservar a privacidade.</p></div>';$('#trend-notice').textContent='Resultados ocultados por privacidade.';return}
 const series=data.series;
 if(!series.some(row=>row.play||row.pause||row.leave||row.ended)){box.innerHTML='<div class="empty"><h3>Sem eventos de reprodução</h3><p>Os gráficos começarão a aparecer depois que os alunos utilizarem o player atualizado.</p></div>';$('#trend-notice').textContent='';return}
 box.innerHTML=svgBars(series,{labels:['Início','Pausa','Saída','Término'],keys:['play','pause','leave','ended'],colors:['#16865e','#eab761','#f28f88','#507bd1']})+
 '<div class="chart-legend"><span><i style="background:#16865e"></i> Início</span><span><i style="background:#eab761"></i> Pausa</span><span><i style="background:#f28f88"></i> Saída</span><span><i style="background:#507bd1"></i> Término</span></div>';
 $('#trend-notice').textContent='Interações de reprodução por dia, não uma taxa de retenção.';
}
function drawStops(){
 const item=current?.lessons.find(l=>l.id===$('#trend-lesson').value);
 if(!item){$('#stop-chart').innerHTML='<div class="empty"><h3>Selecione uma aula</h3><p>Escolha uma aula para ver em quais trechos houve mais pausas e saídas.</p></div>';$('#stop-notice').textContent='';return}
 if(item.privacy_suppressed){$('#stop-chart').innerHTML='<div class="empty"><h3>Amostra insuficiente</h3><p>Este gráfico exige eventos de pelo menos três alunos distintos. Nenhum dado individual é exibido.</p></div>';$('#stop-notice').textContent='Gráfico suprimido por privacidade.';return}
 if(!item.buckets.length){$('#stop-chart').innerHTML='<div class="empty"><h3>Sem interrupções registradas</h3><p>Não há eventos de pausa ou saída no período.</p></div>';$('#stop-notice').textContent='';return}
 // Agrupamento em minutos inteiros para facilitar comparação visual.
 const groups=new Map();
 item.buckets.forEach(b=>{const minute=Math.floor(b.second/60)*60,cur=groups.get(minute)||{second:minute,pause:0,leave:0};cur.pause+=b.pause;cur.leave+=b.leave;groups.set(minute,cur)});
 const rows=[...groups.values()].sort((a,b)=>a.second-b.second);
 const max=Math.max(1,...rows.map(x=>x.pause+x.leave));
 $('#stop-chart').innerHTML='<div class="stop-bars">'+rows.map(r=>{
  const p=r.pause/max*100,l=r.leave/max*100;
  return '<div class="stop-row"><span class="stop-time">'+timeLabel(r.second)+'</span><div class="stop-track"><div class="stop-pause" style="width:'+p+'%" title="Pausas: '+r.pause+'"></div><div class="stop-leave" style="width:'+l+'%" title="Saídas: '+r.leave+'"></div></div><strong>'+(r.pause+r.leave)+'</strong></div>'
 }).join('')+'</div><div class="chart-legend"><span><i style="background:#eab761"></i> Pausa</span><span><i style="background:#f28f88"></i> Saída</span></div>';
 $('#stop-notice').textContent='Agrupado por minuto, a partir de posições arredondadas em faixas de 30 segundos. Repetições representam eventos, não usuários únicos.';
}
async function refresh(){
 const params=new URLSearchParams({days:$('#trend-days').value});
 if($('#course').value)params.set('course_id',$('#course').value);
 try{
  const res=await fetch('/api/analytics/trends?'+params.toString(),{credentials:'same-origin'}),data=await res.json();
  if(!res.ok)throw Error(data.error||'Falha ao carregar tendências');
  current=data;
  const selected=$('#trend-lesson').value;
  $('#trend-lesson').innerHTML='<option value="">Selecione uma aula</option>'+data.lessons.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.course_title)+' · '+esc(l.title)+'</option>').join('');
  if(data.lessons.some(l=>l.id===selected))$('#trend-lesson').value=selected;
  drawTrend(data);drawStops()
 }catch(e){$('#trend-chart').textContent='Não foi possível carregar os gráficos: '+e.message;$('#stop-chart').textContent=''}
}
$('#trend-days').onchange=refresh;
$('#trend-lesson').onchange=drawStops;
$('#course').addEventListener('change',refresh);
refresh();
