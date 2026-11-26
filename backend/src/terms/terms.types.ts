export interface RemoteTerm {
  id: number;
  status: string;
  dateTerm: string;
  dateValid: string | null;
  createdAt: string;
  isActive: boolean;
  isValid: boolean;
  type: { id: number; code: string; label: string; active: boolean; isAdhesionTerm: boolean };
}
export interface TermSummary {
  registration: { id: number; thp_id: string; name: string; status: string };
  checkedAt: string;
  hasAnyTerm: boolean;
  hasActiveTerm: boolean;
  hasValidTerm: boolean;
  hasAdhesionTerm: boolean;
  hasActiveAdhesionTerm: boolean;
  hasValidAdhesionTerm: boolean;
  hasValidUnspecifiedTerm: boolean;
  satisfiesTermRequirement: boolean;
  adhesionTerm: RemoteTerm | null;
  terms: RemoteTerm[];
}
export interface ClassroomSummary {
  classroom: { id: number; name: string; year: number; projectId: number; requiresActiveTerm: boolean };
  checkedAt: string;
  registrations: Array<TermSummary & { idRegisterClassroom: number; enrollmentStatus: string; eligibleForReport: boolean }>;
}
export type TermError = 'NO_IDENTIFIER' | 'NOT_FOUND' | 'AMBIGUOUS' | 'UNAVAILABLE' | 'TIMEOUT' | 'INVALID_RESPONSE' | 'INTEGRATION_ERROR';
export interface Snapshot<T> {
  data: T | null;
  checkedAt: string | null;
  expiresAt: string | null;
  attemptedAt: string | null;
  error: TermError | null;
  refreshing: boolean;
}
export interface StudentTerms extends Snapshot<TermSummary> {
  studentId: number;
  sync: { state: 'PENDING' | 'CURRENT' | 'UNKNOWN'; reasons: string[] };
}
export const TERMS_TTL = 15 * 60 * 1000;

export function snapshotExpiry(summary: TermSummary | ClassroomSummary): Date {
  let expiry = Date.parse(summary.checkedAt) + TERMS_TTL;
  const summaries = 'registrations' in summary ? summary.registrations : [summary];
  for (const item of summaries) for (const term of item.terms) {
    // Adhesion expiry does not change the accepted active-term rule.
    if (term.type.code !== 'UNSPECIFIED') continue;
    for (const boundary of [Date.parse(term.dateTerm), term.dateValid ? Date.parse(term.dateValid) + 1 : NaN]) {
      if (boundary > Date.parse(summary.checkedAt)) expiry = Math.min(expiry, boundary);
    }
  }
  return new Date(expiry);
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid response');
  return value as Record<string, unknown>;
}
function date(value: unknown): void {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Invalid date');
}
function positive(value: unknown): void {
  if (!Number.isInteger(value) || Number(value) <= 0) throw new Error('Invalid ID');
}
function validateTerm(value: unknown): void {
  const term = object(value), type = object(term.type);
  positive(term.id); positive(type.id); date(term.dateTerm); date(term.createdAt);
  if (term.dateValid !== null) date(term.dateValid);
  if (typeof term.status !== 'string' || typeof term.isActive !== 'boolean' || typeof term.isValid !== 'boolean' ||
      typeof type.code !== 'string' || typeof type.label !== 'string' ||
      typeof type.active !== 'boolean' || typeof type.isAdhesionTerm !== 'boolean') throw new Error('Invalid term');
}
export function validateSummary(value: unknown): asserts value is TermSummary {
  const item = object(value), identity = object(item.registration);
  positive(identity.id); date(item.checkedAt);
  if (typeof identity.thp_id !== 'string' || !identity.thp_id || typeof identity.name !== 'string' ||
      typeof identity.status !== 'string') throw new Error('Invalid identity');
  for (const field of ['hasAnyTerm','hasActiveTerm','hasValidTerm','hasAdhesionTerm','hasActiveAdhesionTerm',
    'hasValidAdhesionTerm','hasValidUnspecifiedTerm','satisfiesTermRequirement']) {
    if (typeof item[field] !== 'boolean') throw new Error('Invalid flags');
  }
  if (!Array.isArray(item.terms)) throw new Error('Invalid terms');
  item.terms.forEach(validateTerm);
  if (item.adhesionTerm !== null) validateTerm(item.adhesionTerm);
}
export function validateClassroom(value: unknown, id: number): asserts value is ClassroomSummary {
  const item = object(value), classroom = object(item.classroom);
  if (classroom.id !== id || typeof classroom.name !== 'string' || !Number.isInteger(classroom.year) ||
      typeof classroom.requiresActiveTerm !== 'boolean') throw new Error('Invalid classroom');
  positive(classroom.projectId); date(item.checkedAt);
  if (!Array.isArray(item.registrations)) throw new Error('Invalid registrations');
  const ids = new Set<number>();
  for (const row of item.registrations) {
    validateSummary(row);
    const enrollment = object(row);
    positive(enrollment.idRegisterClassroom);
    if (!['PENDING','APPROVED','REPROVED'].includes(String(enrollment.enrollmentStatus)) ||
        typeof enrollment.eligibleForReport !== 'boolean' || ids.has(row.registration.id)) throw new Error('Invalid enrollment');
    ids.add(row.registration.id);
  }
}

// Keep global term snapshots free from classroom-specific enrollment data or undocumented fields.
export function cleanSummary(item: TermSummary): TermSummary {
  const cleanTerm = (term: RemoteTerm): RemoteTerm => ({
    id: term.id, status: term.status, dateTerm: term.dateTerm, dateValid: term.dateValid,
    createdAt: term.createdAt, isActive: term.isActive, isValid: term.isValid,
    type: { id: term.type.id, code: term.type.code, label: term.type.label,
      active: term.type.active, isAdhesionTerm: term.type.isAdhesionTerm },
  });
  return {
    registration: { id: item.registration.id, thp_id: item.registration.thp_id,
      name: item.registration.name, status: item.registration.status },
    checkedAt: item.checkedAt, hasAnyTerm: item.hasAnyTerm, hasActiveTerm: item.hasActiveTerm,
    hasValidTerm: item.hasValidTerm, hasAdhesionTerm: item.hasAdhesionTerm,
    hasActiveAdhesionTerm: item.hasActiveAdhesionTerm, hasValidAdhesionTerm: item.hasValidAdhesionTerm,
    hasValidUnspecifiedTerm: item.hasValidUnspecifiedTerm, satisfiesTermRequirement: item.hasActiveAdhesionTerm || item.hasValidUnspecifiedTerm,
    adhesionTerm: item.adhesionTerm ? cleanTerm(item.adhesionTerm) : null, terms: item.terms.map(cleanTerm),
  };
}
