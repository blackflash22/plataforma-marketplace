const $=s=>document.querySelector(s);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function call(path,method='GET',body){const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const j=await r.json();if(!r.ok)throw Error(j.error||'Não foi possível concluir');return j}
const message=(s,isError=false)=>{const e=$('#feedback');e.className=isError?'error':'success';e.textContent=s};
async function refreshLinks(){
 try{
  const [p,c,l]=await Promise.all([call('/products'),call('/courses'),call('/product-courses')]);
  const opts=(items)=>items.map(x=>'<option value="'+escape(x.id)+'">'+escape(x.title)+'</option>').join('');
  $('#product-options').innerHTML=opts(p.products);
  $('#course-options').innerHTML=opts(c.courses);
  $('#grant-options').innerHTML=opts(c.courses);
  $('#linked-list').innerHTML=l.links.length?'<h3>Vínculos ativos</h3>'+l.links.map(x=>'<p class="tiny">✓ '+escape(x.product_title)+' → '+escape(x.course_title)+'</p>').join(''):'<p class="muted">Nenhum curso associado a um produto.</p>';
 }catch(e){message(e.message,true)}
}
$('#link-course').onsubmit=async e=>{e.preventDefault();try{await call('/product-courses','POST',Object.fromEntries(new FormData(e.target)));await refreshLinks();message('Curso associado ao produto! Checkout segue em demonstração.')}catch(err){message(err.message,true)}};
$('#grant-student').onsubmit=async e=>{e.preventDefault();try{await call('/courses/grant-demo','POST',Object.fromEntries(new FormData(e.target)));e.target.reset();message('Acesso de demonstração liberado para aluno cadastrado.')}catch(err){message(err.message,true)}};
$('#new-course').addEventListener('submit',()=>setTimeout(refreshLinks,350));
refreshLinks();
