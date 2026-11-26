import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { ClassroomSummary, cleanSummary, TermError, TermSummary, validateClassroom, validateSummary } from './terms.types';

export class TermsUpstreamError extends Error {
  constructor(readonly code: TermError) { super(code); }
}

@Injectable()
export class TermsClient {
  private readonly logger = new Logger(TermsClient.name);
  private readonly url: string;
  private readonly token: string;
  private active = 0;
  private readonly queue: Array<() => void> = [];
  constructor(config: ConfigService) {
    this.url = config.getOrThrow<string>('MIGRATION_BASE_URL').replace(/\/+$/, '') + '/migration-bff';
    this.token = config.getOrThrow<string>('MIGRATION_TOKEN');
  }
  private async get(path: string, params: Record<string, string | number>): Promise<unknown> {
    // Admission is bounded across classroom and individual requests alike.
    await new Promise<void>(resolve => {
      const enter = () => { this.active++; resolve(); };
      if (this.active < 3) enter(); else this.queue.push(enter);
    });
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return (await axios.get(this.url + path, { params: { ...params, token: this.token }, timeout: 10000 })).data;
        } catch (error) {
          const status = axios.isAxiosError(error) ? error.response?.status : undefined;
          const transient = axios.isAxiosError(error) && (!status || status >= 500);
          if (attempt === 0 && transient) continue;
          const code = axios.isAxiosError(error) ? error.code ?? 'UNKNOWN' : 'UNKNOWN';
          this.logger.warn('Consulta de termos falhou: recurso=' + (path.startsWith('/classroom/') ? 'turma' : 'aluno') +
            ' status=' + (status ?? 'N/A') + ' code=' + code);
          const timedOut = code === 'ECONNABORTED' || code === 'ETIMEDOUT';
          throw new TermsUpstreamError(timedOut ? 'TIMEOUT' : status === 404 ? 'NOT_FOUND' : status === 409 ? 'AMBIGUOUS' :
            status === 400 || status === 401 || status === 403 ? 'INTEGRATION_ERROR' : 'UNAVAILABLE');
        }
      }
    } finally { this.active--; this.queue.shift()?.(); }
  }
  async student(params: Record<string, string | number>): Promise<TermSummary> {
    const data = await this.get('/registration/terms', params);
    try { validateSummary(data); } catch { throw new TermsUpstreamError('INVALID_RESPONSE'); }
    return cleanSummary(data);
  }
  async classroom(id: number): Promise<ClassroomSummary> {
    const data = await this.get('/classroom/' + id + '/registration-terms', {});
    try { validateClassroom(data, id); } catch { throw new TermsUpstreamError('INVALID_RESPONSE'); }
    return { classroom: { id: data.classroom.id, name: data.classroom.name, year: data.classroom.year,
      projectId: data.classroom.projectId, requiresActiveTerm: data.classroom.requiresActiveTerm },
      checkedAt: data.checkedAt, registrations: data.registrations.map(row => ({ ...cleanSummary(row),
        idRegisterClassroom: row.idRegisterClassroom, enrollmentStatus: row.enrollmentStatus, eligibleForReport: row.eligibleForReport,
      })),
    };
  }
}
