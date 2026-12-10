const el=document.querySelector('#app');
const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const link=(slug,ref)=>location.origin+'/?checkout='+encodeURIComponent(slug)+(ref?'&ref='+encodeURIComponent(ref):'');
let me=null,tab='dashboard',catalog=[],products=[],links=[],orders=[],dashboard=null,courses=[],enrolled=[],checkout=null,search='',salesFilter='all';
const nav=[
 ['dashboard','◫','Visão geral'],
 ['products','▣','Produtos'],
 ['courses','▷','Cursos que produzo'],
 ['students','♧','Gestão de alunos'],
 ['analytics','◴','Desempenho educacional'],
 ['metricas','↗','Métricas'],
 ['student','◉','Cursos que estudo'],
 ['catalog','◈','Marketplace'],
 ['affiliates','◇','Afiliações'],
 ['orders','▤','Vendas e financeiro'],
 ['reports','▥','Relatórios detalhados'],
 ['payments','▥','Pagamentos'],
 ['security','♙','Segurança da conta'],['brand','✦','Minha marca']
];
async function api(path,method='GET',payload){
 const res=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined});
 const data=await res.json();if(!res.ok)throw Error(data.error||'Falha na operação');return data
}
const flash=(message,error=false)=>{const f=document.querySelector('#flash');if(f){f.className=error?'flash bad':'flash good';f.textContent=message}else alert(message)};
const nextDest=(()=>{const n=new URLSearchParams(location.search).get('next');return n&&n.startsWith('/')&&!n.startsWith('//')?n:null})();
async function refresh(){
 const r=await Promise.all([api('/catalog'),api('/products'),api('/affiliate-links'),api('/orders'),api('/dashboard'),api('/courses')]);
 [catalog,products,links,orders,dashboard]=[r[0].products,r[1].products,r[2].links,r[3].orders,r[4]];
 courses=r[5].courses;enrolled=r[5].enrolled;
}
function auth(){
 el.innerHTML='<div class="login-page"><div class="login-intro"><div class="brand">◉ <span>Plataforma</span></div><span class="eyebrow">SEU NEGÓCIO DIGITAL EM UM SÓ LUGAR</span><h1>Venda conhecimento.<br>Cuide dos seus alunos.</h1><p>Produtos, afiliados, cursos e vendas organizados em um só painel.</p><div class="login-feature">✓ Criação de produtos e cursos</div><div class="login-feature">✓ Área exclusiva para alunos</div><div class="login-feature">✓ Acompanhamento transparente dos pedidos</div><p style="margin-top:18px"><a href="/vitrine.html" style="color:#5bd5a3;font-weight:700">Ver a vitrine de cursos →</a></p></div><div class="login-side"><div class="panel login-card"><span class="eyebrow">BOAS-VINDAS</span><h2>Entrar na plataforma</h2><p>Utilize sua conta para gerenciar produtos ou acessar seus cursos.</p><form id="auth"><label>Nome (apenas para nova conta)</label><input name="name" autocomplete="name" placeholder="Nome completo"><label>E-mail</label><input name="email" type="email" autocomplete="email" placeholder="voce@exemplo.com" required><label>Senha</label><input name="password" type="password" autocomplete="current-password" minlength="10" placeholder="Sua senha" required><button class="wide">Entrar ou criar conta</button><p class="tiny">Já tem conta? Deixe o nome em branco. Para se cadastrar, preencha seu nome.</p><p><a href="/reset.html">Esqueci minha senha</a></p></form><p id="flash"></p></div></div></div>';
 if(nextDest&&nextDest.startsWith('/student')){const h=el.querySelector('.login-intro h1'),p=el.querySelector('.login-intro p'),eye=el.querySelector('.login-intro .eyebrow');if(eye)eye.textContent='ÁREA DO ALUNO';if(h)h.innerHTML='Seus cursos<br>te esperam.';if(p)p.textContent='Entre com a conta que recebeu o convite para assistir às suas aulas.'}
 document.querySelector('#auth').onsubmit=async e=>{
  e.preventDefault();const b=Object.fromEntries(new FormData(e.target));
  try{if(b.name.trim())me=(await api('/register','POST',b)).user;else me=(await api('/login','POST',b)).user;if(me.must_change_password){forceChange();return}if(nextDest){location.href=nextDest;return}await refresh();render()}
  catch(err){flash(err.message,true)}
 };
}
function forceChange(){
 el.innerHTML='<div class="login-page"><div class="login-intro"><div class="brand">◉ <span>Plataforma</span></div><span class="eyebrow">PRIMEIRO ACESSO</span><h1>Crie sua senha definitiva.</h1><p>Por segurança, troque a senha temporária recebida por e-mail antes de continuar.</p></div><div class="login-side"><div class="panel login-card"><span class="eyebrow">NOVA SENHA</span><h2>Defina sua nova senha</h2><form id="force-change"><label>Senha atual (temporária)</label><input name="current" type="password" autocomplete="current-password" placeholder="Sua senha atual" required><label>Nova senha (12 caracteres ou mais)</label><input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" placeholder="Sua nova senha" required><button class="wide">Salvar e entrar</button></form><p id="flash"></p><p class="tiny"><a href="#" id="force-logout">Sair e entrar depois</a></p></div></div></div>';
 document.querySelector('#force-change').onsubmit=async e=>{
  e.preventDefault();
  try{const fd=new FormData(e.target);await api('/auth/change-password','POST',{current:fd.get('current'),password:fd.get('password')});me.must_change_password=0;if(nextDest){location.href=nextDest;return}await refresh();render()}
  catch(err){flash(err.message,true)}
 };
 document.querySelector('#force-logout').onclick=async e=>{e.preventDefault();await api('/logout','POST');me=null;auth()};
}
function empty(icon,title,desc,action=''){return '<div class="empty"><div class="empty-icon">'+icon+'</div><h3>'+title+'</h3><p>'+desc+'</p>'+action+'</div>'}
function render(){
 const curr=nav.find(n=>n[0]===tab)||nav[0];
 const today=new Date().toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'});
 el.innerHTML='<div class="layout"><aside class="side"><div class="brand">◉ <span>Plataforma</span></div><button class="menu-btn" id="menu-btn" aria-expanded="false">☰ Menu · '+curr[2]+'</button><div class="side-group">GERENCIAMENTO</div><nav>'+
 nav.map((n,i)=>(i===5||i===10?'<div class="side-group">'+(i===5?'EXPLORAR':'CONFIGURAÇÕES')+'</div>':'')+'<button class="nav '+(tab===n[0]?'active':'')+'" data-tab="'+n[0]+'"><span class="nav-ico">'+n[1]+'</span>'+n[2]+'</button>').join('')+
 (me.is_admin?'<div class="side-group">ADMIN</div><a class="nav" href="/admin.html" style="text-decoration:none;display:flex"><span class="nav-ico">★</span>Administração</a>':'')+
 '</nav><div class="side-foot"><span class="user-avatar">'+esc(me.name.slice(0,1).toUpperCase())+'</span><div><strong>'+esc(me.name)+'</strong><small>'+esc(me.email)+'</small></div></div></aside><main class="main"><header class="top"><div><div class="breadcrumb">Painel / '+curr[2]+'</div><h1>'+curr[2]+'</h1><p class="top-sub">'+today+'</p></div><div class="top-actions"><span id="tema-slot"></span><button class="alt" id="logout">Sair</button></div></header><section id="content">'+views[tab]()+'</section><p id="flash"></p></main></div>';
 document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;search='';salesFilter='all';render()});
 const mb=document.querySelector('#menu-btn');if(mb)mb.onclick=()=>{const s=document.querySelector('.side');s.classList.toggle('aberto');mb.setAttribute('aria-expanded',s.classList.contains('aberto'))};
 document.querySelector('#logout').onclick=async()=>{await api('/logout','POST');me=null;auth()};
 if(window.temaBotao)window.temaBotao();
 bind();
}
function stat(icon,label,value,helper){return '<div class="stat"><div class="stat-head"><span>'+label+'</span><span class="stat-icon">'+icon+'</span></div><b>'+value+'</b><small>'+helper+'</small></div>'}
const views={
 dashboard:()=>{
  const ownSales=orders.filter(o=>o.owner_id===me.id);
  const total=dashboard.stats.gross,avg=dashboard.stats.qty?Math.round(total/dashboard.stats.qty):0;
  return '<div class="section-title"><div><h2>Resumo do negócio</h2><p>Acompanhe os indicadores das suas vendas.</p></div><button data-go="products">+ Criar produto</button></div><div class="cards">'+
   stat('▤','Vendas',dashboard.stats.qty,'Pedidos registrados na plataforma')+
   stat('↗','Faturamento registrado',cash(total),'Não representa receita liquidada')+
   stat('◎','Líquido estimado',cash(dashboard.stats.net),'Antes de custos reais do gateway')+
   stat('▣','Ticket médio',cash(avg),'Média dos pedidos registrados')+
   '</div><div class="grid"><div class="panel"><div class="panel-title"><h2>Últimas movimentações</h2><button class="subtle" data-go="orders">Ver todas →</button></div>'+
   (ownSales.length?ownSales.slice(0,5).map(o=>'<div class="movement"><span class="movement-dot">↗</span><div class="movement-name"><strong>'+esc(o.title)+'</strong><small>'+esc(o.buyer_name)+' · '+esc(o.created_at||'')+'</small></div><strong>'+cash(o.amount_cents)+'</strong></div>').join(''):empty('▤','Nenhuma venda registrada','As movimentações aparecerão aqui quando houver pedidos.'))+
   '</div><div class="panel"><h2>Comece por aqui</h2><div class="step"><span>01</span><div><strong>Crie seu produto</strong><p>Cadastre preço, descrição e comissão.</p></div><button class="subtle" data-go="products">Abrir →</button></div><div class="step"><span>02</span><div><strong>Monte seu curso</strong><p>Adicione módulos, aulas e vídeos.</p></div><a href="/courses.html">Abrir →</a></div><div class="step"><span>03</span><div><strong>Explore o marketplace</strong><p>Veja outros produtos e divulgue com link.</p></div><button class="subtle" data-go="catalog">Abrir →</button></div><div class="support-card"><strong>Precisa de ajuda?</strong><p>Consulte o guia de recursos e limitações antes de publicar.</p><a href="/help.html?area=produtor">Abrir central de ajuda →</a></div></div></div>'+
   '<div class="panel" style="margin-top:22px"><div class="panel-title"><h2>Seus produtos</h2><button class="subtle" data-go="products">Gerenciar produtos →</button></div>'+
   (products.length?products.slice(0,4).map(p=>'<div class="movement"><span class="product-avatar">▣</span><div class="movement-name"><strong>'+esc(p.title)+'</strong><small>Comissão de afiliado: '+p.affiliate_pct+'%</small></div><strong>'+cash(p.price_cents)+'</strong></div>').join(''):empty('▣','Nenhum produto ainda','Cadastre seu primeiro produto digital.','<a class="btn" href="/publicar.html">Criar meu primeiro produto →</a>'))+'</div>';
 },
 products:()=>'<div class="section-title"><div><h2>Seus produtos digitais</h2><p>Gerencie o catálogo e os links de checkout.</p></div><div class="flex"><a class="btn" href="/publicar.html">✦ Assistente: publicar produto</a><span class="count-tag">'+products.length+' produto(s)</span></div></div><details class="fold" id="fold-cadastro"><summary>Cadastrar produto</summary><div class="fold-in"><form id="productForm"><label>Nome do produto</label><input name="title" required minlength="3" placeholder="Ex.: Curso completo de Python"><label>Descrição</label><textarea name="description" rows="3" placeholder="O que o comprador vai receber?"></textarea><div class="grid"><div><label>Preço (R$)</label><input type="number" name="price" min="1" step=".01" required placeholder="197.00"></div><div><label>Comissão afiliado (%) — opcional</label><input type="number" name="affiliate_pct" min="0" max="80" placeholder="0 = sem programa de afiliados"></div></div><label>Duração do acesso</label><select name="duration_days"><option value="">Vitalício (sem validade)</option><option value="30">Mensal — 30 dias</option><option value="60">Bimestral — 60 dias</option><option value="90">Trimestral — 90 dias</option><option value="180">Semestral — 180 dias</option><option value="365">Anual — 365 dias</option></select><button class="wide">+ Cadastrar produto</button><p class="tiny">Taxa da plataforma: 8% por venda.</p></form></div></details><div class="panel"><div class="panel-title"><h2>Produtos publicados</h2></div><input id="search" placeholder="⌕ Buscar produto por nome..." value="'+esc(search)+'"><div id="product-results"></div></div>',
 metricas:()=>'<div class="panel"><h2>Métricas do produtor</h2><p>Vendas, matrículas e alunos ativos dos últimos 30 dias, com gráficos diários e comparação ao período anterior.</p><a class="btn" href="/metricas.html">Abrir visão geral →</a></div>',
 analytics:()=>'<div class="panel"><h2>Desempenho educacional</h2><p>Consulte conclusão dos cursos, continuidade de estudos, atividade recente e aulas incompletas.</p><a class="btn" href="/analytics.html">Abrir indicadores educacionais →</a></div>',
 students:()=>'<div class="panel"><h2>Gestão de alunos</h2><p>Consulte matrículas, progresso por curso e revogue acessos.</p><a class="btn" href="/students.html">Abrir gestão de alunos →</a></div>',
 reports:()=>'<div class="panel"><h2>Relatórios de vendas</h2><p>Filtre por período e status, veja os totais e exporte CSV.</p><a class="btn" href="/reports.html">Abrir relatórios →</a></div>',
 courses:()=>'<div class="section-title"><div><h2>Área de membros</h2><p>Organize conteúdos e vincule cursos às suas ofertas.</p></div><a class="btn" href="/courses.html">+ Criar ou editar curso</a></div><div class="cards three">'+stat('▷','Cursos criados',courses.length,'Na sua conta de produtor')+stat('▣','Produtos',products.length,'Disponíveis para associação')+stat('◉','Acesso do aluno','Protegido','Login e matrícula obrigatórios')+'</div><div class="panel"><h2>Biblioteca de cursos</h2>'+(courses.length?courses.map(c=>'<div class="movement"><span class="product-avatar">▷</span><div class="movement-name"><strong>'+esc(c.title)+'</strong><small>'+esc(c.description||'Sem descrição')+' · '+c.modules+' módulo(s)</small></div><a href="/courses.html?curso='+esc(c.id)+'">Editar →</a></div>').join(''):empty('▷','Seu estúdio está vazio','Crie um curso e organize seus módulos e aulas.','<a class="btn" href="/courses.html">Abrir estúdio</a>'))+'</div>',
 student:()=>'<div class="section-title"><div><h2>Seu ambiente de aprendizagem</h2><p>Todos os cursos com matrícula ativa em sua conta.</p></div><a class="btn" href="/student.html">Ir para minhas aulas →</a></div><div class="panel"><h2>Meus cursos ('+enrolled.length+')</h2>'+(enrolled.length?enrolled.map(c=>'<div class="movement"><span class="product-avatar">▷</span><div class="movement-name"><strong>'+esc(c.title)+'</strong><small>'+esc(c.description)+'</small></div><a href="/student.html">Assistir →</a></div>').join(''):empty('◉','Ainda sem cursos liberados','Um produtor pode conceder a matrícula para uma conta já criada.'))+'</div>',
 catalog:()=>'<div class="section-title"><div><h2>Explore oportunidades</h2><p>Produtos digitais publicados por produtores na plataforma.</p></div><span class="count-tag">'+catalog.length+' oferta(s)</span></div><div class="panel"><div class="panel-title"><h2>Marketplace</h2><input id="search" placeholder="⌕ Pesquisar produtos..." value="'+esc(search)+'" style="max-width:330px"></div><div id="catalog-results"></div></div>',
 affiliates:()=>'<div class="section-title"><div><h2>Meus links de divulgação</h2><p>Links exclusivos para compartilhar produtos de outros produtores.</p></div><button data-go="catalog">Explorar produtos →</button></div><div class="panel">'+(links.length?links.map(l=>'<div class="movement"><span class="product-avatar">◇</span><div class="movement-name"><strong>'+esc(l.title)+'</strong><small>'+esc(link(l.slug,l.code))+'</small></div><button class="alt" data-copy="'+esc(link(l.slug,l.code))+'">Copiar link</button></div>').join(''):empty('◇','Nenhuma afiliação ainda','Explore o marketplace e escolha um produto de outro produtor.'))+'</div>',
 orders:()=>'<div class="section-title"><div><h2>Vendas e financeiro</h2><p>Pedidos e movimentações financeiras.</p></div><span class="count-tag">'+orders.length+' registro(s)</span></div><div class="cards three">'+stat('↗','Bruto registrado',cash(dashboard.stats.gross),'Total bruto em pedidos')+stat('◎','Líquido estimado',cash(dashboard.stats.net),'Após taxa da plataforma e comissões')+stat('◇','Comissões de afiliação',cash(dashboard.affiliate.earnings),'Comissões registradas')+'</div><div class="panel"><div class="panel-title"><h2>Histórico de pedidos</h2><div class="filters"><input id="search" placeholder="⌕ Buscar produto ou cliente..." value="'+esc(search)+'"><select id="sales-filter"><option value="all">Todos os status</option><option value="demo_approved">Registrados</option><option value="pending_provider">Aguardando pagamento</option><option value="paid">Confirmados</option></select></div></div><div id="order-results" style="overflow:auto"></div></div>',
 brand:()=>{location.href='/marca.html';return '<div class="panel"><h2>Minha marca</h2><p>Abrindo a personalização…</p></div>'},
 security:()=>'<div class="panel"><h2>Segurança da conta</h2><p>Encerre todas as sessões conectadas (inclusive esta) para proteger sua conta.</p><button id="revoke-sessions">Encerrar todas as sessões</button><p class="tiny">Depois, você precisará entrar novamente com sua senha.</p><p><a href="/reset.html">Recuperar senha</a></p></div>',
 payments:()=>'<div class="panel"><h2>Pagamentos</h2><p>Configure o gateway de pagamentos, carteiras e teste de cobrança.</p><a class="btn" href="/payments.html">Abrir configurações →</a></div>',
};
function renderFiltered(){
 const q=search.toLocaleLowerCase('pt-BR');
 const pr=document.querySelector('#product-results');
 if(pr){const items=products.filter(p=>(p.title+' '+p.description).toLocaleLowerCase('pt-BR').includes(q));pr.innerHTML=items.length?items.map(p=>'<div class="product-row"><div class="product-icon">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="" style="width:100%;height:100%;object-fit:cover;object-position:center top;border-radius:12px">':'▣')+'</div><div class="movement-name"><strong>'+esc(p.title)+'</strong><small>'+esc(p.description||'Produto digital')+'</small><small>Afiliado: '+p.affiliate_pct+'%</small>'+(p.hidden?'<small style="color:#b00020">⏸ Pausado — fora do catálogo e do checkout</small>':'')+'</div><div class="product-actions"><b>'+cash(p.price_cents)+'</b><details class="mais-opcoes"><summary>Mais opções</summary><span class="acts"><a target="_blank" rel="noopener" href="'+esc(link(p.slug))+'">Checkout ↗</a><button class="subtle" data-copy="'+esc(link(p.slug))+'">Copiar link</button><a class="subtle" href="/imagens.html?produto='+esc(p.id)+'">Imagem</a><button class="subtle" data-vis="'+esc(p.id)+':'+(p.hidden?0:1)+'">'+(p.hidden?'Retomar':'Pausar')+'</button></span></details></div></div>').join(''):empty('⌕','Nenhum produto encontrado',search?'Tente outro termo de busca.':'Cadastre seu primeiro produto.',search?'':'<a class="btn" href="/publicar.html">Criar meu primeiro produto →</a>');}
 const cr=document.querySelector('#catalog-results');
 if(cr){const items=catalog.filter(p=>(p.title+' '+p.producer+' '+p.description).toLocaleLowerCase('pt-BR').includes(q));cr.innerHTML=items.length?'<div class="market-grid">'+items.map(p=>'<article class="market-card"><div class="market-art">'+(p.image_url?'<img src=\"'+esc(p.image_url)+'\" alt=\"\" style=\"width:100%;height:100%;object-fit:cover;object-position:center 30%\">':'▣ <span>PRODUTO DIGITAL</span>')+'</div><div class="market-content"><small>Por '+esc(p.producer)+'</small><h3>'+esc(p.title)+'</h3><p>'+esc(p.description)+'</p><b>'+cash(p.price_cents)+'</b><span class="commission">Comissão '+p.affiliate_pct+'%</span><div class="flex"><a href="'+esc(link(p.slug))+'" target="_blank" rel="noopener">Ver checkout ↗</a><button data-affiliate="'+esc(p.id)+'">Promover</button></div></div></article>').join('')+'</div>':empty('⌕','Sem resultados','Tente outro nome ou aguarde novos produtos.');}
 const ord=document.querySelector('#order-results');
 if(ord){const items=orders.filter(o=>(salesFilter==='all'||o.status===salesFilter)&&(o.title+' '+o.buyer_name+' '+o.buyer_email).toLocaleLowerCase('pt-BR').includes(q));ord.innerHTML=items.length?'<table><thead><tr><th>Produto</th><th>Cliente</th><th>Bruto</th><th>Taxa</th><th>Comissão</th><th>Líquido estimado</th><th>Status</th></tr></thead><tbody>'+items.map(o=>'<tr><td><strong>'+esc(o.title)+'</strong></td><td>'+esc(o.buyer_name)+'</td><td>'+cash(o.amount_cents)+'</td><td>'+cash(o.platform_fee_cents)+'</td><td>'+cash(o.affiliate_fee_cents)+'</td><td>'+cash(o.producer_net_cents)+'</td><td><span class="status '+(o.status==='paid'?'paid':'')+'">'+(o.status==='paid'?'Confirmado':o.status==='pending_provider'?'Aguardando pagamento':'Registrado')+'</span></td></tr>').join('')+'</tbody></table>':empty('⌕','Nenhum pedido encontrado','Altere os filtros ou aguarde novos pedidos.');}
 document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>flash('Link copiado.')).catch(()=>flash('Não foi possível copiar; copie o link manualmente.',true)));
 document.querySelectorAll('[data-vis]').forEach(b=>b.onclick=async()=>{const[pid,h]=b.dataset.vis.split(':');try{await api('/painel/produtos/'+pid+'/visibilidade','POST',{hidden:h==='1'});await refresh();render();flash(h==='1'?'Produto pausado (saiu do catálogo e do checkout).':'Produto retomado.')}catch(e){flash(e.message,true)}});
 document.querySelectorAll('[data-affiliate]').forEach(b=>b.onclick=async()=>{try{await api('/affiliate-links','POST',{product_id:b.dataset.affiliate});await refresh();tab='affiliates';render();flash('Link de afiliado criado!')}catch(e){flash(e.message,true)}});
}
function bind(){
 document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{tab=b.dataset.go;search='';render()});
 const s=document.querySelector('#search');if(s)s.oninput=()=>{search=s.value;renderFiltered()};
 const sf=document.querySelector('#sales-filter');if(sf){sf.value=salesFilter;sf.onchange=()=>{salesFilter=sf.value;renderFiltered()}};
 const revoke=document.querySelector('#revoke-sessions');if(revoke)revoke.onclick=async()=>{if(!revoke.dataset.arm){revoke.dataset.arm='1';revoke.textContent='Confirmar: encerrar todas as sessões';revoke.style.color='#b00020';return}try{await api('/auth/revoke-sessions','POST');me=null;auth()}catch(e){flash(e.message,true)}};
 const f=document.querySelector('#productForm');if(f)f.onsubmit=async e=>{e.preventDefault();try{await api('/products','POST',Object.fromEntries(new FormData(f)));await refresh();render();flash('Produto cadastrado com sucesso.')}catch(x){flash(x.message,true)}};
 renderFiltered();
}
async function showCheckout(){
 const params=new URLSearchParams(location.search),slug=params.get('checkout'),ref=params.get('ref')||'';
 try{const _ck=await api('/checkout/'+encodeURIComponent(slug)+(ref?'?ref='+encodeURIComponent(ref):''));checkout=_ck.product;checkout.pixels=_ck.pixels||[];checkout.marca=_ck.marca||null}
 catch(e){el.innerHTML='<div class="auth"><h2>Produto não encontrado</h2><p>'+esc(e.message)+'</p><a href="/">Voltar ao painel</a></div>';return}
 const preOffer=params.get('offer')||'';
 const selOffer=(checkout.offers||[]).find(o=>o.id===preOffer)||(checkout.offers||[])[0]||null;
 const img0=(selOffer&&selOffer.image_url)||checkout.image_url||'';
 const comp=checkout.components||{};
 const compHtml=(comp.contagem_minutos>0?'<p class="notice" style="text-align:center"><strong>Oferta termina em <span id="ck-timer"></span></strong></p>':'')+(comp.selo_seguro?'<p class="tiny" style="text-align:center">🔒 Compra segura · Seus dados estão protegidos</p>':'')+(comp.garantia_dias>0?'<p class="tiny" style="text-align:center">✓ Garantia de '+comp.garantia_dias+' dias ou seu dinheiro de volta</p>':'');
 const posHtml=((comp.depoimentos||[]).length?'<fieldset><legend>Quem comprou, aprovou</legend>'+comp.depoimentos.map(d=>'<p>"'+esc(d.texto)+'"<br><span class="tiny">— '+esc(d.nome)+'</span></p>').join('')+'</fieldset>':'')+((comp.faq||[]).length?'<fieldset><legend>Perguntas frequentes</legend>'+comp.faq.map(f=>'<p><strong>'+esc(f.pergunta)+'</strong><br>'+esc(f.resposta)+'</p>').join('')+'</fieldset>':'');
 if(comp.cor_destaque)setTimeout(()=>document.querySelectorAll('.checkout-card .wide').forEach(x=>{x.style.background=comp.cor_destaque;x.style.color='#fff'}),0);
 const marca=checkout.marca;
 if(marca){if(marca.accent_color)el.style.setProperty('--lime',marca.accent_color);if(marca.brand_name)document.title=marca.brand_name+' • Checkout';}
 const marcaTopo=marca&&(marca.brand_name||marca.logo_url)?(marca.logo_url?'<img src="'+esc(marca.logo_url)+'" alt="" style="height:30px;vertical-align:-8px;margin-right:8px">':'◉ ')+'<span>'+esc(marca.brand_name||'')+'</span>':'◉ <span>Plataforma</span>';
 el.innerHTML='<div class="checkout-wrap"><div class="checkout-card">'
 +'<div class="ck-secure"><div class="brand">'+marcaTopo+'</div><span class="tiny">🔒 Checkout seguro</span></div>'
 +'<div class="ck-summary">'+(img0?'<img id="ck-img" src="'+esc(img0)+'" alt="">':'')+'<div><span class="eyebrow">VOCÊ ESTÁ COMPRANDO</span><h1>'+esc(checkout.checkout_title||checkout.title)+'</h1><p class="ck-produtor">Por '+esc(checkout.producer)+'</p></div></div>'
 +(checkout.description?'<p class="ck-msg">'+esc(checkout.description)+'</p>':'')
 +(checkout.checkout_message?'<p class="ck-msg"><strong>'+esc(checkout.checkout_message)+'</strong></p>':'')
 +'<form id="buy">'
 +((checkout.offers||[]).length?'<div class="plan-list"><div class="plan-t">Escolha seu plano</div>'+checkout.offers.map(o=>'<label class="plan'+(selOffer&&o.id===selOffer.id?' sel':'')+'"><input type="radio" name="offer_id" value="'+esc(o.id)+'" data-p="'+o.price_cents+'" data-img="'+esc(o.image_url||'')+'"'+(selOffer&&o.id===selOffer.id?' checked':'')+'><span class="pl-name">'+esc(o.name)+(o.billing==='mensal'||o.billing==='anual'?' <span class="tiny">'+(o.billing==='mensal'?'/mês':'/ano')+'</span>':'')+'</span><span class="pl-price">'+cash(o.price_cents)+'</span></label>').join('')+'</div>':'')
 +((checkout.bumps||[]).length?'<div class="bump-box"><span class="bump-flag">⚡ Oferta especial</span><p class="bump-head">Aproveite também: adicione ao pedido com um clique</p>'+checkout.bumps.map(b=>'<label class="bump-row"><input type="checkbox" name="bump" value="'+esc(b.id)+'" data-p="'+b.price_cents+'"><span class="bump-title">'+esc(b.title)+'</span><span class="bump-price">+ '+cash(b.price_cents)+'</span></label>').join('')+'</div>':'')
 +compHtml
 +'<div class="ck-total"><span>Total</span><b id="total">'+cash(selOffer?selOffer.price_cents:checkout.price_cents)+'</b></div>'
 +'<label>Nome completo</label><input name="buyer_name" required minlength="2" placeholder="Seu nome">'
 +'<label>E-mail</label><input name="buyer_email" type="email" required placeholder="voce@exemplo.com"><p class="tiny" style="margin:6px 0 0">O acesso ao curso é enviado para este e-mail.</p>'
 +'<button type="button" class="ck-cupom-toggle" id="ck-cupom-toggle">Tenho um cupom de desconto</button><div id="ck-cupom" hidden><label>Cupom</label><input name="coupon" maxlength="40" autocomplete="off" placeholder="Digite seu cupom"></div>'
 +'<button class="wide" id="ck-submit">'+esc(checkout.checkout_button||'Finalizar pedido')+' · <span id="ck-btn-total">'+cash(selOffer?selOffer.price_cents:checkout.price_cents)+'</span></button>'
 +'</form>'+posHtml+'<p id="flash"></p><a class="subtle" href="/">← Voltar</a></div></div>';
 if(comp.contagem_minutos>0){let rest=comp.contagem_minutos*60;const tick=()=>{const t=document.querySelector('#ck-timer');if(!t)return;const mm=Math.floor(rest/60),ss=rest%60;t.textContent=String(mm).padStart(2,'0')+':'+String(ss).padStart(2,'0');if(rest>0)rest--};tick();setInterval(tick,1000)}
 if(window.Pixels&&(checkout.pixels||[]).length){checkout.pixels.forEach(p=>Pixels.init(p));checkout.pixels.forEach(p=>Pixels.evento(p,'InitiateCheckout',{value:(selOffer?selOffer.price_cents:checkout.price_cents)/100,currency:'BRL'}))}
 const recalc=()=>{const o=document.querySelector('input[name=offer_id]:checked');let t=o?Number(o.dataset.p):checkout.price_cents;document.querySelectorAll('input[name=bump]:checked').forEach(x=>t+=Number(x.dataset.p));document.querySelector('#total').textContent=cash(t);const bt=document.querySelector('#ck-btn-total');if(bt)bt.textContent=cash(t);document.querySelectorAll('.plan').forEach(pl=>pl.classList.toggle('sel',pl.querySelector('input').checked))};document.querySelector('#buy').addEventListener('change',recalc);document.querySelectorAll('input[name=bump]').forEach(x=>x.addEventListener('change',recalc));document.querySelectorAll('input[name=offer_id]').forEach(x=>x.addEventListener('change',()=>{recalc();const img=document.querySelector('#ck-img');if(img){const src=x.dataset.img||checkout.image_url||'';if(src)img.src=src}}));
 const cto=document.querySelector('#ck-cupom-toggle');if(cto)cto.onclick=()=>{document.querySelector('#ck-cupom').hidden=false;cto.remove()};
 const _emailInp=document.querySelector('#buy input[name=buyer_email]');if(_emailInp)_emailInp.addEventListener('blur',()=>{const v=_emailInp.value.trim();if(v.includes('@'))api('/checkout-session','POST',{product_id:checkout.id,buyer_email:v,buyer_name:(document.querySelector('#buy input[name=buyer_name]')||{}).value||''}).catch(()=>{})});
 document.querySelector('#buy').onsubmit=async e=>{e.preventDefault();const btn=document.querySelector('#ck-submit');try{btn.disabled=true;btn.textContent='Processando...';const fd=new FormData(e.target),b=Object.fromEntries(fd);b.bump_ids=[...document.querySelectorAll('input[name=bump]:checked')].map(x=>x.value);delete b.bump;const r=await api('/orders/demo','POST',{...b,product_id:checkout.id,ref});if(r.thank_you_url){location.href=r.thank_you_url;return}document.querySelector('#buy').remove();flash((checkout.thank_you?checkout.thank_you+' ':'')+'Pedido confirmado! Total '+cash(r.amount_cents)+(r.discount_cents?' (desconto de '+cash(r.discount_cents)+' aplicado)':'')+'.')}catch(err){btn.disabled=false;btn.innerHTML=esc(checkout.checkout_button||'Finalizar pedido')+' · <span id="ck-btn-total"></span>';recalc();flash(err.message,true)}};
}
async function load(){
 if(location.search.includes('checkout=')){await showCheckout();return}
 try{me=(await api('/me')).user;if(me.must_change_password){forceChange();return}await refresh();render()}
 catch{me=null;auth()}
}
load();
