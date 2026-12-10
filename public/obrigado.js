const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const q=new URLSearchParams(location.search),pid=q.get('pedido'),key=q.get('key')||'';
async function api(url,method='GET',data){const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'Erro');return j}
(async()=>{
 let d;
 try{d=await api('/api/obrigado/'+encodeURIComponent(pid)+'?key='+encodeURIComponent(key))}
 catch(e){$('#card').innerHTML='<h2>Pedido não encontrado</h2><p>'+esc(e.message)+'</p>';return}
 const p=d.pedido;
 $('#card').innerHTML='<span class="eyebrow">PEDIDO CONFIRMADO</span><h1 style="margin:8px 0">'+(p.mensagem?esc(p.mensagem):'Obrigado pela sua compra, '+esc(p.comprador)+'!')+'</h1><p>Produto: <b>'+esc(p.produto)+'</b> · Total: <b>'+cash(p.valor_cents)+'</b></p><p>Você receberá o acesso no e-mail informado na compra.</p>'+(p.suporte?'<p>Dúvidas? Fale com o suporte: <b>'+esc(p.suporte)+'</b></p>':'')+(p.produtor?'<p><small>Vendido por '+esc(p.produtor)+'</small></p>':'');
 if(window.Pixels&&(d.pixels||[]).length){d.pixels.forEach(p=>Pixels.init(p));d.pixels.forEach(p=>Pixels.evento(p,'Purchase',{value:(p.valor_cents||d.pedido.valor_cents)/100,currency:'BRL'}))}
 const box=$('#upsell');
 const renderPasso=u=>{
  box.hidden=false;
  box.innerHTML='<span class="eyebrow">'+(u.kind==='downsell'?'ESPREITA! UMA ÚLTIMA OFERTA':'OFERTA ESPECIAL SÓ PARA VOCÊ')+'</span><h2 style="margin:8px 0">'+esc(u.title)+(u.offer_name?' <small>· '+esc(u.offer_name)+'</small>':'')+'</h2>'+(u.image_url?'<img src="'+esc(u.image_url)+'" alt="" style="width:100%;max-width:320px;border-radius:12px;margin-bottom:10px">':'')+'<p>'+(u.discount_pct?'<s>'+cash(u.price_cents)+'</s> ':'')+'<b style="font-size:1.3em">'+cash(u.final_cents)+'</b>'+(u.discount_pct?' <small>(-'+u.discount_pct+'%)</small>':'')+'</p><button class="btn wide" id="aceitar">'+esc(u.accept_text)+'</button><p style="text-align:center"><a href="#" id="recusar">'+esc(u.decline_text)+'</a></p><div id="up-msg"></div>';
  $('#aceitar').onclick=async()=>{$('#aceitar').disabled=true;try{const r=await api('/api/obrigado/'+encodeURIComponent(pid)+'/funil','POST',{key,step_id:u.step_id,action:'accept'});if(r.next){$('#up-msg').textContent='Pedido adicional registrado!';renderPasso(r.next)}else box.innerHTML='<h2>Pedido adicional registrado!</h2><p>'+esc(u.title)+' · '+cash(r.child?r.child.amount_cents:u.final_cents)+'</p><p class="tiny">'+esc(r.notice||'')+'</p>'}catch(e){$('#up-msg').textContent=e.message;$('#aceitar').disabled=false}};
  $('#recusar').onclick=async e=>{e.preventDefault();try{const r=await api('/api/obrigado/'+encodeURIComponent(pid)+'/funil','POST',{key,step_id:u.step_id,action:'decline'});if(r.next)renderPasso(r.next);else box.innerHTML='<p>Tudo certo! Aproveite sua compra.</p>'}catch(x){box.innerHTML='<p>Tudo certo! Aproveite sua compra.</p>'}};
 };
 if(d.funil){renderPasso(d.funil);return}
 if(!d.upsell)return;
 const u=d.upsell;box.hidden=false;
 box.innerHTML='<span class="eyebrow">OFERTA ESPECIAL SÓ PARA VOCÊ</span><h2 style="margin:8px 0">'+esc(u.title)+'</h2>'+(u.image_url?'<img src="'+esc(u.image_url)+'" alt="" style="width:100%;max-width:320px;border-radius:12px;margin-bottom:10px">':'')+'<p>'+(u.discount_pct?'<s>'+cash(u.price_cents)+'</s> ':'')+'<b style="font-size:1.3em">'+cash(u.final_cents)+'</b>'+(u.discount_pct?' <small>(-'+u.discount_pct+'%)</small>':'')+'</p><button class="btn wide" id="aceitar">'+esc(u.accept_text)+'</button><p style="text-align:center"><a href="#" id="recusar">'+esc(u.decline_text)+'</a></p><div id="up-msg"></div>';
 $('#aceitar').onclick=async()=>{$('#aceitar').disabled=true;try{const r=await api('/api/obrigado/'+encodeURIComponent(pid)+'/upsell','POST',{key});box.innerHTML='<h2>Pedido adicional registrado!</h2><p>'+esc(u.title)+' · '+cash(r.amount_cents)+'</p><p class="tiny">'+esc(r.notice)+'</p>'}catch(e){$('#up-msg').textContent=e.message;$('#aceitar').disabled=false}};
 $('#recusar').onclick=e=>{e.preventDefault();box.innerHTML='<p>Tudo certo! Aproveite sua compra.</p>'};
})();
