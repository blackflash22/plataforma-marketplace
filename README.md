# Plataforma — Marketplace de infoprodutos (MVP)

MVP local com Node.js 26, SQLite e interface web sem dependências. Multi-produtores, catálogo, links de afiliados, checkout **simulado**, extrato de vendas/comissões e **estúdio de cursos com módulos, aulas, upload e streaming de vídeo autenticado**.

## Executar

```bash
npm start
```

Abrir http://localhost:3000. Crie uma conta de produtor e cadastre produtos. Para simular compras, use o link de checkout e confirme o pedido **de demonstração**. O estúdio de cursos fica em http://localhost:3000/courses.html (login obrigatório). Crie curso → módulo → aula → envie MP4 ou WebM até 250 MB. Vídeos são guardados em `data/videos` e entregues via streaming autenticado com suporte a `Range`.

## Limitações de segurança e produção

- **Não aceita pagamentos reais.** Checkout gera pedido fictício e liquidação simulada, sem integração com PSP. Matrículas não são liberadas por compras simuladas.
- **Vídeos em estágio MVP local.** O upload aceita MP4/WebM declarados pelo navegador, até 250 MB; é necessário implementar validação real de arquivos, transcodificação, armazenamento privado na nuvem, backups, limites por conta e entrega por CDN antes da produção.
- Antes de publicar: gateway marketplace homologado com split, KYC de produtores/afiliados, LGPD, antifraude, controles fiscais, política de reembolso, e-mails transacionais, 2FA, auditoria, observabilidade, testes de penetração, rate limiting, HTTPS e gestão de segredos.
- Os percentuais exibidos são **configurações de demonstração** (plataforma 8%, afiliado configurável), não as taxas da Kiwify.
- O banco em `data/marketplace.db` é criado automaticamente. Não comitar este arquivo.

## Endpoints

`POST /api/register`, `POST /api/login`, `POST /api/logout`, `GET /api/me`, `GET /api/dashboard`, `GET/POST /api/products`, `GET /api/catalog`, `POST /api/affiliate-links`, `GET /api/affiliate-links`, `GET /api/checkout/:slug`, `POST /api/orders/demo`, `GET /api/orders`, `GET /api/health`.

## Cursos, matrículas e área do aluno

- Estúdio do produtor: http://localhost:3000/courses.html — criar cursos, módulos, aulas, upload de vídeo, vincular produtos e conceder acesso de demonstração a um aluno cadastrado.
- Área do aluno: http://localhost:3000/student.html — exibe apenas cursos com matrícula ativa e reproduz conteúdo protegido por autenticação.
- Produtos e cursos: `GET/POST /api/product-courses`. Somente o proprietário de ambos pode associá-los.
- Matrículas de teste: `POST /api/courses/grant-demo`; compras de demonstração **não** liberam acesso.
- A rotina interna de matrícula por pagamento verificado fica em `entitlements.mjs`; **não** há webhook ou gateway real configurado. O provisionamento por e-mail para compradores sem conta requer verificação de e-mail antes de ser conectado ao registro.
- Planejamento para storage S3 privado, HLS/FFmpeg, CDN e gateway disponível em `ARCHITECTURE.md`.
- Teste automatizado: `npm test`. Banco de produção continua SQLite local por enquanto.

## Próximos passos

Integração de um gateway de pagamento homologado com validação de webhook e split; autenticação com e-mail verificado; ledger financeiro; PostgreSQL; armazenamento privado na nuvem; transcodificação e streaming HLS por CDN; jobs assíncronos; testes de carga e segurança.

## Experiência de uso (revisão 28/11/2026)

A interface foi atualizada com identidade visual própria, inspirada nas convenções de navegação de plataformas de infoprodutos, sem copiar marca nem layouts exatos da Kiwify.

