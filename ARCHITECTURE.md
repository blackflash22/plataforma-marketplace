# Próxima fase — pagamentos e vídeos em produção

## Estado atual (MVP local)
- Produtos podem ser vinculados a um ou mais cursos com verificação de proprietário.
- Área do aluno: exige sessão e matrícula; vídeos são entregues por rota autenticada com suporte a Range.
- O produtor pode liberar matrícula de **demonstração** para conta já cadastrada.
- Compras de demonstração não liberam cursos.
- Há uma função interna `applyVerifiedPayment()` que aplica evento de pagamento **previamente verificado**, com verificação de moeda BRL, total, estado do pedido e idempotência por evento.
- **Não há gateway real, cobranças em produção, webhook publicado, transcodificação ou armazenamento em nuvem**.

## Fluxo de pagamento futuro (ainda não ligado)
1. Registrar pedido pendente com comprador identificado, valor em centavos, moeda, produto, preço congelado e referência imutável.
2. Criar cobrança real em provedor com capacidade de split e KYC de recebedores. Nunca usar cartão diretamente no backend.
3. Receber webhook do provedor com verificação da assinatura sobre bytes originais, janela contra replay e origem autenticada, quando documentada pelo PSP.
4. Consultar a cobrança por API do provedor e comparar valor, moeda, identificador do pedido e status aprovado. Só então chamar `applyVerifiedPayment()` internamente.
5. Gravar evento uma vez e conceder matrícula. Para comprador ainda não cadastrado, enviar convite transacional; exigir **verificação de propriedade do e-mail** antes de provisionar matrícula via `provisionPaidEntitlementsForUser()`.
6. Processar reembolsos/chargebacks e revogar direitos quando aplicável, considerando outras fontes de acesso. Implantar ledger financeiro e conciliação.
7. **Nunca** transformar `demo_approved` em `paid` e nunca conceder acesso a partir de payload de frontend ou webhook não autenticado.

## Armazenamento e streaming na nuvem — arquitetura prevista
- Armazenamento privado em bucket S3 compatível, acesso somente por credenciais de backend (sem ACL pública).
- Upload multipart com URLs de upload de curta duração, escopo por produtor e limites de arquivo/cota; varredura e validação de mídia no backend.
- Fila de tarefas para FFmpeg: transcodificação do vídeo para perfis adaptativos de resolução/bitrate e HLS; poster e miniatura.
- Publicação de playlist e segmentos pelo CDN com autorização curta por sessão e matrícula; URLs/cookies assinados, origin protegido e política de expiração.
- Metadados de vídeo e status do job em PostgreSQL; jobs idempotentes, retries, observabilidade, faturamento e quotas por produtor.
- Backup, retenção, remoção e conformidade com LGPD; custos por armazenamento, processamento e tráfego monitorados.
- Planejar migration job para arquivos existentes de `data/videos`, sem apagar os originais até validação de checksum.
- A API atual usa disco local e streaming Node; **não é serviço CDN, não gera HLS e não suporta grandes uploads resilientes**.

## Antes do lançamento
Escolher provedor de pagamento e PSP compatível com marketplace/split, hospedagem, storage, região, CDN e estratégia de cobrança por GB. Obter credenciais de sandbox por variáveis de ambiente, não por código ou chat. Habilitar verificação de e-mail, CSRF, rate limit, antifraude, limites por produtor, auditoria, testes de carga, observabilidade e suporte a reembolso.
