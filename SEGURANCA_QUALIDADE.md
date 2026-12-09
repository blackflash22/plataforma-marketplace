# Relatório de segurança & qualidade — plataforma-marketplace (08/12/2026)

Auditoria técnica pedida pelo Ronaldo: auth/sessões, hashing, uploads, SQLi/XSS, exposição de dados, headers e pagamentos. Cada achado traz estado e recomendação.

## Crítico
1. **Cookie `st` carrega o hash da senha.** Para sobreviver ao SQLite efêmero (redeploys na Railway/Vercel), o cookie assinado `st` embute `password_hash` e recria usuário+sessão no boot. O hash (scrypt) é forte, mas viajar no cookie o expõe a logs e amplia o alvo de força bruta offline.
   - Correção recomendada: volume persistente na Railway para o SQLite (usuários/sessões sobrevivem ao redeploy) e remoção do `ph` do cookie. Alternativa menor: cookie restaura só a sessão e exige novo login se o usuário não existir mais. **Decisão do Ronaldo** (mexe no fluxo de login de todo mundo).
2. **Recuperação de senha travada em produção.** `reset-password` responde 503 até haver e-mail transacional. Hoje quem esquece a senha não recupera. Depende de serviço de e-mail (sem custo até agora).

## Importante
3. **Rate-limit em memória.** Buckets por IP vivem no processo: reinício zera e múltiplas instâncias não compartilham. Suficiente em instância única; insuficiente se escalar.
4. **Vercel é stateless de verdade.** O espelho Vercel recria o SQLite a cada cold start: lá nada persiste (vitrine e leituras funcionam; gravações se perdem). Vale como vitrine/demo, nunca como backend. Railway é o ambiente real.
5. **Entregas de webhook simuladas de propósito.** POST externo abriria SSRF. Para ativar: HTTPS obrigatório + allowlist de domínios + timeout curto + assinatura HMAC do payload.
6. **Saque simulado de propósito.** Transferência real exige conta bancária validada (com verificação de propriedade) e PSP ativo. Não coletar dado bancário antes disso.

## OK verificado
- Hashing de senha: scrypt com sal aleatório e comparação timing-safe.
- Sessões: token aleatório de 256 bits, cookie HttpOnly/SameSite=Lax/Secure em produção, hash do token no banco, revogação e listagem de sessões no painel.
- SQL: todas as queries parametrizadas (better-sqlite3/node:sqlite), sem concatenação de valores.
- XSS: renderização escapada (esc()) nos frontends; CSP restritiva nos arquivos estáticos; frame-ancestors 'none'; HSTS em produção.
- CSRF/origem: verificação same-origin em todas as rotas de escrita.
- Uploads: validação de tipo/tamanho e caminho local servido com nosniff.
- Acesso: checagem de dono (owner) em todas as rotas do painel; aluno só vê curso matriculado; concessão de acesso somente por pagamento verificado (pedido demo nunca libera).
- Pagamentos: nenhum pagamento real processado; fluxo Asaas em sandbox, sem credenciais; applyVerifiedPayment exige verificação do provedor e idempotência por evento.
- LGPD: dados de alunos/vendas/financeiro da Kiwify não migrados (decisão mantida).
- Testes: 30/30 (suíte node:test com SQLite em memória), incluindo segurança, entitlements e os módulos novos.

## Qualidade / UX (observações)
- Painel cobre a fila de paridade inteira; partes de grupos/oferta-cursos usam prompts simples — candidato a polimento visual.
- Tutor IA e pagamentos ao vivo são os dois únicos blocos da Kiwify fora de alcance sem serviço pago/credenciais.
