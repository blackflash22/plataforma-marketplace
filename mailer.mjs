// E-mail transacional via API HTTP de provedor (padrão: Brevo, plano gratuito 300/dia).
// Configuração por variável de ambiente, sem dependência de SMTP:
//   BREVO_API_KEY  chave da API (https://app.brevo.com/settings/keys/api)
//   MAIL_FROM      remetente verificado, ex.: "Plataforma <noreply@seudominio.com>"
//   MAIL_PROVIDER  'brevo' (padrão). Sem chave, os envios são apenas registrados (simulados).
const FROM=process.env.MAIL_FROM||'Plataforma <noreply@plataforma.local>';
function parseFrom(s){const m=/^(.*)<(.+)>$/.exec(s.trim());return m?{name:m[1].trim(),email:m[2].trim()}:{email:s.trim()}}
export function createMailer({key=process.env.BREVO_API_KEY||'',provider=process.env.MAIL_PROVIDER||'brevo',logger=console.info}={}){
 const configured=!!key&&provider==='brevo';
 async function send({to,subject,html,text}){
  if(!to||!subject)return{ok:false,error:'destino e assunto obrigatórios'};
  if(!configured){logger('[e-mail SIMULADO] para '+to+' | '+subject);return{ok:true,simulated:true}}
  try{
   const escHtml=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
   const payload={sender:parseFrom(FROM),to:[{email:to}],subject};
   if(html)payload.htmlContent=html;else if(text){payload.htmlContent='<p>'+escHtml(text)+'</p>';payload.textContent=text}
   const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':key,'Content-Type':'application/json','User-Agent':'plataforma-marketplace/1.0'},body:JSON.stringify(payload)});
   if(!r.ok){const t=await r.text();logger('[e-mail] falha Brevo '+r.status+': '+t.slice(0,200));return{ok:false,error:'provedor respondeu '+r.status}}
   return{ok:true};
  }catch(e){logger('[e-mail] erro de rede: '+e.message);return{ok:false,error:'falha de rede ao enviar'}}
 }
 return{send,get configured(){return configured}};
}
