const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const suf=b=>b==='mensal'?'/mês':b==='anual'?'/ano':'';
let items=[];const grid=document.querySelector('#grid');
// Preço em evidência é sempre o menor plano real ("a partir de"), nunca um valor solto que não existe nas ofertas.
function precoDe(p){
 const vals=(p.offers||[]).map(o=>Number(o.price_cents)||0).filter(v=>v>0);
 if(!vals.length)return{from:false,cents:Number(p.price_cents)||0};
 return{from:new Set(vals).size>1,cents:Math.min(...vals)};
}
function draw(){const q=document.querySelector('#q').value.toLocaleLowerCase('pt-BR');
 const l=items.filter(p=>(p.title+' '+p.description+' '+p.producer).toLocaleLowerCase('pt-BR').includes(q));
 const count=document.querySelector('#count');
 if(count)count.textContent=l.length?(l.length+(l.length===1?' curso':' cursos')):'';
 grid.innerHTML=l.length?l.map(p=>{
  const pr=precoDe(p);
  return '<a class="vt-row" href="/?checkout='+encodeURIComponent(p.slug)+'">'
  +'<div class="vt-thumb">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="">':'▷')+'</div>'
  +'<div class="vt-info"><small>Por '+esc(p.producer)+'</small><h3>'+esc(p.title)+'</h3><p>'+esc(p.description)+'</p>'
  +((p.offers||[]).length>1?'<ul class="vt-offers">'+p.offers.map(o=>'<li>'+esc(o.name)+' '+cash(o.price_cents)+suf(o.billing)+'</li>').join('')+'</ul>':'')
  +'</div><div class="vt-buy">'+(pr.from?'<span class="vt-from">A PARTIR DE</span>':'')+'<span class="vt-price">'+cash(pr.cents)+'</span><span class="btn">Comprar</span></div></a>';
 }).join(''):'<p class="vt-empty">Nenhum curso encontrado.</p>'}
document.querySelector('#q').oninput=draw;
fetch('/api/catalog').then(r=>r.json()).then(d=>{items=d.products||[];draw()}).catch(()=>{grid.innerHTML='<p class="vt-empty">Não foi possível carregar o catálogo.</p>'});
