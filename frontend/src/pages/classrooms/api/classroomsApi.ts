import api from '../../../services/api';

export interface Classroom {
  id: number;
  name: string;
  year?: number | null;
  school_fk: number;
  meuben_id?: number | null;
  meuben_project?: number | null;
  meuben_name?: string | null;
  meuben_source_name?: string | null;
  meuben_source_year?: number | null;
  meuben_year?: number | null;
  meuben_synced_at?: string | null;
  meuben_sync_error?: string | null;
  school?: { id: number; name: string };
}

export interface CreateClassroomData {
  name: string;
  school_fk: number;
  year?: number | null;
}

export interface MigrationProject {
  id: number;
  name: string;
}

export interface SendMigrationPayload {
  id: number;
  project: number;
  name: string;
  year: number;
  /** ID externo da turma no MeuBen escolhido pelo usuário (opção LINK). */
  idClassroom?: number;
  /** Criar nova turma apesar de coincidências parciais (opção FORCE_CREATE). Só vale em POST /migration/send. */
  forceCreate?: boolean;
}

export interface MigrationOption {
  action: 'LINK' | 'FORCE_CREATE' | 'FIX_DATA';
  description: string;
  idClassroom?: number;
  forceCreate?: boolean;
}

export interface MigrationCandidate {
  idClassroom: number;
  name: string;
  year?: number;
  project?: number;
  projectName?: string | null;
  active: boolean;
  nameMatches?: boolean;
  matchedRegistrations: number;
  totalRegistrations?: number;
  students?: Array<{ student_id: number; name: string }> | null;
}

/** Corpo do 409 de identificação da turma no MeuBen. Outros 409 trazem só `message`. */
export interface MigrationConflict {
  message: string;
  lookupStatus?: 'REVIEW_REQUIRED' | 'AMBIGUOUS' | string;
  project?: number;
  projectName?: string | null;
  totalCandidates?: number;
  candidates?: MigrationCandidate[];
  options: MigrationOption[];
}

export function getMigrationConflict(error: unknown): MigrationConflict | null {
  const response = (error as { response?: { status?: number; data?: Partial<MigrationConflict> } })?.response;
  return response?.status === 409 && Array.isArray(response.data?.options)
    ? response.data as MigrationConflict : null;
}

export interface MigrationStudentError {
  student_id: number;
  name: string;
  missing_or_invalid_fields: string[];
}

export interface SavedMigrationErrors {
  classroomId: number;
  timestamp: string;
  students: MigrationStudentError[];
}

const MIGRATION_ERRORS_KEY = (classroomId: number) => `migration_errors_${classroomId}`;

export const migrationErrorsStorage = {
  save(classroomId: number, students: MigrationStudentError[]): SavedMigrationErrors {
    const data: SavedMigrationErrors = { classroomId, timestamp: new Date().toISOString(), students };
    localStorage.setItem(MIGRATION_ERRORS_KEY(classroomId), JSON.stringify(data));
    return data;
  },
  load(classroomId: number): SavedMigrationErrors | null {
    try {
      const raw = localStorage.getItem(MIGRATION_ERRORS_KEY(classroomId));
      return raw ? (JSON.parse(raw) as SavedMigrationErrors) : null;
    } catch { return null; }
  },
  clear(classroomId: number): void {
    localStorage.removeItem(MIGRATION_ERRORS_KEY(classroomId));
  },
};

export const classroomsApi = {
  list: (schoolId?: number): Promise<Classroom[]> =>
    api.get<Classroom[]>('/classrooms', { params: schoolId ? { schoolId } : undefined }).then((r) => r.data),

  get: (id: number): Promise<Classroom> =>
    api.get<Classroom>(`/classrooms/${id}`).then((r) => r.data),

  create: (data: CreateClassroomData): Promise<Classroom> =>
    api.post<Classroom>('/classrooms', data).then((r) => r.data),

  update: (id: number, data: Partial<CreateClassroomData>): Promise<Classroom> =>
    api.put<Classroom>(`/classrooms/${id}`, data).then((r) => r.data),

  remove: (id: number): Promise<void> =>
    api.delete(`/classrooms/${id}`).then(() => undefined),

  getMigrationProjects: (): Promise<MigrationProject[]> =>
    api.get<MigrationProject[]>('/migration/projects').then((r) => r.data),

  syncMigration: (payload: SendMigrationPayload): Promise<unknown> =>
    api.put('/migration/sync', payload).then((r) => r.data),

  sendMigration: (payload: SendMigrationPayload): Promise<unknown> =>
    api.post('/migration/send', payload).then((r) => r.data),
};
