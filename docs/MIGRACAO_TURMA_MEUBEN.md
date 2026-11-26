# Feature: Migracao de Turma para MeuBen

## 1. Objetivo
Permitir migrar uma turma local para o MeuBen com rastreabilidade, validacao forte de dados e feedback confiavel ao usuario.

## 2. Endpoints Envolvidos

### 2.1 Endpoints internos (aplicacao)
- `GET /getProjetosMigration`
  - Responsabilidade: buscar projetos disponiveis no destino.
- `POST /postProjetosMigration`
  - Responsabilidade: migrar turma e matriculas.
  - Entrada esperada:
    - `id` (id da turma origem)
    - `project` (id do projeto destino)
    - `name` (nome da turma destino)
    - `year` (ano numerico)

### 2.2 Endpoints externos (integracao MeuBen)
- `GET https://br-ipti-beneficiarios.azurewebsites.net/migration-bff/aviste?token={TOKEN}`
  - Responsabilidade: listar projetos externos.
- `POST https://br-ipti-beneficiarios.azurewebsites.net/migration-bff?token={TOKEN}`
  - Responsabilidade: receber payload final de migracao.

## 3. Fluxo Funcional (Detalhado)
1. Usuario abre dialogo de migracao.
2. Frontend chama `GET /getProjetosMigration`.
3. Backend chama endpoint externo de projetos e devolve lista.
4. Usuario seleciona projeto, informa nome da turma e ano.
5. Frontend valida campos obrigatorios e chama `POST /postProjetosMigration`.
6. Backend busca estudantes da turma pelo `id`.
7. Backend filtra apenas estudantes da turma selecionada.
8. Backend transforma dados para contrato do MeuBen.
9. Backend envia payload ao endpoint externo de migracao.
10. Backend devolve resultado para o frontend.
11. Frontend exibe sucesso ou erro e libera nova tentativa quando necessario.

## 4. Regras de Negocio Fortes

### 4.1 Regras de entrada
- `id` da turma: obrigatorio e nao vazio.
- `project`: obrigatorio e numerico.
- `name`: obrigatorio, sem apenas espacos.
- `year`: obrigatorio, numerico e plausivel (ex.: entre 1900 e ano atual + 1).

### 4.2 Regras de composicao da turma
- Migracao deve considerar apenas estudantes com vinculo direto a turma informada.
- Se turma nao tiver estudantes, definir politica explicita:
  - Opcao recomendada: bloquear migracao com erro funcional claro.

### 4.3 Regras de transformacao de estudante
- `name`: obrigatorio por estudante.
- `birthday`:
  - Origem em formato `DD/MM/YYYY`.
  - Destino obrigatorio em `YYYY-MM-DD`.
  - Data invalida deve bloquear envio.
- `cpf`:
  - Remover mascaras e caracteres nao alfanumericos.
  - Definir politica para cpf vazio/invalido (bloquear ou enviar vazio), recomendacao: bloquear com erro de validacao.
- `sex`, `color_race`, `zone`:
  - Converter para inteiro somente quando informado.
  - Se informado e nao numerico, bloquear com erro de validacao.
- `deficiency`:
  - Booleano.
  - Quando ausente, assumir `false`.

### 4.4 Regras de seguranca e integracao
- `TOKEN` de integracao nunca pode trafegar para o cliente.
- Logs nao podem expor token, cpf completo ou payload sensivel completo.
- Erros externos devem ser mapeados para erros internos compreensiveis.

### 4.5 Regras de resiliencia
- Timeout de chamada externa deve ser configurado.
- Para falhas transientes (5xx/timeout), permitir retry controlado no backend.
- Evitar duplicidade em reenvio com chave de idempotencia por turma/projeto/ano (recomendado).

## 5. Contrato de Saida (Payload para MeuBen)
```json
{
  "project": 123,
  "name": "Nome da Turma",
  "year": 2026,
  "registration": [
    {
      "name": "Nome do Estudante",
      "birthday": "2012-05-18",
      "cpf": "00000000000",
      "sex": 1,
      "color_race": 3,
      "deficiency": false,
      "zone": 2
    }
  ]
}
```