- Painel administrativo: barra lateral, indicadores e atalhos, catálogo com busca, marketplace com busca e filtros de vendas por status e termo.
- Aluno: `/student.html` com biblioteca pesquisável, outline de aulas, anterior/próxima, avanço no fim do vídeo e marcação de conclusão.
- **Progresso atual é apenas local, no navegador**: não é sincronizado entre celulares ou computadores e não garante que o usuário assistiu ao vídeo.
- Ajuda: `/help.html` com FAQ transparente, registro de sugestões autenticadas e histórico por usuário (SQLite); **não é central de suporte humano**.
- Pesquisa qualitativa com fontes, dores relatadas, prioridades e limites em `USER_RESEARCH_2026.md`. Os relatos públicos não foram contados estatisticamente e não representam prevalência.
- Rota de sugestões: `GET/POST /api/feedback`. Requer login e armazena localmente; não informar dados sensíveis.

As vendas, pagamentos, saques e reembolsos reais continuam desativados. O Asaas Sandbox permanece sem credenciais e não foi alterado nesta revisão.

## Progresso de aulas, gestão de alunos e relatórios — 28/11/2026

**Progresso sincronizado entre navegadores:** `GET /api/learning/progress?course_id=<id>` e `PUT /api/learning/progress` registram, no SQLite, `position_seconds`, `completed` e data de atualização por aluno e aula. A interface `/student.html` recupera a posição e salva periodicamente (~15 s), ao pausar, concluir ou marcar a aula. Exige matrícula ativa ou ser dono do curso. Não equivale a certificação de presença ou verificação de visualização integral.

**Gestão de alunos:** `/students.html` e `GET /api/learning/students` listam somente alunos matriculados nos cursos do produtor, incluindo nome, e-mail, aulas concluídas e progresso percentual. `DELETE /api/learning/students` revoga apenas matrícula sem concessão de pagamento; **não substitui** reembolso, cancelamento ou processo de revogação de venda real. Dados de alunos só são visíveis para o respectivo produtor. O relatório reflete matrículas e progresso no ambiente de testes.

**Relatórios detalhados:** `/reports.html` e `GET /api/reports/sales?from=YYYY-MM-DD&to=YYYY-MM-DD&status=demo_approved|pending_provider|paid|all` calculam os totais a partir dos pedidos dos próprios produtos, sem expor vendas de outro produtor. Exportação CSV ocorre no navegador, com mitigação de fórmulas maliciosas. O relatório retorna até 1.000 registros para evitar listagens sem limites; resultados com 1.000 linhas exigem intervalo menor. Status `paid` refere-se ao fluxo de Sandbox e **não a recebimentos reais**.

Teste automatizado: `npm test`. Esta etapa não habilitou qualquer pagamento real.

## Painel de desempenho educacional — 28/11/2026

- Página `http://localhost:3000/analytics.html` e menu **Desempenho educacional** no painel.
- Endpoint autenticado `GET /api/analytics/education` com filtro opcional `?course_id=ID`. Aceita somente cursos do produtor logado.
- Matrículas e alunos que iniciaram algum progresso; cursos integralmente concluídos (todas as aulas marcadas como concluídas); atividade recente em 7 dias; registros anteriores aos últimos 7 dias; taxa de continuidade (alunos com registros em 2+ aulas / alunos com algum registro).
- Funil por aula: quantidade com progresso, conclusão marcada, incompletas, incompletas sem atualização por 7 dias e registros da aula seguinte.
- **Não é possível medir abandono confirmado ou retenção longitudinal por coorte com o banco atual:** a última atualização por aula não registra sessões/visitas históricas. Inatividade é apenas um sinal de possível dificuldade, e marcar concluído não prova assistir integralmente. O painel nomeia esses proxies com precisão.
- Matricula por curso conta como uma unidade: o mesmo aluno pode aparecer em mais de um curso, e a soma agregada não é de usuários únicos.
- O backend retorna somente indicadores agregados para impedir acesso a dados individuais por contas de outros produtores.
- Teste: `npm test`, incluindo proteção entre produtores e cálculos com dados conhecidos. Os dados são do ambiente local, não de uma operação comercial real.

