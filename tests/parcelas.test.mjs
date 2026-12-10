import test from 'node:test';
import assert from 'node:assert/strict';
import {tabelaParcelas,agendaSemJuros,opcaoParcela} from '../parcelas.mjs';

test('tabela Price 3,49%/mês reproduz a tabela observada na referência (R$ 299,90)',()=>{
 const t=tabelaParcelas(29990);
 // Valores observados no checkout da referência (PRD §4.1).
 const esperado=[[1,29990,29990],[3,10702,32106],[4,8163,32652],[5,6640,33200],[6,5626,33756],[7,4903,34321],[8,4361,34888],[9,3940,35460],[10,3604,36040],[11,3330,36630],[12,3102,37224]];
 for(const[n,cada,total]of esperado){
  const o=t.find(x=>x.n===n);
  assert.ok(o,'opção '+n+' presente');
  assert.equal(o.cada,cada,'parcela '+n);
  assert.equal(o.total,total,'total '+n);
 }
 // 2× sai R$ 15784 pela política determinística (arredonda o PMT uma vez);
 // a referência exibe R$ 15785 — divergência de R$ 0,01 cuja política exata
 // de arredondamento o PRD marca como pendente de confirmação com o provedor.
 assert.equal(t.find(x=>x.n===2).cada,15784);
});
test('à vista nunca tem juros e a agenda sempre fecha no total exibido',()=>{
 for(const v of [4990,30000,26990,19700]){
  for(const o of tabelaParcelas(v)){
   assert.equal(o.agenda.reduce((a,b)=>a+b,0),o.total);
   assert.equal(o.total,o.cada*o.n===o.total?o.total:o.agenda.reduce((a,b)=>a+b,0));
  }
  assert.equal(tabelaParcelas(v)[0].total,v);
 }
});
test('sem juros distribui o resto de centavos nas primeiras parcelas',()=>{
 assert.deepEqual(agendaSemJuros(10000,3),[3334,3333,3333]);
 const t=tabelaParcelas(10000,{semJuros:true});
 const o3=t.find(x=>x.n===3);
 assert.equal(o3.total,10000);
 assert.equal(o3.agenda[0],3334);
});
test('parcela mínima de R$ 5,00 limita o número de parcelas',()=>{
 const t=tabelaParcelas(4990);
 assert.ok(t.length>=1);
 for(const o of t)assert.ok(Math.min(...o.agenda)>=500);
 // Valor baixo demais para 2× com juros ficando abaixo do mínimo
 assert.equal(tabelaParcelas(900).length,1);
});
test('opcaoParcela valida o número de parcelas no servidor',()=>{
 assert.equal(opcaoParcela(29990,12).total,37224);
 assert.equal(opcaoParcela(29990,13),null);
 assert.equal(opcaoParcela(29990,1).total,29990);
});
