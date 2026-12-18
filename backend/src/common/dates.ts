/**
 * Datas "somente data" (nascimento, triagem, consulta, entrega): gravadas como
 * DATE e representadas em JS como meia-noite UTC daquele dia. Sempre use os
 * métodos getUTC* com elas; o "hoje" é o dia corrente em Brasília.
 */
export const APP_TIME_ZONE = 'America/Sao_Paulo';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

const buildDate = (year: number, month: number, day: number): Date | null => {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? date
    : null;
};

/**
 * "YYYY-MM-DD" (padrão da API) ou "DD/MM/YYYY" (aceito durante a transição)
 * -> Date à meia-noite UTC. Retorna null para formato ou data inexistente.
 */
export function parseDateOnly(value: string | null | undefined): Date | null {
  const text = value?.trim();
  if (!text) return null;
  const iso = ISO_DATE.exec(text);
  if (iso) return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const br = BR_DATE.exec(text);
  if (br) return buildDate(Number(br[3]), Number(br[2]), Number(br[1]));
  return null;
}

/** Date (somente data) -> "YYYY-MM-DD". */
export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Dia corrente em Brasília, como meia-noite UTC (comparável com campos DATE). */
export function todayDateOnly(now = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now).map((part) => [part.type, part.value]),
  );
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
}

/** Idade em anos completos na data de referência (ambas somente data). */
export function ageAt(birthday: Date, reference: Date): number {
  let age = reference.getUTCFullYear() - birthday.getUTCFullYear();
  const beforeBirthday =
    reference.getUTCMonth() < birthday.getUTCMonth() ||
    (reference.getUTCMonth() === birthday.getUTCMonth() &&
      reference.getUTCDate() < birthday.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

export function isMinor(birthday: Date, reference = todayDateOnly()): boolean {
  return ageAt(birthday, reference) < 18;
}

/**
 * Instante em que começa (ou termina) o dia "YYYY-MM-DD" em Brasília.
 * Para filtrar campos com horário (createdAt) por dia local.
 */
export function startOfLocalDay(dateOnly: string): Date {
  return zonedMidnight(dateOnly, 0);
}

export function endOfLocalDay(dateOnly: string): Date {
  return new Date(zonedMidnight(dateOnly, 1).getTime() - 1);
}

function zonedMidnight(dateOnly: string, plusDays: number): Date {
  const date = parseDateOnly(dateOnly.slice(0, 10));
  if (!date) throw new Error(`Data inválida: ${dateOnly}`);
  const target = date.getTime() + plusDays * 86_400_000;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(target)).map((part) => [part.type, Number(part.value)]),
  );
  const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - target;
  return new Date(target - offset);
}
