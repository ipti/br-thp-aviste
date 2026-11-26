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
