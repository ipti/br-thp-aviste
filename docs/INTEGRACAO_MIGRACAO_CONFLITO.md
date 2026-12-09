# Migração de turma para o Meuben: o que muda para quem chama `/migration/send`

## Resumo

Quando o Aviste não consegue identificar a turma no Meuben, o `409` agora explica o motivo e lista o que fazer. Também há uma opção nova para **criar a turma mesmo assim**. Nada muda para quem não trata o `409`, mas sem esse tratamento o usuário fica sem saída.

## 1. Requisição: dois campos opcionais

`POST /migration/send` (e `PUT /migration/sync`, que só aceita `idClassroom`):

| Campo | Tipo | Quando enviar |
|---|---|---|
| `idClassroom` | number | O usuário escolheu vincular a uma turma que já existe no Meuben (opção `LINK`). Use o `idClassroom` da opção escolhida. |
| `forceCreate` | boolean | O usuário confirmou criar uma nova turma mesmo assim (opção `FORCE_CREATE`). Só funciona em `POST /migration/send`. |

Os outros campos continuam iguais: `id`, `project`, `name` e `year`.

```ts
export interface SendMigrationPayload {
  id: number;
  project: number;
  name: string;
  year: number;
  idClassroom?: number;   // novo
  forceCreate?: boolean;  // novo
}
```

## 2. Resposta 409: formato novo

```json
{
  "statusCode": 409,
  "message": "Nao existe turma \"Turma A\" no Meuben (projeto 2 - Projeto X, ano 2026), mas alunos desta turma ja estao matriculados em outra(s) turma(s) do mesmo projeto e ano: \"Turma Antiga\" (ID 55, projeto Projeto X): Ana, Bia. Se for a mesma turma com outro nome, informe o idClassroom; para criar uma nova turma mesmo assim, reenvie com forceCreate: true.",
  "error": "CONFLICT",
  "path": "/migration/send",
  "timestamp": "2026-12-09T17:10:54.875Z",
  "lookupStatus": "REVIEW_REQUIRED",
  "project": 2,
  "projectName": "Projeto X",
  "totalCandidates": 1,
  "candidates": [
    {
      "idClassroom": 55,
      "name": "Turma Antiga",
      "year": 2026,
      "project": 2,
      "projectName": "Projeto X",
      "active": true,
      "nameMatches": false,
      "matchedRegistrations": 2,
      "totalRegistrations": 12,
      "students": [
        { "student_id": 1, "name": "Ana" },
        { "student_id": 2, "name": "Bia" }
      ]
    }
  ],
  "options": [
    { "action": "LINK", "idClassroom": 55, "description": "Vincular a turma \"Turma Antiga\" (ID 55, projeto Projeto X) e sincronizar os alunos com ela. Reenvie com idClassroom: 55." },
    { "action": "FORCE_CREATE", "forceCreate": true, "description": "Criar uma nova turma \"Turma A\" mesmo assim. Os alunos ja existentes nao sao duplicados, mas passam a ter matricula tambem na nova turma. Reenvie em POST /migration/send com forceCreate: true." },
    { "action": "FIX_DATA", "description": "Corrigir nome, ano ou alunos no Aviste/Meuben e tentar novamente." }
  ]
}
```

Os campos novos só aparecem nos 409 de identificação da turma. Outros 409, como "sincronização em andamento" ou "projeto diferente", continuam trazendo só `message`. **Verifique se `options` existe antes de usar.**

### `lookupStatus`

| Valor | Significado | Opções disponíveis |
|---|---|---|
| `REVIEW_REQUIRED` | Há turmas com coincidência parcial: mesmo nome com alunos diferentes, ou alunos já matriculados em outra turma do mesmo projeto e ano. | `LINK`, `FORCE_CREATE`, `FIX_DATA` |
| `AMBIGUOUS` | Há mais de uma turma igual no Meuben. | `LINK`, `FIX_DATA` (**sem `FORCE_CREATE`**) |

### `candidates[]`