## Tendências de reprodução e pontos de interrupção — 28/11/2026

- `/analytics.html`: gráficos dos eventos do player por dia (períodos de 7, 14 ou 30 dias), seleção por curso e gráfico das faixas em que ocorrem pausas e saídas de uma aula.
- `POST /api/learning/playback-event`: recebe `lesson_id`, `kind` (`play`, `pause`, `leave` ou `ended`) e `position_seconds`. Exige autenticação e matrícula ou titularidade, valida os dados e limita a 250 registros por conta/dia.
- `GET /api/analytics/trends?days=14&course_id=...`: somente para o dono do curso. Eventos são agrupados por faixa de 30 segundos e por dia. Visualização suprimida quando a amostra geral possui menos de 3 estudantes; séries por dia e faixas por tipo de evento exigem ao menos 3 alunos matriculados distintos para aparecer. A conta do produtor não entra no cálculo.
- Cada evento registra somente aluno autenticado, aula, tipo, faixa de reprodução aproximada e horário. **Não são registrados IP, user-agent ou telemetria contínua de mouse**. Retenção programada de 90 dias, limpeza ao receber novos eventos.
- A interpretação precisa é **interrupção observada**, não abandono comprovado. `pause` pode ser uma pausa temporária; `leave` pode ocorrer ao trocar de aba ou sair da página. O gráfico por dia conta eventos, não espectadores únicos ou consumo integral.
- Não há rastreamento de reprodução por infraestrutura CDN; a coleta é best-effort e eventos de saída podem não chegar em caso de desconexão. O player preserva o progresso por API separada.
- `npm test` inclui verificação de autenticação, escopo por produtor, supressão e agregação das faixas.

Nenhuma cobrança real foi ativada.

## Segurança e estabilidade — revisão 28/11/2026

Implementado no ambiente local:
- Proteção de origem para métodos de escrita, bloqueio `Sec-Fetch-Site: cross-site` e comparação entre `Origin` e `Host`. Webhook autenticado do Asaas é exceção explícita.
- Rate limit em memória, por endereço IP: login (12 tentativas / 15 minutos), cadastro (5 / hora), pedidos demonstrativos (20 / hora), recuperação (5 / hora), requisições de escrita gerais (200 / minuto).
- Cabeçalhos `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` e `Cache-Control: no-store`, além de CSP já existente nos arquivos públicos.
- Sessões: `GET /api/auth/sessions` lista expiração e sessão atual; `POST /api/auth/revoke-sessions` encerra todas as sessões. Menu **Segurança da conta** adicionado ao painel.
- Recuperação local: `/reset.html`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`. Token aleatório de 256 bits, armazenado só como SHA-256, válido por 15 min e uso único. A troca invalida todas as sessões antigas. Resposta genérica evita confirmação explícita da existência da conta.
- **Atenção**: sem entrega de e-mail configurada, o link de recuperação é exibido **somente no terminal local do servidor** e o reset fica indisponível quando `NODE_ENV=production`. Não publique o sistema nem habilite esse fluxo comercial antes de integrar provedor seguro de e-mail.
- Validação automatizada: `npm test`, incluindo teste HTTP de rotas públicas, criação de conta isolada, login, proteção de origem, recuperação e revogação. O teste HTTP usa uma cópia temporária do código e banco temporário, não altera as contas do projeto.
- `.env` e `data/` estão no `.gitignore`. Credenciais não devem ser incluídas em arquivos públicos.

Limitações conhecidas: limitador é em memória e não compartilhado entre instâncias; não existe serviço de e-mail/confirmacão de e-mail, MFA, análise SAST/DAST, pentest, pipeline de backup restaurável, testes de carga nem suíte completa em navegador real (Playwright não instalado). Para produção, migrar sessões/limites para armazenamento compartilhado e validar autenticação por e-mail, revisão de pagamentos/identidade e infraestrutura.
