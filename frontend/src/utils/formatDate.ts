// Use UTC methods to avoid timezone shift when displaying date-only values
// stored as midnight UTC (e.g. 2026-05-06T00:00:00.000Z → "06/05/2026", not "05/05/2026")
const utcToBr = (d: Date): string =>
  `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;

export const formatDate = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  return utcToBr(typeof date === 'string' ? new Date(date) : date);
};

export const formatDateTime = (date: string | Date | null | undefined): string => {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleString('pt-BR');
};

// ISO DateTime → DD/MM/YYYY for form inputs
export const isoToBr = (iso?: string | null): string => {
  if (!iso) return '';
  return utcToBr(new Date(iso));
};

/** "DD/MM/AAAA" com data existente (recusa 31/02, 29/02 fora de ano bissexto). */
export const isValidBrDate = (br?: string | null): boolean => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br ?? '');
  if (!match) return false;
  const [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** Datas "somente data" da API (YYYY-MM-DD ou ISO à meia-noite UTC) ou DD/MM/AAAA → Date UTC. */
export const parseDateOnly = (value?: string | null): Date | null => {
  if (!value) return null;
  if (isValidBrDate(value)) {
    const [d, m, y] = value.split('/').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return iso ? new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))) : null;
};

// DD/MM/YYYY → YYYY-MM-DD for API
export const brToIso = (br: string): string => {
  if (!br || br.length < 10) return br;
  const [d, m, y] = br.split('/');
  return `${y}-${m}-${d}`;
};
