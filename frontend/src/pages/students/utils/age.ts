import { parseDateOnly } from '../../../utils/formatDate';

/** Idade em anos completos hoje (data local). Aceita DD/MM/AAAA (formulário) ou a data da API. */
export function ageFromBirthday(birthday?: string | null, today = new Date()): number | null {
  const birth = parseDateOnly(birthday);
  if (!birth) return null;
  let age = today.getFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    today.getMonth() < birth.getUTCMonth() ||
    (today.getMonth() === birth.getUTCMonth() && today.getDate() < birth.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

/** Sem data válida, trata como menor (exige dados do responsável), como antes. */
export function isMinorFromBirthday(birthday?: string | null): boolean {
  const age = ageFromBirthday(birthday);
  return age === null || age < 18;
}