## 6. Criterios de Aceite (Objetivos)
- CA-01: Ao abrir o dialogo, lista de projetos e carregada com sucesso quando endpoint externo responder 200.
- CA-02: Sem projeto, nome ou ano, envio nao deve ocorrer e usuario deve ver mensagem de validacao.
- CA-03: Ao enviar dados validos, backend deve chamar endpoint externo de migracao exatamente 1 vez por acao do usuario.
- CA-04: Payload enviado deve conter apenas estudantes da turma solicitada.
- CA-05: `birthday` deve chegar no destino em `YYYY-MM-DD`.
- CA-06: `cpf` deve chegar sem pontuacao/mascara.
- CA-07: `deficiency` ausente na origem deve chegar como `false`.
- CA-08: Em falha externa, usuario deve receber feedback de erro e poder reenviar.
- CA-09: Token de integracao nao aparece em resposta ao cliente nem em logs funcionais.

## 7. Testes Unitarios Recomendados

### 7.1 Transformacao de dados
- `converterData`:
  - Converte `18/05/2012` para `2012-05-18`.
  - Trata entrada invalida e sinaliza erro.
- Sanitizacao de CPF:
  - `123.456.789-00` vira `12345678900`.
- Conversoes numericas:
  - `sex = "1"` vira `1`.
  - `sex = "abc"` gera erro de validacao.
- `deficiency` default:
  - `undefined` vira `false`.

### 7.2 Filtro de estudantes por turma
- Retorna somente estudantes com `classroom_fk == id`.
- Nao mistura estudantes de outras turmas.

### 7.3 Validacao de entrada do endpoint de migracao
- Rejeita requisicao sem `id`.
- Rejeita `project` nao numerico.
- Rejeita `name` vazio.
- Rejeita `year` fora da faixa valida.

### 7.4 Comportamento de integracao HTTP
- `GET projetos`:
  - Quando externo retorna 200, endpoint interno retorna dados.
  - Quando externo falha, endpoint interno retorna erro controlado.
- `POST migracao`:
  - Monta payload correto e chama URL correta.
  - Em erro externo, retorna erro interno sem vazar detalhes sensiveis.

### 7.5 Observabilidade e seguranca
- Garantir que logs de erro nao contem token.
- Garantir que logs nao exponham cpf completo.

## 8. Testes de Integracao/Contrato (Recomendados)
- Testar contrato com mock do endpoint externo validando:
  - URL chamada.
  - Metodo HTTP.
  - Estrutura e tipos do payload.
  - Mapeamento de respostas de erro.

## 9. Riscos e Pendencias Funcionais
- Confirmar tabela oficial de dominio para `sex`, `color_race` e `zone`.
- Definir politica final para estudante com dado obrigatorio invalido.
- Definir comportamento oficial para turma sem estudantes.


## 10. Sincronizacao continua com o MeuBen (novembro de 2026)

Contrato conferido em https://br-thp-meuben.azurewebsites.net/api-docs-json.

