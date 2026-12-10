// Parcelamento no checkout: tabela Price com acréscimo de 3,49% ao mês (paridade Kiwify),
// parcela mínima de R$ 5,00 e distribuição determinística dos centavos de resto.
// Nenhuma cobrança real: os valores alimentam a cotação exibida e o registro do pedido.
export const TAXA_MES=0.0349;
export const MIN_PARCELA=500; // centavos
export const MAX_PARCELAS=12;

// Sem juros: divide igual e distribui o resto de centavos nas primeiras parcelas.
// Ex.: 10000 em 3 = [3334,3333,3333].
export function agendaSemJuros(amountCents,n){
 const base=Math.floor(amountCents/n),resto=amountCents-base*n;
 return Array.from({length:n},(_,i)=>base+(i<resto?1:0));
}

// Com juros (padrão Kiwify): PMT = P*r/(1-(1+r)^-n), arredondado uma vez;
// todas as parcelas iguais e o total é a soma exata da agenda.
export function agendaComJuros(amountCents,n,taxaMes=TAXA_MES){
 const cada=Math.round(amountCents*taxaMes/(1-Math.pow(1+taxaMes,-n)));
 return Array(n).fill(cada);
}

// Tabela de opções para um valor em centavos. n=1 é à vista, sem juros.
// Para quando a parcela cairia abaixo do mínimo.
export function tabelaParcelas(amountCents,{maxN=MAX_PARCELAS,taxaMes=TAXA_MES,minParcela=MIN_PARCELA,semJuros=false}={}){
 if(!Number.isInteger(amountCents)||amountCents<100)return [];
 const out=[{n:1,cada:amountCents,total:amountCents,agenda:[amountCents]}];
 for(let n=2;n<=maxN;n++){
  const agenda=semJuros?agendaSemJuros(amountCents,n):agendaComJuros(amountCents,n,taxaMes);
  const menor=Math.min(...agenda);
  if(menor<minParcela)break;
  out.push({n,cada:agenda[n-1],total:agenda.reduce((a,b)=>a+b,0),agenda});
 }
 return out;
}

// Opção única validada no servidor (o pedido nunca confia no cliente).
export function opcaoParcela(amountCents,n,opts={}){
 const t=tabelaParcelas(amountCents,opts);
 return t.find(o=>o.n===n)||null;
}
