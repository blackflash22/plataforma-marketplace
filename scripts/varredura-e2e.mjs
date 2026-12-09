// Varredura funcional ponta a ponta: produtor + comprador contra o servidor real.
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';

const results=[];
const ok=(name,cond,extra='')=>{results.push({name,pass:!!cond,extra});console.log((cond?'PASS':'FAIL')+' | '+name+(extra?' | '+extra:''))};
async function freePort(){const s=createServer();await new Promise((res,rej)=>s.once('error',rej).listen(0,'127.0.0.1',res));const p=s.address().port;await new Promise(r=>s.close(r));return p}
const port=await freePort();
const temp=mkdtempSync(join(tmpdir(),'sweep-'));
const child=spawn(process.execPath,['server.mjs'],{cwd:import.meta.dirname+'/..',env:{...process.env,PORT:String(port),DATA_DIR:temp,NODE_ENV:'development'},stdio:'ignore'});
await new Promise(r=>setTimeout(r,1200));
const base='http://127.0.0.1:'+port;
const jar=()=>{let c='';return{h:extra=>({...(c?{Cookie:c}:{}),...(extra||{})}),set:r=>{const sc=r.headers.getSetCookie?r.headers.getSetCookie():[];if(sc.length)c=sc.map(x=>x.split(';')[0]).join('; ')}}};
const prod=jar(),prod2=jar(),buyer=jar();
async function call(j,method,path,data,raw){const r=await fetch(base+path,{method,headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...j.h()},body:data!==undefined?JSON.stringify(data):undefined});j.set(r);const t=await r.text();let j2;try{j2=JSON.parse(t)}catch{j2=t}return{status:r.status,body:j2,headers:r.headers}}

