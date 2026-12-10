// Modo claro/escuro compartilhado (produtor e aluno).
// Padrao: segue a preferencia do sistema; a escolha manual fica salva no navegador.
(function(){
 var CHAVE='tema';
 var mq=window.matchMedia?matchMedia('(prefers-color-scheme: dark)'):{matches:false,addEventListener:null};
 function salvo(){try{var s=localStorage.getItem(CHAVE);return s==='claro'||s==='escuro'?s:null}catch(e){return null}}
 function atual(){return salvo()||(mq.matches?'escuro':'claro')}
 function aplica(t){
  document.documentElement.dataset.tema=t;
  var b=document.getElementById('tema-toggle');
  if(b){b.textContent=t==='escuro'?'☀':'☾';var d=t==='escuro'?'Mudar para modo claro':'Mudar para modo escuro';b.title=d;b.setAttribute('aria-label',d)}
 }
 function alterna(){var t=atual()==='escuro'?'claro':'escuro';try{localStorage.setItem(CHAVE,t)}catch(e){}aplica(t)}
 aplica(atual());
 if(mq.addEventListener)mq.addEventListener('change',function(){if(!salvo())aplica(atual())});
 var ESTILO_FLUTUANTE='position:fixed;right:18px;bottom:18px;z-index:80;width:44px;height:44px;border-radius:50%;border:1px solid rgba(128,140,155,.45);background:var(--surface,var(--sf-painel,#12151D));color:var(--ink,var(--sf-texto,#E9ECF2));font-size:18px;line-height:1;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.28);display:grid;place-items:center;padding:0;font-family:inherit';
 var ESTILO_SLOT='width:34px;height:34px;border-radius:50%;border:1px solid rgba(128,140,155,.45);background:transparent;color:inherit;font-size:15px;line-height:1;cursor:pointer;display:grid;place-items:center;padding:0;font-family:inherit';
 function botao(){
  var b=document.getElementById('tema-toggle');
  var slot=document.getElementById('tema-slot');
  if(b&&slot&&b.parentElement!==slot){b.style.cssText=ESTILO_SLOT;slot.appendChild(b)}
  if(b){aplica(atual());return}
  b=document.createElement('button');
  b.id='tema-toggle';b.type='button';
  if(slot){
   b.style.cssText=ESTILO_SLOT;
   b.onclick=alterna;
   slot.appendChild(b);
  }else{
   b.style.cssText=ESTILO_FLUTUANTE;
   b.onclick=alterna;
   document.body.appendChild(b);
  }
  aplica(atual());
 }
 window.temaBotao=botao;
 if(document.readyState==='loading')addEventListener('DOMContentLoaded',botao);else botao();
})();
