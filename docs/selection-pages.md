# Páginas de concursos

Admin: `/admin/paginas-concursos`, como item direto logo abaixo de Afiliados na seção Site do dashboard. Público: `/selecoes/<identificador>`.

A página pública usa o mesmo contêiner da home e do FAQ: `max-w-[1504px] px-4 sm:px-6 lg:px-8`. Os concursos aparecem em uma coluna no celular, duas a partir de md e quatro a partir de xl, mantendo a largura de cada coluna mesmo quando há menos concursos. Os cards têm altura natural, status destacado, remuneração com referência histórica, vagas e calendário; detalhes complementares ficam em uma seção expansível. Links de preparação e fontes oficiais permanecem separados. O teste visual compara as bordas de conteúdo com o componente real da seção da home em 1860px, 1440px e 390px, nos temas claro e escuro.

Uma tabela armazena cada página e seu conteúdo ordenado em JSONB. A ordem dos arrays é a ordem de exibição. Salvar é atômico, com versão para impedir sobrescrita por outra sessão. Duplicar copia o documento para um novo registro em rascunho; IDs de concursos/links são locais à página, e as métricas são agrupadas também pelo ID da página. Excluir remove permanentemente a página, seus concursos e links após confirmação. A RPC selection_pages_delete exige admin/developer e a versão atual, mantendo o bloqueio de escrita direta. O endereço excluído deixa de resolver; eventos históricos não são apagados. Arquivar continua disponível para preservar o endereço. O trigger mantém os identificadores imutáveis em atualizações.

O editor mostra instituição, cargo e situação primeiro. Os demais campos ficam em grupos recolhíveis. Escolaridade, abrangência, jornada e cadastro de reserva oferecem opções e preenchimento personalizado; benefícios e etapas permitem múltiplas marcações e detalhes livres. Os dados continuam em texto, sem migração ou perda de informações antigas. Opções não são preenchidas automaticamente. O ano aceita apenas quatro dígitos ou vazio.

A validação compartilhada entre cliente e API retorna o campo e uma mensagem em português. O resumo mostra até três erros por vez, com links que abrem o grupo e focam o controle; o campo também recebe mensagem e atributos de acessibilidade. Conflito de versão, permissão, configuração do banco, conexão e conteúdo inválido têm mensagens separadas.

O foco do card público é apresentar o concurso e encaminhar para o pacote de preparação: o campo opcional `introduction` (até 600 caracteres) aparece antes do CTA; os dados completos ficam em “Ver dados, datas e edital”. No admin, “Adicionar pacote Qconcursos” cria um link de preparação ativo, com plataforma, título editável e afiliação preenchidos. A URL permanece vazia até o administrador colar seu endereço real; nenhum destino é inventado. A introdução é armazenada no JSONB existente e não exige migração. Conteúdo antigo continua compatível e não recebe uma introdução gerada automaticamente.

## Implantação

1. Aplicar `supabase/migrations/20261127000100_selection_pages.sql` e `supabase/migrations/20261127000200_selection_pages_metrics_entity_type.sql`, nessa ordem, no ambiente desejado com o fluxo de migrações do projeto. As migrações dependem de `has_role`, `app_role`, `auth.uid()` e `analytics_events` já existentes. A segunda compatibiliza a consulta com `analytics_events.entity_id` do tipo text.
2. Aplicar também a migração supabase/migrations/20261128000100_selection_pages_delete.sql para habilitar exclusão. Implantar o aplicativo. Não há novas variáveis de ambiente.
3. Atualizar os tipos gerados do Supabase quando apropriado. As novas RPCs têm o cliente isolado em `selection-pages-server.ts` enquanto isso.
4. Validar com sessão admin real: criar, editar, publicar, duplicar, copiar URL e arquivar; conferir a página em janela sem autenticação. Verificar rascunhos também com usuário comum, incluindo chamadas diretas às RPCs.
5. Confirmar que as políticas existentes de `analytics_events` aceitam os eventos descritos abaixo e que os agregados aparecem no admin após uma visita/clique real.

## Segurança e analytics

As operações HTTP validam sessão e `check-admin`, origem e dados com Zod. As RPCs também verificam a função administrativa. RLS e privilégios impedem leitura pública da tabela e escrita direta por clientes. A RPC pública devolve somente campos públicos, elimina links inativos e bloqueia rascunhos sem autorização. Respostas administrativas não são armazenadas em cache; a página pública é dinâmica para respeitar sessão e status. Nome interno e versão não são enviados ao componente público.

Reutiliza `useAnalyticsTracker` e `analytics_events`: `selection_page_view` e `selection_link_click`, `entity_id` = ID da página; meta contém IDs locais de concurso/link e UTM (até 200 caracteres por campo). Não inclui URL de destino, email ou nome de visitante. O hook mantém a política existente de consentimento/contagem anônima. O clique usa uma âncora normal e dispara analytics sem aguardar a requisição. Prévias, rascunhos e páginas arquivadas não emitem esses eventos.

O painel mostra contagem acumulada de eventos, excluindo actor_type admin; não calcula usuários únicos, conversões ou vendas. Eventos podem ser perdidos por bloqueadores/rede e, como no analytics existente, não constituem prova de conversão.

## Testes locais

- `node scripts/selection-pages-db.test.mjs`: executa a migração num PostgreSQL isolado via PGlite, com contratos mínimos de autenticação/roles/analytics. Cobre permissões, projeção pública, duplicação, alteração, ordenação, concorrência, arquivamento, URLs imutáveis/reservadas/únicas, colisão forçada com retry, filtros, paginação e agregação de métricas. Usa a instalação de testes já disponível em `test-results/mercado-pago-sql`; pode receber outro caminho de módulo por `PGLITE_MODULE`.
- Com `next dev` em localhost:3000, `node scripts/selection-pages-ui.test.mjs`: cria e remove um harness local ignorado pelo Git, usa API simulada, testa validação, edição/ordenação de concursos e links, prévia, links e eventos UTM. Mede ausência de overflow e geometria em 1440px/390px e salva imagens em `test-results/selection-pages`. Verifica também a API HTTP real local, sem mocks, para bloqueio de leitura/escrita anônima e de origem externa.
- `node_modules/.bin/tsc.exe --noEmit`, `npm.cmd run build`, lint dos arquivos alterados e `git diff --check`.

Esses testes não aplicam migrações nem demonstram o funcionamento de políticas, autenticação ou analytics no Supabase hospedado. A validação pós-implantação acima continua necessária.

## Verificação hospedada em 27/11/2026

As duas migrações foram aplicadas no projeto vinculado `omkxiomwzbykmqttfozi`. A consulta administrativa retornou `items: [], total: 0`; a consulta de métricas também executou sem erro. RLS está ativo e anon não tem SELECT direto na tabela. A verificação usou SQL em transação somente de leitura com contexto de administrador; não substitui teste visual com a sessão real do dashboard nem comprova eventos de visitantes reais.