- Nova rota interna ADMIN: PUT /migration/sync, com o mesmo corpo do envio inicial e idClassroom opcional (ID externo). O id continua sendo o ID LOCAL da turma.
- A interface oferece **Vincular e sincronizar MeuBen** para turmas antigas, usando o vinculo salvo ou POST /migration-bff/classroom/lookup automaticamente. O formulario nao solicita digitacao do ID externo; quando existente, exibe o ID salvo apenas para consulta. Somente MATCHED permite vinculo automatico; NOT_FOUND, AMBIGUOUS e REVIEW_REQUIRED exigem conferencia do projeto, nome, ano e alunos e nao criam turmas nesta rota. O idClassroom opcional permanece disponivel na API para recuperacao administrativa.
- **Migrar nova turma** conserva o envio inicial. Antes de criar, consulta lookup; ambiguidades bloqueiam criacao. A criacao POST nao e repetida automaticamente apos timeout. O ID retornado e salvo antes da primeira sincronizacao.
- Turmas vinculadas usam PUT /migration-bff/classroom/{idClassroom}/sync. O projeto fica fixo. Nunca envie o ID local como ID externo.
- O botao **Sincronizar MeuBen** permite envio manual a qualquer momento. Automaticamente, o servidor inicia uma verificacao diaria a meia-noite no fuso America/Sao_Paulo, mesmo com a pagina fechada. O processamento das turmas e sequencial. Nao ha verificacao a cada 15 segundos nem envio imediato ao iniciar o backend. O servidor precisa estar ativo no horario agendado; um horario perdido durante indisponibilidade nao e recuperado na inicializacao.
- Cada envio contem TODOS os alunos atuais da turma, em ordem de ID local. Uma turma vazia envia registration: [], removendo somente suas matriculas no MeuBen.
- O hash do ultimo payload confirmado evita chamadas sem mudancas. Falhas ficam pendentes no banco para tentativa pelo botao ou na proxima verificacao diaria, inclusive apos reinicio. Erros e data do ultimo envio aparecem na tela.
- id e thp_id retornados sao salvos por posicao em student_data.meuben_id/meuben_thp_id e acompanham o aluno nas transferencias. Alunos sem CPF sao aceitos na sincronizacao. Nome e nascimento invalidos bloqueiam a lista inteira antes do envio.
- Campos locais anulaveis sao enviados como null para refletir limpezas da origem. Campos exclusivos do MeuBen (por exemplo avatar e status de matricula) sao omitidos e preservados. Nao se enviam dados clinicos.
- Sexo local 0/1 e convertido para o dominio 1/2 documentado no MeuBen. Os demais dominios conservam o mapeamento existente.
- Nome/ano personalizados no envio sao mantidos ate uma alteracao correspondente na turma local; alteracoes posteriores locais passam a ser enviadas automaticamente.
- Um lease no banco impede sincronizacoes simultaneas da mesma turma, inclusive entre processos. Expira apos 30 minutos se o processo morrer. Conflitos externos preservam HTTP 409 e nao confirmam o snapshot.
- A exclusao da turma local inteira nao e propagada como exclusao da turma remota. Para esvaziar matriculas, remova os alunos mantendo a turma vinculada ate confirmar o envio vazio.

### Ativacao

1. Configurar MIGRATION_BASE_URL e MIGRATION_TOKEN no backend (o token nunca vai ao frontend).
2. No diretorio backend, executar npm run prisma:migrate e npm run prisma:generate antes de iniciar a versao atualizada.
3. Publicar backend/frontend. Vincular cada turma ja migrada uma vez pela interface; o codigo antigo nao guardava os IDs externos.
4. Conferir ultimo envio/pendencias na turma. Nenhum vinculo com turmas antigas e presumido sem lookup ou ID informado.

### Verificacao local

- npm --prefix backend run build
- node --test backend/test/migration-sync.test.cjs
- npm --prefix frontend run build

Os testes usam banco e transporte simulados, sem acessar alunos reais ou modificar o MeuBen. A migration SQL nao e aplicada automaticamente pelos testes.


## 11. Consulta de termos no Aviste (26/11/2026)

A consulta usa os endpoints documentados em integracao-consulta-termos-meuben.md do projeto Meuben. E independente do envio/sincronizacao de matriculas e nao tem job diario. Nenhum termo, cadastro remoto ou matricula e criado/alterado por estas rotas.

### Rotas internas e acesso

- GET /terms/classrooms/:id e GET /terms/students/:id: consulta automatica para usuarios autenticados, respeitando acesso a escola.
- POST /terms/classrooms/:id/refresh e POST /terms/students/:id/refresh: atualizacao manual somente ADMIN e TRIADOR, com a mesma verificacao de escola. MEDICO pode visualizar e receber consulta automatica.
- Os IDs das rotas internas sao locais. O backend resolve ID Meuben, THP ID ou CPF e guarda identificadores de correspondencias inequivocas. Nao busca por nome isolado e nao troca silenciosamente IDs conflitantes.
- MIGRATION_BASE_URL e MIGRATION_TOKEN existentes sao reutilizados; o segredo e enviado somente do backend ao MeuBen.

### Apresentacao

