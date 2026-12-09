# Kiwify x plataforma-marketplace

Levantamento feito em modo leitura na conta da vendedora Andreia Macena (autorizado por ela). Dados de alunos, vendas e financeiro não foram copiados.

## Conteúdo replicado
- 4 produtos (o produto de teste "apagar" ficou de fora): descrição, preço, imagem e ofertas.
- 2 cursos (Anual e Mensal, idênticos): 33 módulos e 54 aulas. 34 aulas com vídeo do YouTube, 1 vídeo hospedado na Kiwify (baixado e recomprimido), aulas de texto.
- Cupom TROPAVKT (15%, inativo, como na Kiwify).

## Fora, por decisão
- Alunos (9 no Anual, 3 no Mensal), vendas, assinaturas ativas, financeiro e dados bancários.
- PDF do cardápio (15 MB): migração descartada pelo Ronaldo em 08/12.

## Pendente
- Produto principal sem curso ligado.

## Funcionalidades
| Função na Kiwify | Estado aqui |
|---|---|
| Produto: nome, descrição, imagem, preço, ofertas | feito; imagem por oferta feito |
| Textos do checkout (título, mensagem, botão, obrigado) | feito |
| Categoria e idioma dos e-mails | feito (por produto; envios simulados registrados no painel, sem envio real) |
| Pagamento: cartão, boleto, Pix, parcelamento 12x, 2 cartões, Apple Pay | falta (depende de credenciais de PSP; fluxo Asaas sandbox preparado) |
| Checkout com campos extras, versões de checkout | parcial: checkout único com componentes configuráveis (garantia, contagem, selo, depoimentos, FAQ, cor); sem campos extras nem múltiplas versões |
| Página de obrigado e upsell 1 clique, order bump (até 5) | feito (obrigado com upsell de 1 clique e dados de suporte) |
| Cupons | feito (aplicado no checkout) |
| Pixels (Facebook, Google, TikTok e outros) | feito (8 provedores, dispara InitiateCheckout e Purchase na página de obrigado) |
| Recuperação de vendas (carrinho, recusado, Pix não pago) | parcial: sessões de checkout, abandono em 30 min e e-mail recuperador simulado; recusado/Pix não pago dependem de PSP |
| Afiliados: links, comissão | feito (aprovação, comissão por oferta e relatório) |
| Co-produção | feito |
| Link de checkout por oferta | feito (?checkout=slug&offer=id pré-seleciona o plano) |
| Vendas, assinaturas, financeiro, relatórios | feito; financeiro com saldo e saque simulado (sem transferência real) |
| Webhooks, API | feito (webhooks com entregas simuladas por segurança anti-SSRF; API read-only com chaves) |
| Área de membros: cursos, módulos, aulas, progresso | feito |
| Aluno com login separado, grupos, liberação por plano | feito (login próprio, grupos de alunos, liberação por oferta) |
| Comentários, termos de uso, Tutor IA, marca d'água, e-mail de suporte | parcial: comentários, termos, marca d'água e e-mail de suporte feitos; Tutor IA falta (depende de serviço de IA pago) |
| Colaboradores (convites e papéis) | feito (admin, financeiro, suporte; acesso read-only por papel) |

## Decisões de segurança tomadas durante a paridade
- Entregas de webhook registradas como simuladas (sem POST externo) para não abrir SSRF; ativação real exige allowlist de domínios.
- Saque registrado como simulado; transferência real exige conta bancária validada e PSP ativo.
- E-mails (compra, recuperação, upsell) registrados no painel, sem envio real.
- Tutor IA deixado de fora por depender de serviço pago.
