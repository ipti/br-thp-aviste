import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/ui/Button';
import { TermsBadges } from './TermsBadges';
import { dateLabel, errorLabel } from './termsPresentation';
import { useRefreshTerms, useStudentTerms, useTermsClock } from './useTerms';
export function StudentTermsSection({ studentId }: { studentId: number }) {
  const { isAdmin, isTriador } = useAuth();
  const query = useStudentTerms(studentId);
  const refresh = useRefreshTerms('students', studentId);
  const view = query.data;
  const now = useTermsClock(view ? [view] : []);
  return <section className="detail-section terms-section" aria-label="Termos do MeuBen" aria-busy={query.isFetching || refresh.isPending}>
    <div className="detail-section__header">
      <h3 className="detail-section__title">Termos</h3>
      {(isAdmin || isTriador) && <Button label="Atualizar termos" icon="pi pi-refresh" variant="ghost" size="sm"
        loading={refresh.isPending} disabled={query.isFetching} onClick={() => refresh.mutate()} />}
    </div>
    <TermsBadges view={view} now={now} loading={query.isFetching} />
    {(query.isError || refresh.isError) && <p role="alert" className="terms-note">Não foi possível consultar os termos. O último resultado disponível foi preservado.</p>}
    {view?.error && <p className="terms-note">{errorLabel[view.error]}. {view.data ? 'Exibindo o último resultado conhecido.' : 'A situação dos termos ainda não foi confirmada.'}</p>}
    <p className="terms-note">Última consulta: {dateLabel(view?.checkedAt ?? null)}. Horário de São Paulo.</p>
    {view?.sync.reasons.map(reason => <p className="terms-note terms-note--warning" key={reason}>{reason}</p>)}
  </section>;
}
