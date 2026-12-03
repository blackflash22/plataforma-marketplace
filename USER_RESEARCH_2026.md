# Pesquisa de experiência e prioridades — plataforma de cursos/infoprodutos

Data: 28/11/2026. Objetivo: aprender com padrões visíveis da Kiwify e relatos públicos para criar uma plataforma própria. Não reproduzir branding, layouts exatos, nomes registrados ou conteúdo protegido da Kiwify.

## Benchmark: funcionalidades da Kiwify
- Dashboard com métricas e filtros de vendas, produtos, área de membros, marketplace, afiliados e financeiro.
- Produtos com ofertas, cupons, order bumps, áreas de membros, vídeos, módulos, organização de aulas, quizzes e gerenciamento de alunos.
- Afiliados com links exclusivos e condições de comissão.
- App para aluno e produtor; acesso a aulas no app e recursos de consumo de vídeo.

Fontes:
- https://ajuda.kiwify.com.br/pt-br/article/como-conectar-a-kiwify-a-um-agente-de-ia-kq2kxy/
- https://ajuda.kiwify.com.br/pt-br/article/como-personalizar-a-area-de-membros-li3lyj/
- https://ajuda.kiwify.com.br/pt-br/article/como-filtrar-as-vendas-487snr/
- https://ajuda.kiwify.com.br/pt-br/article/como-funciona-o-app-mobile-da-kiwify-ios-android-vs4bst/

## Relatos e oportunidades observadas
Amostra qualitativa de relatos públicos. **Não representa contagem de prevalência nem classificação estatística**.
1. **Navegação e player:** avaliações relatam dificuldades com menu, retorno à navegação e avanço de vídeo. Fonte: https://apps.apple.com/br/app/kiwify/id1533272574?see-all=reviews
2. **Acesso e entrega de conteúdo:** a própria central de ajuda possui artigo dedicado a cursos/módulos invisíveis e configuração de produtos vinculados. Fonte: https://ajuda.kiwify.com.br/pt-br/article/meu-aluno-nao-ve-o-curso-ou-os-modulos-o-que-conferir-1jhhuue/
3. **Cancelamentos/reembolsos:** avaliações e reclamações mencionam dificuldade de achar cancelamento/reembolso. Fontes: https://play.google.com/store/apps/details?hl=pt-BR&id=app.mobile.kiwify e https://www.reclameaqui.com.br/empresa/kiwify/
4. **Qualidade de suporte:** há reclamações sobre atendimento automatizado insuficiente e atrasos de respostas. Fonte: https://www.reclameaqui.com.br/kiwify/suporte-da-kiwify-e-ineficiente-e-utiliza-chatbot-automatico-gerando-decepcao-no-cliente_Q16x912e8cUpK_XB/
5. **Transparência financeira:** reclamações individuais sobre repasse, retenção e bloqueio de saldo mostram a importância de status e justificativas claras. Fonte: https://www.reclameaqui.com.br/kiwify/minha-conta-kiwify-foi-bloqueada-e-meus-valores-de-venda-retidos_sjmXQ7AUVUzWSbZK/

## Prioridades para nosso produto
P0 — Já implementadas nesta rodada:
- Menu administrativo enxuto e consistente: visão geral, produtos, área de membros, cursos do aluno, marketplace, afiliados, vendas e Sandbox.
- Nova hierarquia visual, cartões de indicadores e ações de próxima etapa.
- Pesquisa em produtos/marketplace; busca e status em pedidos.
- Biblioteca do aluno, aula selecionada, botões anterior/próxima, busca por aula e indicador de conclusão **local por navegador**.
- Central de ajuda com perguntas frequentes, esclarecimento de limitações reais e formulário de sugestões autenticadas armazenadas no SQLite.

P1 — Próximas iterações:
- Progresso de vídeo no backend e retomada exata do tempo (requer tabela e APIs por aluno; privacidade e sincronização).
- Falhas de acesso: fluxo de diagnóstico, confirmação de matrícula, convite e vínculo com compra verificada; tela de contato do produtor.
- Transparência financeira: separar pendente, em análise, liberado e pago, mostrar motivos e datas estimadas somente quando retornadas pelo PSP.
- Solicitações de reembolso/cancelamento com número de protocolo, histórico de resposta e SLA honesto; não ativar até haver pagamentos reais.
- Busca abrangente, ordenação e paginação; acessibilidade (teclado, legendas, contraste), testes mobile e métricas de fricção.

P2 — Futuro:
- Quizzes, certificados, comunidade, notificações, ofertas/cupom/order bump, analytics de retenção e conclusão.
- Área de suporte humano e acompanhamento de tickets com privacidade e permissões.
- Upload resiliente, HLS/CDN, processamento em fila e armazenamento privado, proteção antifraude e custos de vídeo por produtor.
- Dashboard real, conciliado e separado do modo demo/sandbox.

## Como medir efetivamente o que os usuários mais pedem
Usar o formulário de feedback com categorias fixas e dados sem identificação sensível. Para priorização, agrupar pedidos por categoria, remover duplicatas, medir taxa por usuários ativos, gravidade e esforço. Complementar com entrevistas com produtores, afiliados e alunos e testes de usabilidade. Só após isso afirmar “as reclamações mais frequentes da nossa plataforma”.

## Limitações
Nossa UI foi inspirada na organização de plataformas de infoprodutos, mas é original e não tem afiliação com a Kiwify. Nenhum pagamento real, saque ou reembolso é possível no MVP. Progresso atual usa armazenamento do navegador, não é sincronizado. Formulário de sugestões registra localmente sem suporte ativo nem SLA.
