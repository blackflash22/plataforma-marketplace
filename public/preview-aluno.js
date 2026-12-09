
const q=new URLSearchParams(location.search).get('tela')||'biblioteca';
const COVER='/kiwify-secando-anual.jpg',COVER2='/kiwify-secando-capa.jpg';
const MODS=[
 ['COMECE AQUI',[['QUEM É ANDRÉIA MACENA?','4:12',1],['EXPLICANDO O MÉTODO','7:48',1]]],
 ['GRUPO MOTIVACIONAL',[['PORQUE ENTRAR NO GRUPO MOTIVACIONAL?','3:05',1]]],
 ['ADAPTADOS',[['ANTILESAO','9:31',0]]],
 ['SUPLEMENTAÇÃO',[['PRA QUE SERVE A SUPLEMENTAÇÃO?','6:20',0]]],
 ['ABDOMINAIS',[['AULA 1','12:44',0],['AULA 2','11:02',0],['AULA 3','10:37',0]]],
 ['PERNAS',[['AULA 1','13:15',0],['AULA 2','12:26',0]]]
];
if(q==='biblioteca'){
document.querySelector('#app').innerHTML=`
<section class="hero"><div class="hero-in"><img src="${COVER}" alt=""><div><span class="eyebrow">CONTINUE DE ONDE PAROU</span><h1>SECANDO E DEFININDO EM CASA — ANUAL</h1><p>Módulo ABDOMINAIS · Aula 1 · você parou em 4:32</p><button class="btn-play">▶ Continuar assistindo</button></div></div></section>
<h2 class="row-t">Meus cursos <small>2 cursos</small></h2>
<div class="rail">
 <div class="card"><div class="thumb" style="--img:url('${COVER}')"><img class="fit" src="${COVER}" alt=""><span class="resume">18% concluído</span><div class="meta"><h3>SECANDO E DEFININDO EM CASA — ANUAL</h3><div class="sub">33 módulos · 54 aulas</div><div class="pbar"><i style="width:18%"></i></div></div></div></div>
 <div class="card"><div class="thumb" style="--img:url('${COVER2}')"><img class="fit" src="${COVER2}" alt=""><span class="resume">não iniciado</span><div class="meta"><h3>SECANDO E DEFININDO EM CASA — MENSAL</h3><div class="sub">33 módulos · 54 aulas</div><div class="pbar"><i style="width:0%"></i></div></div></div></div>
</div>`;
}else{
let n=0;
const mods=MODS.map(([t,eps],i)=>{const rows=eps.map(([ttl,dur,w])=>{n++;const playing=(i===4&&ttl==='AULA 1');return `<li class="ep ${w?'watched':''} ${playing?'playing':''}"><span class="num">${w?'✓':n}</span><span class="t">${ttl}</span><span class="dur">${dur}</span></li>`}).join('');return `<div class="mod"><div class="mod-h"><h4>${t}</h4><span>${eps.length} aula${eps.length>1?'s':''}</span></div><ul class="eps">${rows}</ul></div>`}).join('');
document.querySelector('#app').innerHTML=`
<div class="course-head"><img src="${COVER}" alt=""><div><span class="eyebrow">CURSO</span><h1 style="font-size:26px;margin:6px 0 8px">SECANDO E DEFININDO EM CASA — ANUAL</h1><div class="prog-big"><div class="pbar"><i style="width:18%"></i></div><b>18%</b></div></div></div>
<div class="stage"><span class="lesson-tag">ABDOMINAIS · AULA 1</span><span class="play">▶</span><span class="lesson-name">AULA 1</span></div>
<div class="layout"><div class="panel"><h3 style="font-size:15px;margin-bottom:6px">Conteúdo do curso</h3>${mods}</div>
<div><div class="panel"><h3 style="font-size:15px">Material da aula</h3><p style="font-size:13px;color:#AEB6C6;margin:8px 0 12px">Cardápio completo do método (PDF)</p><button class="btn-play" style="margin:0;font-size:13px;padding:10px 18px">⬇ Baixar material</button></div>
<div class="panel" style="margin-top:18px"><h3 style="font-size:15px">Comentários</h3><p style="font-size:13px;color:#AEB6C6;margin-top:8px">Tire dúvidas com a produtora nesta aula.</p></div></div></div>`;
}
