// Financeiro do produtor: saldo, movimentações e saque simulado (sem transferência real).
export function setupFinanceiro(db,{uid,json,body,limit}){
 db.exec("CREATE TABLE IF NOT EXISTS withdrawals(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),amount_cents INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'simulado',created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 // B7 — ledger de partidas dobradas: cada evento fecha em zero por moeda.
 // Contas: receivable (futuro), available, reserved, withdrawn e clearing (mundo externo).
 db.exec("CREATE TABLE IF NOT EXISTS ledger_entries(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,account TEXT NOT NULL,currency TEXT NOT NULL DEFAULT 'BRL',amount_cents INTEGER NOT NULL,ref_type TEXT,ref_id TEXT,available_on TEXT,settled_at TEXT,memo TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const CONTAS=new Set(['receivable','available','reserved','withdrawn','clearing']);
 function post(ownerId,refType,refId,memo,entries,availableOn){
  for(const e of entries)if(!CONTAS.has(e.account)||e.currency!=='BRL'||!Number.isSafeInteger(e.amount_cents)||e.amount_cents===0)throw Error('Lançamento inválido');
  const porMoeda={};for(const e of entries)porMoeda[e.currency]=(porMoeda[e.currency]||0)+e.amount_cents;
  for(const c in porMoeda)if(porMoeda[c]!==0)throw Error('Evento não fecha em zero: '+c);
  db.exec('BEGIN IMMEDIATE');
  try{for(const e of entries)db.prepare('INSERT INTO ledger_entries(id,owner_id,account,currency,amount_cents,ref_type,ref_id,available_on,memo) VALUES(?,?,?,?,?,?,?,?,?)').run(uid(),ownerId,e.account,e.currency,e.amount_cents,refType,refId,e.account==='receivable'?availableOn||null:null,memo||null);db.exec('COMMIT')}
  catch(err){db.exec('ROLLBACK');throw err}
 }
 const saldoConta=(ownerId,conta)=>db.prepare('SELECT COALESCE(SUM(amount_cents),0) s FROM ledger_entries WHERE owner_id=? AND account=?').get(ownerId,conta).s;
 // Venda paga: vira recebível futuro (liquidação simulada em D+30).
 function vendaPaga(ownerId,orderId,liquidoCents){
  if(!Number.isSafeInteger(liquidoCents)||liquidoCents<=0)return;
  if(db.prepare("SELECT 1 FROM ledger_entries WHERE ref_type='order' AND ref_id=? AND account='receivable'").get(orderId))return; // idempotente
  const d30=db.prepare("SELECT datetime('now','+30 days') d").get().d;
  post(ownerId,'order',orderId,'Venda paga (líquido)',[{account:'receivable',currency:'BRL',amount_cents:liquidoCents},{account:'clearing',currency:'BRL',amount_cents:-liquidoCents}],d30);
 }
 // Liquida os recebíveis vencidos, pedido a pedido: nenhum centavo se perde na soma.
 function liquidar(ownerId){
  const rows=db.prepare("SELECT id,amount_cents FROM ledger_entries WHERE owner_id=? AND account='receivable' AND amount_cents>0 AND settled_at IS NULL AND available_on<=datetime('now')").all(ownerId);
  let feitos=0;
  for(const r of rows){db.exec('BEGIN IMMEDIATE');try{
   const u=db.prepare("UPDATE ledger_entries SET settled_at=datetime('now') WHERE id=? AND settled_at IS NULL").run(r.id);
   if(!u.changes){db.exec('ROLLBACK');continue}
   db.prepare("INSERT INTO ledger_entries(id,owner_id,account,currency,amount_cents,ref_type,ref_id,memo) VALUES(?,?,'receivable','BRL',?,?,?,'Liquidação de recebível')").run(uid(),ownerId,-r.amount_cents,'settlement',r.id);
   db.prepare("INSERT INTO ledger_entries(id,owner_id,account,currency,amount_cents,ref_type,ref_id,memo) VALUES(?,?,'available','BRL',?,?,?,'Liquidação de recebível')").run(uid(),ownerId,r.amount_cents,'settlement',r.id);
   db.exec('COMMIT');feitos++}catch(err){db.exec('ROLLBACK');throw err}}
  return feitos;
 }
 function reembolso(ownerId,orderId,amountCents){
  post(ownerId,'refund',orderId,'Reembolso (lançamentos compensatórios)',[{account:'available',currency:'BRL',amount_cents:-amountCents},{account:'clearing',currency:'BRL',amount_cents:amountCents}]);
 }
 const MIN=1000; // R$ 10,00
 function saldo(ownerId){
  const vendas=db.prepare("SELECT COUNT(*) qty,COALESCE(SUM(o.amount_cents),0) bruto,COALESCE(SUM(o.producer_net_cents),0) liquido FROM orders o JOIN products p ON p.id=o.product_id WHERE p.owner_id=? AND o.status='paid'").get(ownerId);
  const sacado=db.prepare('SELECT COALESCE(SUM(amount_cents),0) s FROM withdrawals WHERE owner_id=?').get(ownerId).s;
  return {vendas_pagas:vendas.qty,bruto_cents:vendas.bruto,liquido_cents:vendas.liquido,sacado_cents:sacado,disponivel_cents:vendas.liquido-sacado};
 }
 const fn=async function financeiro(req,res,path,me){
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
   // Espelho no ledger: reserva e baixa em transações próprias. Se o ledger ainda
   // não tem lastro (vendas anteriores ao B7), o saque segue pelo saldo legado.
   if(saldoConta(me.id,'available')>=amount){try{
    post(me.id,'withdrawal',id,'Reserva para saque',[{account:'available',currency:'BRL',amount_cents:-amount},{account:'reserved',currency:'BRL',amount_cents:amount}]);
    post(me.id,'withdrawal',id,'Saque concluído (simulado)',[{account:'reserved',currency:'BRL',amount_cents:-amount},{account:'withdrawn',currency:'BRL',amount_cents:amount}]);
   }catch(e){console.info('[ledger] saque sem espelho: '+e.message)}}
   return json(res,201,{id,amount_cents:amount,status:'simulado',aviso:'SIMULAÇÃO: nenhuma transferência foi feita. Saque real depende de conta bancária validada e PSP ativo.'});
  }
  if(path==='/api/painel/financeiro/ledger'&&m==='GET'){
   try{liquidar(me.id)}catch(e){console.info('[ledger] liquidação automática falhou: '+e.message)}
   const entradas=db.prepare('SELECT account,currency,amount_cents,ref_type,ref_id,available_on,settled_at,memo,created_at FROM ledger_entries WHERE owner_id=? ORDER BY created_at DESC,rowid DESC LIMIT 200').all(me.id);
   const fechamento=db.prepare('SELECT currency,COALESCE(SUM(amount_cents),0) s FROM ledger_entries WHERE owner_id=? GROUP BY currency').all(me.id);
   return json(res,200,{contas:{recebivel_cents:saldoConta(me.id,'receivable'),disponivel_cents:saldoConta(me.id,'available'),reservado_cents:saldoConta(me.id,'reserved'),sacado_cents:saldoConta(me.id,'withdrawn'),externo_cents:saldoConta(me.id,'clearing')},fecha_em_zero:fechamento.every(f=>f.s===0),entradas,aviso:'Ledger simulado: cobre vendas pagas a partir da ativação; o saldo da tela principal ainda vem dos pedidos.'});
  }
  return json(res,404,{error:'Rota não encontrada'});
 };
 fn.vendaPaga=vendaPaga;fn.liquidar=liquidar;fn.reembolso=reembolso;fn.saldoConta=saldoConta;fn.post=post;return fn;
}
