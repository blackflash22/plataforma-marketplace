import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupFinanceiro} from '../financeiro.mjs';

function base(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY);CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT);CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,amount_cents INTEGER,producer_net_cents INTEGER,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
 const uid=()=>Math.random().toString(36).slice(2,14);
 const f=setupFinanceiro(db,{uid,json:()=>{},body:async()=>({}),limit:()=>false});
 return {db,f};
}
const fechaZero=(db,owner)=>db.prepare('SELECT COALESCE(SUM(amount_cents),0) s FROM ledger_entries WHERE owner_id=?').get(owner).s===0;

test('ledger: fechamento em zero por moeda e o caso do centavo (5.202 = 1.561 + 3.641)',()=>{
 const {db,f}=base();
 f.vendaPaga('u1','o1',1561);
 f.vendaPaga('u1','o2',3641);
 assert.ok(fechaZero(db,'u1'));
 assert.equal(f.saldoConta('u1','receivable'),5202);
 assert.equal(f.saldoConta('u1','available'),0);
 // Recebíveis vencem (simulação) e liquidam pedido a pedido
 db.prepare("UPDATE ledger_entries SET available_on='2020-01-01 00:00:00' WHERE account='receivable'").run();
 assert.equal(f.liquidar('u1'),2);
 assert.equal(f.saldoConta('u1','receivable'),0);
 assert.equal(f.saldoConta('u1','available'),5202); // 1561 + 3641 exatos
 assert.ok(fechaZero(db,'u1'));
 // Idempotência: venda repetida e segunda liquidação não duplicam
 f.vendaPaga('u1','o1',1561);
 assert.equal(f.liquidar('u1'),0);
 assert.equal(f.saldoConta('u1','available'),5202);
});
test('ledger: reembolso lança compensatórios e mantém o zero',()=>{
 const {db,f}=base();
 f.vendaPaga('u1','o1',5202);
 db.prepare("UPDATE ledger_entries SET available_on='2020-01-01 00:00:00' WHERE account='receivable'").run();
 f.liquidar('u1');
 f.reembolso('u1','o1',5202);
 assert.equal(f.saldoConta('u1','available'),0);
 assert.equal(f.saldoConta('u1','clearing'),0);
 assert.ok(fechaZero(db,'u1'));
 // Reembolso parcial maior que o disponível pode deixar o produtor devendo (dívida explícita)
 f.reembolso('u1','o3',1000);
 assert.equal(f.saldoConta('u1','available'),-1000);
 assert.ok(fechaZero(db,'u1'));
});
test('ledger: evento desbalanceado é rejeitado',()=>{
 const {f}=base();
 assert.throws(()=>f.post('u1','x','x','torto',[{account:'available',currency:'BRL',amount_cents:100}]),/fecha em zero/);
 assert.throws(()=>f.post('u1','x','x','moeda errada',[{account:'available',currency:'USD',amount_cents:100},{account:'clearing',currency:'USD',amount_cents:-100}]),/Lançamento inválido/);
});