| Campo | Descrição |
|---|---|
| `idClassroom` | ID da turma no Meuben. |
| `name`, `year` | Nome e ano da turma no Meuben. |
| `project`, `projectName` | Projeto da turma. |
| `active` | Se a turma está ativa no Meuben. |
| `nameMatches` | Se o nome é igual ao enviado (ignorando acentos, maiúsculas e espaços). |
| `matchedRegistrations` | Quantos alunos enviados foram encontrados nesta turma. |
| `totalRegistrations` | Total de alunos da turma no Meuben. |
| `students` | Quais alunos da turma local foram encontrados nesta turma (`student_id` é o ID do aluno no Aviste). |

Se o Meuben ainda não estiver atualizado, `students` e `projectName` podem vir ausentes ou `null`. Nesse caso, use `matchedRegistrations` (quantidade).

## 3. O que a tela precisa fazer

Ao receber `409` com `options`:

1. Mostrar o `message`.
2. Mostrar as turmas candidatas: nome, ID, projeto, ativa/inativa e os alunos encontrados em cada uma.
3. Mostrar um botão para cada item de `options`:
   - **`LINK`** ("Vincular à turma X"): reenviar o mesmo payload com `idClassroom` da opção.
   - **`FORCE_CREATE`** ("Criar nova turma mesmo assim"): **pedir confirmação** e explicar que os alunos listados ficarão matriculados nas duas turmas. Depois, reenviar o mesmo payload com `forceCreate: true` **por `POST /migration/send`**.
   - **`FIX_DATA`** ("Corrigir dados"): fechar o modal e manter o formulário.

### Exemplo (React Query / axios)

```ts
interface MigrationOption {
  action: 'LINK' | 'FORCE_CREATE' | 'FIX_DATA';
  description: string;
  idClassroom?: number;
  forceCreate?: boolean;
}

interface MigrationConflict {
  message: string;
  lookupStatus?: 'REVIEW_REQUIRED' | 'AMBIGUOUS' | string;
  projectName?: string | null;
  candidates?: Array<{
    idClassroom: number;
    name: string;
    projectName?: string | null;
    active: boolean;
    matchedRegistrations: number;
    students?: Array<{ student_id: number; name: string }>;
  }>;
  options?: MigrationOption[];
}

const isMigrationConflict = (e: any): e is { response: { status: 409; data: MigrationConflict } } =>
  e?.response?.status === 409 && Array.isArray(e.response.data?.options);

// onError do sendMigration:
if (isMigrationConflict(error)) setMigrationConflict(error.response.data); // abre o modal de opções

// ao escolher uma opção:
const retry = (option: MigrationOption) => {
  if (option.action === 'FIX_DATA') return setMigrationConflict(null);
  sendMigration({
    ...lastPayload,
    ...(option.action === 'LINK' ? { idClassroom: option.idClassroom } : {}),
    ...(option.action === 'FORCE_CREATE' ? { forceCreate: true, syncOnly: false } : {}),
  });
};
```

> **Atenção:** hoje a tela usa `syncOnly` quando a turma já tem `meuben_id`, e esse modo chama `PUT /migration/sync`. O `PUT /migration/sync` **nunca cria turma** e ignora `forceCreate`. Para a opção `FORCE_CREATE`, a chamada precisa ir para `POST /migration/send`.

## 4. Regras importantes

- `forceCreate` **não** cria a turma quando o status é `AMBIGUOUS`. Nesse caso é preciso escolher uma das turmas (`LINK`).
- `forceCreate` não duplica o cadastro do aluno, porque o Meuben reaproveita o cadastro pelo CPF. Só cria uma segunda matrícula na nova turma.
- Depois de um `LINK` ou de um `FORCE_CREATE` com sucesso, o Aviste grava o ID do Meuben na turma. Os próximos envios e a sincronização diária não passam mais pela busca.
- Não envie `forceCreate: true` sempre por padrão. Ele só deve ser enviado depois da confirmação do usuário.
- A busca considera só turmas **do mesmo projeto e ano** enviados.

## 5. Ordem de publicação

1. **Meuben** (`br.ipti.beneficiarios`): o lookup passa a retornar `matchedStudents` e `projectName`.
2. **Backend do Aviste**: aceita `forceCreate` e retorna o 409 detalhado.
3. **Aplicação cliente** (esta alteração).

Se o backend do Aviste for publicado antes do Meuben, tudo funciona, mas a mensagem mostra só quantidades, sem os nomes dos alunos e do projeto.
