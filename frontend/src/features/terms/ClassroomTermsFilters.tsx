import type { StudentTerms } from './types';
import { hasRequiredActiveTerm, stale } from './termsPresentation';
export interface TermsFilters { rule: string }
export function ClassroomTermsFilters({ views, filters, onChange, loading, error, now }: {
  views: Array<StudentTerms | undefined>; filters: TermsFilters; onChange: (filters: TermsFilters) => void;
  loading: boolean; error: boolean; now: number;
}) {
  const known = views.filter((view): view is StudentTerms => !!view?.data);
  const active = known.filter(view => hasRequiredActiveTerm(view.data!, now)).length;
  return <div className="terms-filters" aria-busy={loading}>
    <p className="terms-note" role="status">
      Termos: {active} com termo ativo · {known.length - active} sem termo ativo · {views.length - known.length} sem resultado
      {known.some(view => stale(view, now)) && ' · Há resultados desatualizados'}
      {loading && ' · Consultando…'}
    </p>
    {error && <p role="alert" className="terms-note">Não foi possível concluir toda a consulta. Os resultados conhecidos foram preservados.</p>}
    <div className="terms-filters__fields">
      <label>Termo<select value={filters.rule} onChange={e => onChange({ rule: e.target.value })}>
        <option value="">Todos</option><option value="yes">Com termo ativo</option><option value="no">Sem termo ativo</option>
        <option value="unknown">Sem resultado</option><option value="stale">Consulta desatualizada</option>
      </select></label>
      {filters.rule && <button type="button" className="terms-filters__clear" onClick={() => onChange({ rule: '' })}>Limpar filtro</button>}
    </div>
  </div>;
}
