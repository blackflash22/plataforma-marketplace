const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>(Number(n||0)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
let report={orders:[],totals:{count:0,gross:0,fees:0,affiliate:0,net:0}};
const status={demo_approved:'Simulado',pending_provider:'Pendente no Sandbox',paid:'Confirmado no Sandbox'};
async function load(){
 const data=new FormData($('#filters')),params=new URLSearchParams();
 for(const [k,v] of data){if(v)params.set(k,v)}
 try{
  const response=await fetch('/api/reports/sales?'+params.toString(),{credentials:'same-origin'}),j=await response.json();
  if(!response.ok)throw Error(j.error||'Falha');
  report=j;const t=j.totals;
  $('#feedback').className='success';$('#feedback').textContent=j.limited?'Limite de 1.000 registros atingido: reduza o período para obter relatório completo.':'Filtros aplicados com sucesso.';
  $('#totals').innerHTML='<div class="cards"><div class="stat"><small>Pedidos</small><b>'+t.count+'</b></div><div class="stat"><small>Bruto registrado</small><b>'+cash(t.gross)+'</b></div><div class="stat"><small>Comissões de afiliados</small><b>'+cash(t.affiliate)+'</b></div><div class="stat"><small>Líquido estimado</small><b>'+cash(t.net)+'</b></div></div>';
  $('#results').innerHTML=j.orders.length?'<div style="overflow:auto"><table><thead><tr><th>Data</th><th>Produto</th><th>Comprador</th><th>Bruto</th><th>Taxa demo</th><th>Afiliado</th><th>Líquido</th><th>Status</th></tr></thead><tbody>'+j.orders.map(o=>'<tr><td>'+esc(o.created_at)+'</td><td>'+esc(o.title)+'</td><td>'+esc(o.buyer_name)+'</td><td>'+cash(o.amount_cents)+'</td><td>'+cash(o.platform_fee_cents)+'</td><td>'+cash(o.affiliate_fee_cents)+'</td><td>'+cash(o.producer_net_cents)+'</td><td>'+esc(status[o.status]||o.status)+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty"><h3>Nenhum pedido no período</h3><p>Experimente alterar as datas ou o status.</p></div>';
 }catch(e){$('#feedback').className='error';$('#feedback').textContent=e.message}
}
$('#filters').onsubmit=e=>{e.preventDefault();load()};
$('#export').onclick=()=>{
 const rows=[['Data','Produto','Comprador','Bruto (R$)','Taxa demo (R$)','Comissão afiliado (R$)','Líquido (R$)','Status'],...report.orders.map(o=>[o.created_at,o.title,o.buyer_name,(o.amount_cents/100).toFixed(2),(o.platform_fee_cents/100).toFixed(2),(o.affiliate_fee_cents/100).toFixed(2),(o.producer_net_cents/100).toFixed(2),status[o.status]||o.status])];
 const safe=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const csv='\ufeff'+rows.map(r=>r.map(safe).join(';')).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
 const a=document.createElement('a');a.href=url;a.download='relatorio-vendas.csv';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url)
};
load();
