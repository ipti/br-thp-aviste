import type { StudentTerms } from './types';
import { cardTermStatus, dateLabel, errorLabel, stale } from './termsPresentation';
import './styles.scss';
export function TermsBadges({ view, loading, now, compact = false }: { view?: StudentTerms; loading?: boolean; now: number; compact?: boolean }) {
  const status = cardTermStatus(view, loading, now);
  const outdated = !!view && stale(view, now);
  const details = [
    'Regra: adesão ativa ou termo UNSPECIFIED ativo e dentro da validade.',
    view?.checkedAt ? 'Última consulta: ' + dateLabel(view.checkedAt) : null,
    view?.attemptedAt ? 'Última tentativa: ' + dateLabel(view.attemptedAt) : null,
    outdated ? 'Consulta desatualizada; resultado baseado nos últimos dados conhecidos.' : null,
    view?.error ? errorLabel[view.error] : null,
  ].filter(Boolean).join('\n');
  const label = <>{status.label}{outdated && <span className="terms-note"> (consulta desatualizada)</span>}</>;
  if (compact) return <div className="terms-compact" title={details}>
    <div className={'terms-compact__line terms-compact__line--' + status.tone}>
      <i className={'pi ' + (status.tone === 'warning' ? 'pi-exclamation-circle' : status.tone === 'success' ? 'pi-check-circle' : 'pi-info-circle')} aria-hidden="true" />
      <span className="terms-compact__text terms-compact__label">{label}</span>
    </div>
  </div>;
  return <div className="terms-badges" title={details}>
    <span className={'terms-badge terms-badge--' + status.tone}>{label}</span>
  </div>;
}
