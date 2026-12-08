// Dados de exemplo para a demonstração (produtores sem login, senha aleatória).
export function seedDemo(db,{uid,hash}){
 if(db.prepare('SELECT COUNT(*) n FROM products').get().n>0)return;
 const produtores=[['Marina Costa','marina.demo@exemplo.com.br'],['Rafael Lima','rafael.demo@exemplo.com.br'],['Camila Duarte','camila.demo@exemplo.com.br']];
 const ids=produtores.map(([name,mail])=>{const id=uid();db.prepare('INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)').run(id,name,mail,hash(uid()+uid()));return id});
 const produtos=[
  [0,'Marketing Digital do Zero','Aprenda a vender online: funil, tráfego pago e copy, em aulas curtas e práticas.','marketing-digital-do-zero',29700,40],
  [0,'Copywriting que Converte','Escreva páginas de venda e e-mails que geram resposta. Inclui modelos prontos.','copywriting-que-converte',19700,35],
  [1,'Excel para Negócios','Planilhas, tabelas dinâmicas e dashboards para quem empreende.','excel-para-negocios',14700,30],
  [1,'Fotografia com Celular','Composição, luz e edição para fotos profissionais só com o celular.','fotografia-com-celular',9700,50],
  [2,'Meditação e Foco','Programa de 21 dias para reduzir a ansiedade e melhorar a concentração.','meditacao-e-foco',12700,45],
  [2,'Confeitaria Lucrativa','Do bolo no pote à venda recorrente: receitas, custos e precificação.','confeitaria-lucrativa',24700,40]];
 for(const [o,t,d,s,p,a] of produtos)db.prepare('INSERT INTO products(id,owner_id,title,description,slug,price_cents,affiliate_pct) VALUES(?,?,?,?,?,?,?)').run(uid(),ids[o],t,d,s,p,a);
}
