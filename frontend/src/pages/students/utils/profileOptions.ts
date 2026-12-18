// Mesmos valores dos enums Kinship e StatusRegistration do Meuben.
export const KINSHIP_OPTIONS = [
  { label: 'Pai', value: 'PAI' },
  { label: 'Mãe', value: 'MAE' },
  { label: 'Avô/Avó', value: 'AVO_A' },
  { label: 'Tio(a)', value: 'TIO_A' },
  { label: 'Irmão(ã)', value: 'IRMAO_A' },
  { label: 'Primo(a)', value: 'PRIMO_A' },
  { label: 'Outro', value: 'OUTRO' },
  { label: 'Não parente', value: 'NAO_PARENTE' },
];

export const KINSHIP_LABEL: Record<string, string> = {
  ...Object.fromEntries(KINSHIP_OPTIONS.map((o) => [o.value, o.label])),
  NAO_DEFINIDO: 'Não definido',
};

export const STATUS_OPTIONS = [
  { label: 'Ativo', value: 'ACTIVE' },
  { label: 'Inativo', value: 'INACTIVE' },
  { label: 'Pendente', value: 'PENDING' },
];

export const STATUS_LABEL: Record<string, string> = Object.fromEntries(
  STATUS_OPTIONS.map((o) => [o.value, o.label]),
);

/** Parentesco é obrigatório para menores ("Não definido" não conta). */
export const KINSHIP_VALUES = KINSHIP_OPTIONS.map((o) => o.value);

export const CEP_RE = /^\d{5}-\d{3}$/;
