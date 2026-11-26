import type { StudentTerms, TermSummary } from './types';
export const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : 'Não informada';
export const errorLabel: Record<string, string> = {
  NO_IDENTIFIER: 'Sem identificação para consultar', NOT_FOUND: 'Cadastro não encontrado no MeuBen',
  TIMEOUT: 'MeuBen demorou para responder',
  AMBIGUOUS: 'Identificação requer conferência', UNAVAILABLE: 'Consulta indisponível',
  INVALID_RESPONSE: 'Resposta do MeuBen não reconhecida', INTEGRATION_ERROR: 'Falha na integração com o MeuBen',
};
// Adesão only requires active status. The UNSPECIFIED alternative additionally requires validity.
export function hasRequiredActiveTerm(data: TermSummary, now: number): boolean {
  if (data.hasActiveAdhesionTerm) return true;
  if (!data.hasValidUnspecifiedTerm) return false;
  const term = data.terms.find(term => term.type.code === 'UNSPECIFIED');
  return !!term && term.status === 'ACTIVE_TERM' && term.isActive && term.type.active &&
    Date.parse(term.dateTerm) <= now && term.dateValid !== null && Date.parse(term.dateValid) >= now;
}
export function stale(view: StudentTerms, now: number): boolean {
  return !!view.data && (!!view.error || !view.expiresAt || Date.parse(view.expiresAt) <= now);
}
export function matchesTermFilter(view: StudentTerms | undefined, rule: string, now: number): boolean {
  if (rule === 'yes' && (!view?.data || !hasRequiredActiveTerm(view.data, now))) return false;
  if (rule === 'no' && (!view?.data || hasRequiredActiveTerm(view.data, now))) return false;
  if (rule === 'unknown' && view?.data) return false;
  if (rule === 'stale' && (!view || !stale(view, now))) return false;
  return true;
}
export function cardTermStatus(view: StudentTerms | undefined, loading: boolean | undefined, now: number): {
  label: string; tone: 'neutral' | 'warning' | 'success';
} {
  if (!view?.data) return {
    label: loading || view?.refreshing ? 'Consultando termos…' : view?.error ? errorLabel[view.error] : 'Termos não consultados',
    tone: view?.error ? 'warning' : 'neutral',
  };
  const active = hasRequiredActiveTerm(view.data, now);
  return { label: active ? 'Termo ativo' : 'Sem termo ativo',
    tone: stale(view, now) ? 'neutral' : active ? 'success' : 'warning' };
}
