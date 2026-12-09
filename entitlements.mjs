import {randomBytes} from 'node:crypto';

// Nunca exponha applyVerifiedPayment diretamente como uma rota HTTP.
// A integração do PSP deve validar assinatura, origem, valor, moeda e estado
// da cobrança com o provedor ANTES de chamar esta função.
export function setupEntitlements(db){
 try{db.exec('ALTER TABLE products ADD COLUMN duration_days INTEGER')}catch{}
 db.exec('CREATE TABLE IF NOT EXISTS product_courses(product_id TEXT NOT NULL REFERENCES products(id),course_id TEXT NOT NULL REFERENCES courses(id),PRIMARY KEY(product_id,course_id))');
 db.exec('CREATE TABLE IF NOT EXISTS offer_courses(offer_id TEXT NOT NULL,course_id TEXT NOT NULL,PRIMARY KEY(offer_id,course_id))');
 db.exec('CREATE TABLE IF NOT EXISTS payment_events(provider TEXT NOT NULL,event_id TEXT NOT NULL,order_id TEXT NOT NULL REFERENCES orders(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(provider,event_id))');
 db.exec('CREATE TABLE IF NOT EXISTS enrollment_grants(course_id TEXT NOT NULL REFERENCES courses(id),user_id TEXT NOT NULL REFERENCES users(id),source TEXT NOT NULL,source_id TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(course_id,user_id,source,source_id))');

 function cursosDoPedido(order){
  if(order.offer_id){const oc=db.prepare('SELECT course_id FROM offer_courses WHERE offer_id=?').all(order.offer_id);if(oc.length)return oc}
  return db.prepare('SELECT course_id FROM product_courses WHERE product_id=?').all(order.product_id)
 }
 // Concede ou renova o acesso conforme a duração do produto: sem duração
 // definida o acesso é vitalício; com duração, a renovação soma ao prazo restante.
 let colOk=false;
 function concederAcesso(courseId,userId,productId){
  if(!colOk){try{db.exec('ALTER TABLE enrollments ADD COLUMN expires_at TEXT')}catch{}colOk=true}
  db.prepare('INSERT OR IGNORE INTO enrollments(course_id,user_id) VALUES(?,?)').run(courseId,userId);
  const dur=productId?db.prepare('SELECT duration_days FROM products WHERE id=?').get(productId)?.duration_days:null;
  if(dur){
   const cur=db.prepare('SELECT expires_at FROM enrollments WHERE course_id=? AND user_id=?').get(courseId,userId);
   let base=new Date();
   if(cur?.expires_at){const fim=new Date(cur.expires_at.replace(' ','T')+'Z');if(fim>base)base=fim}
   const exp=new Date(base.getTime()+dur*86400000).toISOString().slice(0,19).replace('T',' ');
   db.prepare('UPDATE enrollments SET expires_at=? WHERE course_id=? AND user_id=?').run(exp,courseId,userId);
  }else{
   db.prepare('UPDATE enrollments SET expires_at=NULL WHERE course_id=? AND user_id=?').run(courseId,userId);
  }
 }
 // Chamável apenas após verificação autoritativa do pagamento.
 function applyVerifiedPayment({provider,eventId,orderId,amountCents,currency,paymentReference}){
  if(!provider||!eventId||!orderId||!paymentReference)throw Error('Evento incompleto');
  if(currency!=='BRL'||!Number.isSafeInteger(amountCents)||amountCents<=0)throw Error('Moeda ou valor inválido');
  db.exec('BEGIN IMMEDIATE');
  try{
   const existing=db.prepare('SELECT 1 FROM payment_events WHERE provider=? AND event_id=?').get(provider,eventId);
   if(existing){db.exec('COMMIT');return {duplicate:true,granted:0};}
   const order=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
   if(!order||order.status!=='pending_provider'||order.amount_cents!==amountCents)throw Error('Pedido não corresponde ao pagamento');
   // Não permitir que pedidos de demonstração sejam convertidos em pagos.
   const buyer=db.prepare('SELECT id FROM users WHERE email=?').get(order.buyer_email);
   db.prepare('INSERT INTO payment_events(provider,event_id,order_id) VALUES(?,?,?)').run(provider,eventId,orderId);
   db.prepare("UPDATE orders SET status='paid' WHERE id=? AND status='pending_provider'").run(orderId);
   let granted=0;
   if(buyer){
    const courses=cursosDoPedido(order);
    for(const row of courses){
     concederAcesso(row.course_id,buyer.id,order.product_id);
     const r=db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(row.course_id,buyer.id,'payment',orderId);
     granted+=Number(r.changes);
    }
   }
   db.exec('COMMIT');
   return {duplicate:false,granted,buyerRegistered:!!buyer};
  }catch(err){db.exec('ROLLBACK');throw err;}
 }
 // Se o comprador ainda não tinha conta quando pagou, concede o acesso
 // ao criar a conta com o mesmo e-mail. Produção exige verificação do e-mail.
 function provisionPaidEntitlementsForUser(userId){
  const user=db.prepare('SELECT id,email FROM users WHERE id=?').get(userId);
  if(!user)return 0;
  db.exec('BEGIN IMMEDIATE');
  try{
   let granted=0;
   const rows=db.prepare("SELECT * FROM orders WHERE buyer_email=? AND status='paid'").all(user.email);
   for(const order of rows){
    for(const row of cursosDoPedido(order)){
     concederAcesso(row.course_id,userId,order.product_id);
     const r=db.prepare('INSERT OR IGNORE INTO enrollment_grants(course_id,user_id,source,source_id) VALUES(?,?,?,?)').run(row.course_id,userId,'payment',order.id);
     granted+=Number(r.changes);
    }
   }
   db.exec('COMMIT');return granted;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 return {applyVerifiedPayment,provisionPaidEntitlementsForUser};
}