- Cartoes da turma e individual: indicador unico Termo ativo ou Sem termo ativo. O filtro e os contadores usam a mesma regra, considerando apenas alunos locais e distinguindo consultas sem resultado.
- Individual: aba Termos com o indicador unico, atualizacao manual e ultima consulta no horario de Sao Paulo. Classificacoes por tipo, vigencia e historico nao sao exibidas.
- Regra unica: hasActiveAdhesionTerm OU hasValidUnspecifiedTerm. Adesao exige status ativo; UNSPECIFIED exige status ativo, tipo ativo e intervalo de validade inclusivo. O frontend tambem considera a passagem da validade conhecida do UNSPECIFIED. Autorizacao para triagem permanece o consentimento local e nao e sobrescrita.
- Ausencia de termo, falta de identificador, cadastro nao encontrado, ambiguidade e indisponibilidade sao estados distintos.
- Aluno ausente da turma remota e consultado individualmente e recebe aviso de sincronizacao pendente quando a ausencia e confirmada. Consulta de turma indisponivel deixa o vinculo nao conferido, sem presumir ausencia.
- A assinatura do payload da sincronizacao detecta alteracoes locais da turma; campos clinicos nao entram na assinatura. Os avisos de pendencia referem-se aos dados da turma. Depois de sincronizar matriculas, o cache do vinculo e invalidado para nova conferencia.

### Cache e falhas

- A migration 20261126120000_add_meuben_terms_cache cria snapshots persistentes compartilhados entre usuarios, separados por recurso remoto. Termos do aluno e composicao da turma possuem observacoes independentes.
- Cache de ate 15 minutos; fronteiras conhecidas de inicio/validade antecipam a expiracao. O limite final de validade e inclusivo. Na tela, um temporizador local atualiza os rotulos nas fronteiras, sem polling de rede.
- O botao ignora o TTL de sucesso. Falhas tem protecao de 60 segundos, inclusive para cliques repetidos. Chamadas simultaneas sao agrupadas no processo e um lease no banco impede renovacoes simultaneas entre processos.
- Maximo de tres chamadas HTTP simultaneas por processo, timeout de 10 segundos e uma repeticao para falhas transitorias. Alunos sem IDs podem exigir consultas individuais; o tempo da consulta cresce nesses casos, sem impedir o carregamento da lista local.
- O ultimo resultado valido e preservado em falhas, identificado como desatualizado com sua data. Dados de termos mais recentes nao sao substituidos por snapshots antigos de turma.
- Objetos de erro do Axios, tokens, CPFs e mensagens externas nao sao gravados em logs de erro ou no campo de erro do cache. O cache conserva a identidade e os termos fornecidos pelo contrato.

### Ativacao e verificacao

1. Publicar os endpoints GET /migration-bff/registration/terms e GET /migration-bff/classroom/{idClassroom}/registration-terms no ambiente Meuben de destino.
2. Aplicar npm run prisma:migrate e npm run prisma:generate no backend antes de iniciar esta versao. A migration foi criada, mas nao aplicada a banco real durante o desenvolvimento.
3. Publicar backend e frontend do Aviste e validar com alunos de teste: adesao ativa vencida, ausencia de termo, transferencia, erro de identificacao e permissao MEDICO.
4. Validacao publica em 26/11/2026: /api-docs-json respondeu HTTP 200, mas ainda nao listou os dois endpoints de termos. A validacao autenticada ponta a ponta depende da publicacao no MeuBen.

Verificacoes locais (sem dados reais):

- npm --prefix backend run build
- node --test backend/test/terms.test.cjs backend/test/migration-sync.test.cjs frontend/test/terms-presentation.test.cjs
- npm --prefix frontend run build


### Renovacao apos indisponibilidade

- Resultados com erro sao renovados depois do intervalo de protecao de 60 segundos, mesmo quando a validade original de 15 minutos ainda nao terminou.
- Uma turma com composicao em cache nao impede renovar o snapshot individual com falha ou expirado. Resultado bom e preservado ate nova consulta bem-sucedida.
- Somente datas do UNSPECIFIED antecipam a expiracao temporal do cache de termos. A data final da adesao nao altera a regra de adesao ativa.
- Timeout tem o estado TIMEOUT (MeuBen demorou para responder). Logs registram somente recurso turma/aluno, HTTP e codigo tecnico, sem token, CPF ou identificadores.
- O tooltip do indicador informa a ultima consulta bem-sucedida e a ultima tentativa real.
- Conferencia posterior da API configurada em 26/11/2026: endpoints de termos presentes e uma consulta de turma respondeu HTTP 200 em aproximadamente 1 segundo. Isso nao comprova o resultado de todos os alunos nem a causa de uma falha anterior.
