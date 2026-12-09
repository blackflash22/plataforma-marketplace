// Financeiro do produtor: saldo, movimentações e saque simulado (sem transferência real).
export function setupFinanceiro(db,{uid,json,body,limit}){
 db.exec("CREATE TABLE IF NOT EXISTS withdrawals(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),amount_cents INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'simulado',created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const MIN=1000; // R$ 10,00
 function saldo(ownerId){
  const vendas=db.prepare("SELECT COUNT(*) qty,COALESCE(SUM(o.amount_cents),0) bruto,COALESCE(SUM(o.producer_net_cents),0) liquido FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.status='paid'").get(ownerId);
  const sacado=db.prepare('SELECT COALESCE(SUM(amount_cents),0) s FROM withdrawals WHERE owner_id=?').get(ownerId).s;
  return {vendas_pagas:vendas.qty,bruto_cents:vendas.bruto,liquido_cents:vendas.liquido,sacado_cents:sacado,disponivel_cents:vendas.liquido-sacado};
 }
 return async function financeiro(req,res,path,me){
  const m=req.method;
  if(!me)return json(res,401,{error:'Login obrigatório'});
  if(path==='/api/painel/financeiro'&&m==='GET'){
   const s=saldo(me.id);
   const mov=db.prepare("SELECT w.id,w.amount_cents,w.status,w.created_at,'saque' tipo FROM withdrawals w WHERE w.owner_id=? ORDER BY w.created_at DESC LIMIT 50").all(me.id);
   const ultimas=db.prepare("SELECT o.id,o.amount_cents,o.producer_net_cents,o.created_at,'venda' tipo,p.title produto FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.status='paid' ORDER BY o.created_at DESC LIMIT 50").all(me.id);
   return json(res,200,{saldo:s,movimentacoes:[...ultimas,...mov].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,50),aviso:'Valores de vendas pagas. Pedidos de demonstração não entram no saldo.'});
  }
  if(path==='/api/painel/financeiro/saque'&&m==='POST'){
   if(limit(req,'saque',5,3600000))return json(res,429,{error:'Muitas solicitações. Tente mais tarde.'});
   const b=await body(req),amount=Number(b.amount_cents);
   if(!Number.isSafeInteger(amount)||amount<MIN)return json(res,400,{error:'Valor mínimo de saque: R$ 10,00'});
   const s=saldo(me.id);
   if(amount>s.disponivel_cents)return json(res,400,{error:'Saldo insuficiente',disponivel_cents:s.disponivel_cents});
   const id=uid();
   db.prepare("INSERT INTO withdrawals(id,owner_id,amount_cents,status) VALUES(?,?,?,'simulado')").run(id,me.id,amount);
   return json(res,201,{id,amount_cents:amount,status:'simulado',aviso:'SIMULAÇÃO: nenhuma transferência foi feita. Saque real depende de conta bancária validada e PSP ativo.'});
  }
  return json(res,404,{error:'Rota não encontrada'});
 };
}
