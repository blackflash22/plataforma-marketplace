# Integração Asaas — primeira versão Sandbox

Documentação oficial:
- https://docs.asaas.com/docs/sandbox
- https://docs.asaas.com/reference/criar-novo-cliente
- https://docs.asaas.com/reference/criar-nova-cobranca
- https://docs.asaas.com/reference/recuperar-uma-unica-cobranca
- https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook
- https://docs.asaas.com/docs/split-de-pagamentos

## Configuração

1. Crie uma conta **Asaas Sandbox**, separada da produção, e habilite split de pagamento na conta.
2. Obtenha as credenciais de **teste** e configure o webhook com um token de autenticação exclusivo.
3. Copie `.env.example` para `.env` e configure as variáveis **localmente**. O arquivo `.env` está no `.gitignore`.
4. Inicie o servidor usando:
   `node --env-file=.env server.mjs`
5. Entre em `http://localhost:3000/payments.html` e configure os `walletId` de **Sandbox** de cada produtor e afiliado. O vendedor deve usar conta distinta da conta que emite a cobrança.
6. Entre na conta compradora e envie uma compra de teste, usando CPF/CNPJ de teste e produto cadastrado.
7. Publique um endpoint HTTPS de testes, com restrições adequadas, para receber `POST /api/webhooks/asaas/sandbox`. Configure exatamente esse endereço e o authToken no painel do Asaas Sandbox. O servidor atualmente escuta só `127.0.0.1`, portanto o Asaas não consegue atingir o webhook sem um encaminhamento HTTPS autorizado.
8. Confirme o pagamento somente via simulação no Asaas Sandbox. A rota busca a cobrança de volta no Asaas e compara ID, status, valor e referência antes de conceder matrícula ao comprador que já está registrado.

## Segurança e limitações

- **Nunca usar chaves de produção**. A URL está travada em `https://api-sandbox.asaas.com/v3` e só funciona quando `ASAAS_MODE=sandbox`.
- Nenhum valor de cartão é coletado pelo projeto: a cobrança abre pela fatura hospedada no Asaas.
- Produtor e afiliado têm carteiras independentes; a API recusa tentativa sem carteira de teste para os participantes.
- As taxas da plataforma (8%) são demonstrativas e **não incluem taxas do provedor**. Split em valores fixos precisa cobrir tarifas efetivas e obedecer aos limites do Asaas. Em produção, os valores devem ser calculados conforme a conciliação de taxas e configuração comercial.
- O usuário comprador atualmente deve estar logado para gerar a cobrança. E-mail não verificado e conta sem KYC são pendências de produção.
- A criação de cliente e cobrança pode resultar em operações remotas parcialmente concluídas; em caso de timeout, conciliar pelo `externalReference` antes de tentar de novo.
- Eventos de estorno, chargeback e suspensão de matrículas ainda não são tratados. Não habilitar uso público antes de implementar revogação de direitos, conciliação financeira, proteção CSRF, rate limit, logging seguro e política de dados sensíveis.
- O código local executa a consulta autoritativa antes de conceder acesso e rejeita webhooks com token inválido. O webhook **não assina HMAC** porque a documentação Asaas para este fluxo utiliza o cabeçalho `asaas-access-token` configurado no webhook.
- `npm test` executa um teste da API com provedor simulado, incluindo credencial ausente, token incorreto, pagamento pendente, valor divergente, pagamento validado e evento duplicado.
- A integração foi testada contra respostas simuladas, **não contra uma conta Sandbox real**, pois não há credenciais de teste configuradas.
