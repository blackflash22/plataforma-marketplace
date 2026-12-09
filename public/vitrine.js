const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cores=['#16865e','#2f6fb0','#a8542f','#7a4fb3','#c0392b','#b88a00'];
let items=[];const grid=document.querySelector('#grid');
function draw(){const q=document.querySelector('#q').value.toLocaleLowerCase('pt-BR');
 const l=items.filter(p=>(p.title+' '+p.description+' '+p.producer).toLocaleLowerCase('pt-BR').includes(q));
 grid.innerHTML=l.length?l.map((p,i)=>'<article class="vt-card"><div class="vt-art"'+(p.image_url?' style="--img:url('+esc(p.image_url)+')"':' style="background:'+cores[i%cores.length]+'"')+'>'+(p.image_url?'<img class="fit" src="'+esc(p.image_url)+'" alt="">':'▷')+'</div><div class="vt-body"><small>Por '+esc(p.producer)+'</small><h3>'+esc(p.title)+'</h3><p>'+esc(p.description)+'</p><div class="vt-price">'+cash(p.price_cents)+'</div>'+((p.offers||[]).length>1?'<ul class="vt-offers">'+p.offers.map(o=>'<li>'+esc(o.name)+': '+cash(o.price_cents)+(o.billing==='mensal'?'/mês':o.billing==='anual'?'/ano':'')+'</li>').join('')+'</ul>':'')+'<a class="btn" href="/?checkout='+encodeURIComponent(p.slug)+'">Comprar</a></div></article>').join(''):'<p>Nenhum curso encontrado.</p>'}
document.querySelector('#q').oninput=draw;
fetch('/api/catalog').then(r=>r.json()).then(d=>{items=d.products||[];draw()}).catch(()=>{grid.innerHTML='<p>Não foi possível carregar o catálogo.</p>'});
