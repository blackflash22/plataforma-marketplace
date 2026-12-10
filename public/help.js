const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={navegacao:'Navegação',video:'Vídeos',acesso:'Acesso',financeiro:'Financeiro',suporte:'Suporte',afiliados:'Afiliados',outro:'Outro',duvida_curso:'Dúvida do curso',problema_acesso:'Problema de acesso',sugestao:'Sugestão'};
const statusLabel={new:'Recebida',open:'Em análise',done:'Concluída'};
const faqs={
 aluno:[
  ['Meu curso não aparece. O que fazer?','Verifique se entrou com a conta usada na compra ou no convite. O acesso é liberado automaticamente após a confirmação do pagamento. Se o problema continuar, envie uma solicitação em "Problema de acesso".'],
  ['Onde encontro os vídeos?','Entre em <a href="/student.html">Meus cursos</a>, escolha o curso e selecione uma aula na lista lateral.'],
  ['Como avanço para a próxima aula?','Use os botões Anterior e Próxima. Ao terminar um vídeo, a aula é marcada como concluída na sua conta. Em aulas de texto ou material, use o botão "Concluir aula".'],
  ['Posso assistir pelo celular?','As páginas funcionam em navegadores modernos de celular. Seu progresso fica salvo na sua conta: você pode começar em um aparelho e continuar em outro de onde parou.'],
  ['Como cancelo uma compra ou solicito reembolso?','Fale com o produtor do curso para cancelamentos e reembolsos, conforme a política informada no momento da compra.']
 ],
 produtor:[
  ['Como organizo as aulas do meu curso?','Abra o <a href="/courses.html">estúdio</a>, escolha o curso e use a aba Conteúdo: módulos recolhíveis, busca de aula e edição de uma aula por vez.'],
  ['Como vinculo um produto a um curso?','No estúdio, abra o curso e vá na aba Ofertas e acesso. O acesso é liberado automaticamente após a confirmação do pagamento por um gateway homologado.'],
  ['Quando poderei sacar meus valores?','Os repasses seguem a configuração de pagamentos da plataforma. O painel financeiro mostra o detalhamento por pedido.'],
  ['Como acompanho meus alunos?','Na página de <a href="/students.html">Gestão de alunos</a>, use "Ver aluno" para abrir a ficha com situação do acesso, última atividade, pedidos e solicitações.']
 ]
};
const cats={
 aluno:[['duvida_curso','Dúvida sobre o curso'],['problema_acesso','Problema de acesso'],['sugestao','Sugestão']],
 produtor:[['navegacao','Navegação e interface'],['financeiro','Financeiro e repasses'],['suporte','Ajuda e atendimento'],['afiliados','Afiliados e marketplace'],['sugestao','Sugestão'],['outro','Outro']]
};
const textoBotao={aluno:'Enviar solicitação',produtor:'Enviar solicitação'};
let papel='aluno';
const params=new URLSearchParams(location.search);
const area=params.get('area');
const curso=params.get('curso');
async function api(path,method='GET',data){const r=await fetch(path,{method,credentials:'same-origin',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});const j=await r.json();if(!r.ok)throw Error(j.error||'Não foi possível registrar');return j}
async function load(){try{const {suggestions}=await api('/api/feedback');$('#mine').innerHTML='<hr><h3>Minhas solicitações</h3>'+(suggestions.length?suggestions.map(s=>'<div class="item"><span class="tag">'+esc(labels[s.category]||s.category)+'</span> <span class="tag">'+esc(statusLabel[s.status]||s.status)+'</span><p>'+esc(s.message)+'</p><small class="tiny">Registrada em '+esc(String(s.created_at).slice(0,10))+'</small></div>').join(''):'<p class="tiny">Você ainda não enviou solicitações.</p>')}catch(e){$('#mine').innerHTML=''}}
function renderFaq(){
 $('#faq').innerHTML='<h2>Perguntas frequentes</h2>'+faqs[papel].map(f=>'<details><summary>'+esc(f[0])+'</summary><p>'+f[1]+'</p></details>').join('');
}
async function boot(){
 try{
  await api('/api/me');
  try{const c=await api('/api/courses');if(c.courses&&c.courses.length)papel='produtor'}catch{}
 }catch{
  $('#faq').innerHTML='<h2>Perguntas frequentes</h2><p class="tiny">Entre na plataforma para ver as perguntas do seu perfil e enviar solicitações.</p>';
  $('#suggest-wrap').innerHTML='<p class="tiny">É necessário <a href="/">entrar na plataforma</a> para enviar solicitações.</p>';
  return
 }
 renderFaq();
 $('#voltar').textContent=papel==='produtor'?'Voltar ao painel':'Voltar aos meus cursos';
 $('#voltar').href=papel==='produtor'?'/':('/student.html'+(curso?'?course='+encodeURIComponent(curso):''));
 if(area==='aluno'||area==='produtor')papel=area;
 renderFaq();
 $('#suggest').innerHTML='<label>Assunto</label><select name="category" required>'+cats[papel].map(c=>'<option value="'+c[0]+'">'+esc(c[1])+'</option>').join('')+'</select><label>Descreva o problema ou melhoria</label><textarea name="message" minlength="12" maxlength="1500" rows="5" required placeholder="Descreva com detalhes para agilizar o atendimento"></textarea><button class="wide">'+textoBotao[papel]+'</button>';
 $('#suggest').onsubmit=async e=>{
  e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;
  try{
   const data=Object.fromEntries(new FormData(e.target));
   await api('/api/feedback','POST',data);
   e.target.reset();
   $('#feedback').className='flash good';
   $('#feedback').textContent='Solicitação registrada em "'+(labels[data.category]||data.category)+'". Você acompanha o status logo abaixo.';
   await load();
  }catch(x){$('#feedback').className='flash bad';$('#feedback').textContent=x.message}finally{b.disabled=false}
 };
 load();
}
boot();
