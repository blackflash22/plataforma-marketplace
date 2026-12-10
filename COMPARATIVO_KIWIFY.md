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
| Checkout com campos extras, versões de checkout | feito: componentes configuráveis (garantia, contagem, selo, depoimentos, FAQ, cor) e versões nomeadas de checkout com publicação validada (10/12); campos extras seguem fora |
| Página de obrigado e upsell 1 clique, order bump (até 5) | feito (obrigado com upsell de 1 clique e dados de suporte) |
| Cupons | feito (aplicado no checkout) |
| Pixels (Facebook, Google, TikTok e outros) | feito (8 provedores, dispara InitiateCheckout e Purchase na página de obrigado) |
| Recuperação de vendas (carrinho, recusado, Pix não pago) | feito no modo simulado (10/12): fila de jobs com dedupe por efeito/destinatário, cancelamento após aprovação, autorização de contato e retentativa com espera crescente; recusado/Pix não pago dependem de PSP |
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

## Atualizações de 10/12 (leva B, aprovada pelo Ronaldo)
- Checkout: parcelamento em até 12× exibido com acréscimo configurável, cupons com validade/limite, até 5 order bumps e funil upsell/downsell pós-compra.
- Versões de checkout: salvar, nomear, pré-visualizar e publicar versões; publicação só avança com componentes válidos e preserva a última versão boa.
- Acessos (grants): matrícula nunca é apagada — estados ativo/carência/cancelado/revogado/bloqueado com motivo e histórico; painel de grants e ficha do aluno.
- Financeiro: ledger de partidas dobradas (recebível D+30, disponível, reservado, sacado), fechamento em zero por moeda, reembolso compensatório; sem backfill das vendas antigas (aguardando OK).
- Robustez: idempotência no pedido demo (Idempotency-Key), outbox de webhooks com dedupe e inbox de eventos de pagamento com payload.
- Membros: liberação/expiração de módulo por data civil no fuso do curso; certificado versionado com código persistente e verificação pública sem login; moderação de comentários (desligada por padrão).
- UI: skeleton de carregamento, erro com tentar de novo, busca sem resultado com limpar filtro, nomes acessíveis e aria-live.