try{
 // === AUTENTICAÇÃO ===
 let r=await call(prod,'POST','/api/register',{name:'Produtor Um',email:'prod1@teste.com',password:'senha-dez-chars'});
 ok('produtor: cadastro',r.status===201);
 r=await call(prod2,'POST','/api/register',{name:'Produtor Dois',email:'prod2@teste.com',password:'senha-dez-chars'});
 ok('produtor2: cadastro',r.status===201);
 r=await call(prod,'POST','/api/login',{email:'prod1@teste.com',password:'errada-errada'});
 ok('login errado rejeitado',r.status===401);
 r=await call(prod,'GET','/api/me');
 ok('sessão persiste (/api/me)',r.status===200&&r.body.user.email==='prod1@teste.com');
 ok('cookie sem hash de senha (st só na Vercel)',!(r.headers.getSetCookie?r.headers.getSetCookie():[]).some(c=>c.startsWith('st=')));
 r=await call(prod,'POST','/api/login',{email:'prod1@teste.com',password:'senha-dez-chars'});
 ok('login devolve só cookie de sessão opaco',r.status===200&&(r.headers.getSetCookie()||[]).some(c=>c.startsWith('session='))&&!(r.headers.getSetCookie()||[]).some(c=>c.startsWith('st=')));
 r=await call(prod,'GET','/api/auth/sessions');
 ok('lista de sessões',r.status===200);
 r=await call(prod,'POST','/api/auth/forgot-password',{email:'prod1@teste.com'});
 ok('forgot-password responde',r.status===200);

 // === PRODUTO: comissão opcional ===
 r=await call(prod,'POST','/api/products',{title:'Curso Sem Comissão',description:'Teste',price:99.9});
 ok('criar produto SEM affiliate_pct (bug corrigido)',r.status===201,JSON.stringify(r.body));
 const p1=r.body.id;
 r=await call(prod,'POST','/api/products',{title:'Curso Com Comissão',description:'Teste',price:149.9,affiliate_pct:20});
 ok('criar produto COM affiliate_pct',r.status===201);
 const p2=r.body.id;
 r=await call(prod,'POST','/api/products',{title:'X',price:99.9});
 ok('produto inválido rejeitado',r.status===400);
 r=await call(prod,'GET','/api/products');
 ok('listar produtos',r.status===200&&r.body.products.length===2);

 // === CURSO: módulos, aulas, YouTube, upload ===
 r=await call(prod,'POST','/api/courses',{title:'Curso E2E',description:'Desc'});
 ok('criar curso',r.status===201);
 const c1=r.body.id;
 r=await call(prod,'POST','/api/courses/'+c1+'/modules',{title:'Módulo 1'});
 ok('criar módulo',r.status===201);
 const m1=r.body.id;
 r=await call(prod,'POST','/api/modules/'+m1+'/lessons',{title:'Aula arquivo'});
 ok('criar aula',r.status===201);
 const l1=r.body.id;
 r=await call(prod,'POST','/api/modules/'+m1+'/lessons',{title:'Aula YouTube',youtube_url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ'});
 ok('criar aula com YouTube pela API',r.status===201,JSON.stringify(r.body).slice(0,80));
 const lyt=r.body.id;
 r=await call(prod,'POST','/api/modules/'+m1+'/lessons',{title:'Aula link ruim',youtube_url:'https://vimeo.com/12345'});
 ok('aula com link não-YouTube rejeitada',r.status===400);
 // upload de vídeo pequeno
 const vid=Buffer.alloc(2048,7);
 const ru=await fetch(base+'/api/lessons/'+l1+'/upload',{method:'PUT',headers:{'Content-Type':'video/mp4',...prod.h()},body:vid});
 const uj=await ru.json();
 ok('upload de vídeo (2KB mp4)',ru.status===200,uj.error||'ok');
 r=await call(prod,'GET','/api/courses/'+c1+'/structure');
 ok('estrutura do curso',r.status===200&&r.body.modules[0].lessons.length===2);
 ok('youtube_url persistido na aula',r.status===200&&r.body.modules[0].lessons.some(l=>l.id===lyt&&l.youtube_url==='https://www.youtube.com/watch?v=dQw4w9WgXcQ'));
 // renomear / reordenar / excluir aulas e módulos
 r=await call(prod,'PATCH','/api/lessons/'+lyt,{title:'Aula YouTube editada',youtube_url:'https://youtu.be/dQw4w9WgXcQ'});
 ok('renomear aula + editar YouTube',r.status===200);
 r=await call(prod,'PATCH','/api/lessons/'+lyt,{youtube_url:'https://vimeo.com/1'});
 ok('edição com link inválido rejeitada',r.status===400);
 r=await call(prod2,'PATCH','/api/lessons/'+lyt,{title:'invasao'});
 ok('renomear aula alheia negado',r.status===403);
 r=await call(prod,'GET','/api/courses/'+c1+'/structure');
 const pos0=r.body.modules[0].lessons.map(l=>l.id);
 await call(prod,'PATCH','/api/lessons/'+pos0[1],{position:r.body.modules[0].lessons[0].position});
 await call(prod,'PATCH','/api/lessons/'+pos0[0],{position:r.body.modules[0].lessons[1].position});
 r=await call(prod,'GET','/api/courses/'+c1+'/structure');
 ok('reordenar aulas',r.body.modules[0].lessons[0].id===pos0[1]);
 r=await call(prod,'PATCH','/api/modules/'+m1,{title:'Módulo Renomeado'});
 ok('renomear módulo',r.status===200);
 r=await call(prod,'DELETE','/api/lessons/'+lyt);
 ok('excluir aula',r.status===200);
 r=await call(prod2,'DELETE','/api/modules/'+m1);
 ok('excluir módulo alheio negado',r.status===403);
 r=await call(prod,'POST','/api/courses/'+c1+'/modules',{title:'Módulo descartável'});
 const m2=r.body.id;
 await call(prod,'POST','/api/modules/'+m2+'/lessons',{title:'Aula descartável'});
 r=await call(prod,'DELETE','/api/modules/'+m2);
 ok('excluir módulo (com aulas)',r.status===200);
 r=await call(prod,'GET','/api/courses/'+c1+'/structure');
 ok('módulo excluído some da estrutura',r.status===200&&r.body.modules.length===1&&r.body.modules[0].title==='Módulo Renomeado'&&r.body.modules[0].lessons.length===1);
 // vídeo servido com auth
 const rv=await fetch(base+'/api/lessons/'+l1+'/video',{headers:prod.h()});
 ok('vídeo servido ao dono',rv.status===200);
 const rv2=await fetch(base+'/api/lessons/'+l1+'/video',{headers:prod2.h()});
 ok('vídeo negado a estranho',rv2.status===403);

 // === VÍNCULO + OFERTAS + CUPOM + BUMP + PIXEL + CONFIG ===
 r=await call(prod,'POST','/api/product-courses',{product_id:p1,course_id:c1});
 ok('vincular produto↔curso',r.status===201||r.status===200,JSON.stringify(r.body));
 r=await call(prod,'POST','/api/painel/ofertas',{product_id:p1,name:'Anual',price:199.9,billing:'anual'});
 ok('criar oferta',r.status===201);
 r=await call(prod,'GET','/api/painel/ofertas?product_id='+p1);
 const of1=r.body.ofertas[0]&&r.body.ofertas[0].id;
 ok('listar ofertas',r.status===200&&!!of1);
 r=await call(prod,'PUT','/api/painel/oferta-cursos',{offer_id:of1,course_ids:[c1]});
 ok('oferta libera curso específico',r.status===200);
 r=await call(prod,'POST','/api/painel/cupons',{product_id:p1,code:'TESTE10',percent_off:10});
 ok('criar cupom',r.status===201||r.status===200,JSON.stringify(r.body).slice(0,60));
 r=await call(prod,'POST','/api/painel/bumps',{product_id:p1,bump_product_id:p2});
 ok('order bump',r.status===201);
 r=await call(prod,'POST','/api/painel/pixels',{product_id:p1,provider:'facebook',pixel_id:'123456'});
 ok('pixel facebook',r.status===201||r.status===200,JSON.stringify(r.body).slice(0,60));
 r=await call(prod,'POST','/api/painel/config',{product_id:p1,checkout_title:'Título X',components:{garantia_dias:7,selo_seguro:true}});
 ok('config textos + componentes',r.status===200);
 r=await call(prod,'GET','/api/painel/config?product_id='+p1);
 ok('componentes persistidos',r.body.config&&r.body.config.components.garantia_dias===7);
 r=await call(prod,'POST','/api/painel/config',{product_id:p1,upsell_product_id:p2,upsell_discount_pct:20});
 ok('upsell configurado',r.status===200,JSON.stringify(r.body).slice(0,60));

 // === WEBHOOKS + API KEYS ===
 r=await call(prod,'POST','/api/painel/webhooks',{name:'Hook',url:'https://hook.teste.com/x'});
 ok('criar webhook',r.status===201,JSON.stringify(r.body).slice(0,60));
 r=await call(prod,'POST','/api/painel/webhooks',{name:'Ruim',url:'http://inseguro.com'});
 ok('webhook http rejeitado',r.status===400);
 r=await call(prod,'POST','/api/painel/apikeys',{name:'ERP'});
 ok('criar API key',r.status===201&&!!r.body.key);
 const apikey=r.body.key;
 r=await call({h:()=>({'x-api-key':apikey}),set:()=>{}},'GET','/api/v1/produtos');
 ok('API pública com key',r.status===200);
 r=await call(prod2,'GET','/api/v1/produtos');
 ok('API pública sem key rejeitada',r.status===401);

 // === GRUPOS + COLABORADORES + FINANCEIRO ===
 r=await call(prod,'POST','/api/painel/grupos',{name:'Turma E2E'});
 ok('criar grupo',r.status===201);
 const g1=r.body.id;
 r=await call(prod,'POST','/api/painel/colaboradores',{email:'prod2@teste.com',role:'financeiro'});
 ok('convidar colaborador',r.status===201);
 r=await call(prod2,'GET','/api/colab/convites');
 ok('convite aparece',r.body.convites.length===1);
 r=await call(prod2,'POST','/api/colab/convites',{id:r.body.convites[0].id,accept:true});
 ok('aceitar convite',r.status===200);
 r=await call(prod,'GET','/api/painel/financeiro');
 ok('financeiro (saldo zero)',r.status===200&&r.body.saldo.disponivel_cents===0);
 r=await call(prod,'POST','/api/painel/financeiro/saque',{amount_cents:1000});
 ok('saque sem saldo rejeitado',r.status===400);

 // === FLUXO COMPRADOR ===
 r=await call(buyer,'GET','/api/catalog');
 ok('vitrine lista produtos',r.status===200&&r.body.products.length>=2);
 const slug=r.body.products.find(p=>p.id===p1).slug;
 r=await call(buyer,'GET','/api/checkout/'+slug);
 ok('checkout público',r.status===200&&r.body.product.components.garantia_dias===7);
 ok('checkout traz ofertas e bump',r.body.product.offers.length===1&&r.body.product.bumps.length===1);
 // pausar produto: some do catálogo e do checkout
 r=await call(prod,'POST','/api/painel/produtos/'+p1+'/visibilidade',{hidden:true});
 ok('pausar produto',r.status===200&&r.body.hidden===true);
 r=await call(buyer,'GET','/api/checkout/'+slug);
 ok('checkout de produto pausado fecha',r.status===404);
 r=await call(buyer,'GET','/api/catalog');
 ok('produto pausado some da vitrine',r.status===200&&!r.body.products.some(p=>p.id===p1));
 r=await call(prod2,'POST','/api/painel/produtos/'+p1+'/visibilidade',{hidden:false});
 ok('visibilidade de produto alheio negada',r.status===403);
 r=await call(prod,'POST','/api/painel/produtos/'+p1+'/visibilidade',{hidden:false});
 ok('retomar produto',r.status===200);
 r=await call(buyer,'GET','/api/checkout/'+slug);
 ok('checkout reaberto após retomar',r.status===200);
 // sessão de checkout (recuperação)
 r=await call(buyer,'POST','/api/checkout-session',{product_id:p1,buyer_email:'comp@teste.com'});
 ok('sessão de checkout (recuperação)',r.status===201||r.status===200,JSON.stringify(r.body).slice(0,60));
 // pedido demo com cupom e oferta
 r=await call(buyer,'POST','/api/orders/demo',{product_id:p1,buyer_name:'Comprador Um',buyer_email:'comp@teste.com',offer_id:of1,coupon:'TESTE10'});
 ok('pedido demo com oferta+cupom',r.status===201,JSON.stringify(r.body).slice(0,120));
 const order=r.body.id,turl=r.body.thank_you_url;
 ok('pedido demo não vira "paid"',r.body.status==='demo_approved');
 // obrigado
 const key=new URL('http://x'+turl).searchParams.get('key');
 r=await call(buyer,'GET','/api/obrigado/'+order+'?key='+key);
 ok('página de obrigado',r.status===200&&r.body.pedido,JSON.stringify(r.body).slice(0,80));
 ok('obrigado oferece upsell',!!r.body.upsell);
 r=await call(buyer,'GET','/api/obrigado/'+order+'?key=errada');
 ok('obrigado com key errada negado',r.status===404||r.status===403);
 if(r.body!==undefined){}
 r=await call(buyer,'POST','/api/obrigado/'+order+'/upsell',{key});
 ok('aceitar upsell 1 clique',r.status===201||r.status===200,JSON.stringify(r.body).slice(0,80));
 // aluno: cadastro, cursos (demo não libera), comentários
 r=await call(buyer,'POST','/api/aluno/registrar',{name:'Comprador Um',email:'comp@teste.com',password:'senha-dez-chars'});
 ok('aluno: cadastro',r.status===201);
 r=await call(buyer,'GET','/api/aluno/cursos');
 ok('demo NÃO libera curso (regra de ouro)',r.status===200&&r.body.cursos.length===0);
 // liberação de demonstração pelo produtor
 r=await call(prod,'POST','/api/courses/'+c1+'/grant-demo',{email:'comp@teste.com'});
 if(r.status===404){r=await call(prod,'POST','/api/courses/grant-demo',{course_id:c1,email:'comp@teste.com'})}
 ok('grant demo pelo produtor',r.status===200||r.status===201,JSON.stringify(r.body).slice(0,80));
 r=await call(buyer,'GET','/api/aluno/cursos');
 ok('curso aparece após grant demo',r.status===200&&r.body.cursos.length===1);
 r=await call(buyer,'GET','/api/membros/curso/'+c1);
 ok('membros: info do curso',r.status===200);
 r=await call(buyer,'POST','/api/membros/aula/'+l1+'/comentarios',{body:'Primeira!'});
 ok('comentário do aluno',r.status===201);
 r=await call(prod,'GET','/api/membros/aula/'+l1+'/comentarios');
 ok('produtor vê comentário',r.status===200&&r.body.comentarios.length===1);
 // progresso
 r=await call(buyer,'PUT','/api/learning/progress',{lesson_id:l1,position_seconds:42,completed:true});
 ok('progresso da aula',r.status===200);
 // grupo: adicionar aluno e liberar curso
 r=await call(prod,'POST','/api/painel/grupos/'+g1+'/membros',{email:'comp@teste.com'});
 ok('grupo: adicionar membro',r.status===200);
 r=await call(prod,'POST','/api/painel/grupos/'+g1+'/curso',{course_id:c1});
 ok('grupo: liberar curso',r.status===200);

 // === RELATÓRIOS / TELAS DE DADOS ===
 for(const [nome,path] of [['dashboard','/api/dashboard'],['pedidos','/api/orders'],['assinaturas painel','/api/painel/assinaturas'],['relatório vendas','/api/reports/sales'],['analytics educação','/api/analytics/education'],['trends','/api/analytics/trends'],['alunos (learning)','/api/learning/students'],['recuperação','/api/painel/recuperacao'],['e-mails simulados','/api/painel/emails?product_id='+p1]]){
  r=await call(prod,'GET',path);
  ok('tela: '+nome,r.status===200,path+(r.status!==200?' -> '+JSON.stringify(r.body).slice(0,60):''));
 }
 // afiliação
 r=await call(prod2,'POST','/api/affiliate-links',{product_id:p1});
 ok('afiliação de outro produtor',r.status===200,JSON.stringify(r.body).slice(0,80));
 // feedback
 r=await call(prod,'POST','/api/feedback',{category:'navegacao',message:'Teste de feedback'});
 ok('feedback',r.status===201||r.status===200,JSON.stringify(r.body).slice(0,60));
 // imagens
 r=await call(prod,'GET','/api/products/'+p1+'/images');
 ok('listar imagens do produto',r.status===200||r.status===404,String(r.status));
 // páginas estáticas
 for(const pg of ['/','/vitrine.html','/painel.html','/courses.html','/student.html','/aluno.html','/obrigado.html','/reset.html','/help.html','/reports.html','/analytics.html','/payments.html','/imagens.html','/students.html','/publicar.html']){
  const rp=await fetch(base+pg);
  ok('página '+pg,rp.status===200,String(rp.status));
 }
 // segurança básica
 r=await call(prod2,'GET','/api/painel/config?product_id='+p1);
 ok('produto alheio negado no painel',r.status===403);
 r=await call(buyer,'GET','/api/painel/financeiro');
 ok('comprador: financeiro só o próprio (zerado)',r.status===200&&r.body.saldo.disponivel_cents===0);
}catch(e){console.log('ERRO FATAL',e);results.push({name:'execução',pass:false,extra:String(e)})}
finally{child.kill()}
const fails=results.filter(x=>!x.pass);
console.log('\n==== RESUMO: '+results.filter(x=>x.pass).length+'/'+results.length+' passaram, '+fails.length+' falhas ====');
fails.forEach(f=>console.log('FALHOU: '+f.name+' | '+f.extra));
process.exit(fails.length?1:0);
