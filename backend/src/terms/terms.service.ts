import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { classroom, Role, student_data } from '@prisma/client';
import { createHash } from 'crypto';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { MigrationService } from '../migration/migration.service';
import { PrismaService } from '../prisma/prisma.service';
import { TermsCache } from './terms-cache.service';
import { TermsClient, TermsUpstreamError } from './terms-client.service';
import { ClassroomSummary, cleanSummary, Snapshot, StudentTerms, TermSummary } from './terms.types';

type Student = Pick<student_data, 'id' | 'classroom_fk' | 'school_fk' | 'cpf' | 'meuben_id' | 'meuben_thp_id'>;
const empty = <T>(): Snapshot<T> => ({ data: null, checkedAt: null, expiresAt: null, attemptedAt: null, error: null, refreshing: false });

@Injectable()
export class TermsService {
  constructor(private readonly prisma: PrismaService, private readonly cache: TermsCache,
    private readonly client: TermsClient, private readonly migration: MigrationService) {}

  private async access(schoolId: number, user: JwtPayload): Promise<void> {
    if (user.role === Role.ADMIN) return;
    const allowed = await this.prisma.user_school.findUnique({
      where: { user_fk_school_fk: { user_fk: user.id, school_fk: schoolId } },
    });
    if (!allowed) throw new ForbiddenException('Acesso negado para esta escola');
  }
  private validId(id: number): void {
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw new BadRequestException('ID local inválido');
  }
  private checkForce(user: JwtPayload, force: boolean): void {
    if (force && user.role !== Role.ADMIN && user.role !== Role.TRIADOR) {
      throw new ForbiddenException('Seu perfil pode visualizar, mas nao atualizar termos manualmente');
    }
  }
  private identity(student: Student): { key: string; params: Record<string, string | number> } | null {
    if (student.meuben_id) return { key: 'r:' + student.meuben_id,
      params: { idRegistration: student.meuben_id, ...(student.meuben_thp_id ? { thp_id: student.meuben_thp_id } : {}) } };
    if (student.meuben_thp_id) return { key: 't:' + student.meuben_thp_id, params: { thp_id: student.meuben_thp_id } };
    const cpf = student.cpf?.replace(/\D/g, '');
    return cpf && /^\d{11}$/.test(cpf) ? {
      key: 'c:' + createHash('sha256').update(cpf).digest('hex'), params: { cpf },
    } : null;
  }
  private compatible(student: Student, summary: TermSummary): boolean {
    return (!student.meuben_id || student.meuben_id === summary.registration.id) &&
      (!student.meuben_thp_id || student.meuben_thp_id === summary.registration.thp_id);
  }
  private async remember(student: Student, summary: TermSummary): Promise<void> {
    if (!this.compatible(student, summary)) throw new TermsUpstreamError('AMBIGUOUS');
    if (!student.meuben_id || !student.meuben_thp_id) {
      // Do not overwrite a concurrent correction/transfer or attach results to a changed CPF.
      await this.prisma.student_data.updateMany({ where: { id: student.id, cpf: student.cpf,
        meuben_id: student.meuben_id, meuben_thp_id: student.meuben_thp_id },
        data: { meuben_id: summary.registration.id, meuben_thp_id: summary.registration.thp_id },
      });
    }
  }
  private async individually(student: Student, force: boolean, upstreamError?: 'INTEGRATION_ERROR' | 'INVALID_RESPONSE'): Promise<Snapshot<TermSummary>> {
    const identity = this.identity(student);
    if (!identity) return { ...empty<TermSummary>(), error: 'NO_IDENTIFIER' };
    const result = upstreamError
      ? { ...(await this.cache.peek<TermSummary>(identity.key) ?? empty<TermSummary>()), error: upstreamError }
      : await this.cache.load(identity.key, async () => {
      const summary = await this.client.student(identity.params);
      if (!this.compatible(student, summary)) throw new TermsUpstreamError('AMBIGUOUS');
      return summary;
    }, force);
    if (result.data && !this.compatible(student, result.data)) {
      return { ...empty<TermSummary>(), error: 'AMBIGUOUS' };
    }
    if (result.data && !result.error) {
      await this.remember(student, result.data);
      if (!identity.key.startsWith('r:')) await this.cache.seed('r:' + result.data.registration.id, result.data);
    }
    return result;
  }
  private async classroomSnapshot(classroom: classroom, force: boolean): Promise<Snapshot<ClassroomSummary>> {
    if (!classroom.meuben_id) return empty<ClassroomSummary>();
    return this.cache.load('class:' + classroom.meuben_id, async () => {
      const summary = await this.client.classroom(classroom.meuben_id!);
      if (classroom.meuben_project && classroom.meuben_project !== summary.classroom.projectId) {
        throw new TermsUpstreamError('INVALID_RESPONSE');
      }
      // Feed the shared student cache, so both screens see the newest successful observation.
      for (const item of summary.registrations) await this.cache.seed('r:' + item.registration.id, item);
      return summary;
    }, force);
  }
  private dataPending(classroom: classroom, records: student_data[]): boolean {
    if (!classroom.meuben_id) return true;
    if (!classroom.meuben_synced_hash) return false;
    const registration = records.map(record => {
      const mapped = this.migration.mapStudent(record, true);
      return { ...mapped, ...(record.meuben_id ? { id: record.meuben_id } : {}),
        ...(record.meuben_thp_id ? { thp_id: record.meuben_thp_id } : {}) };
    });
    const name = classroom.name === classroom.meuben_source_name ? classroom.meuben_name ?? classroom.name : classroom.name;
    const year = Number(classroom.year === classroom.meuben_source_year ? classroom.meuben_year : classroom.year || classroom.meuben_year);
    const hash = createHash('sha256').update(JSON.stringify({ project: classroom.meuben_project, name, year, registration })).digest('hex');
    return hash !== classroom.meuben_synced_hash;
  }
  private async studentResult(student: student_data, classroom: classroom, remote: Snapshot<ClassroomSummary>,
    pending: boolean, force: boolean): Promise<StudentTerms> {
    const reasons: string[] = [];
    const current = !!remote.data && !remote.error && !remote.refreshing && !!remote.expiresAt && Date.parse(remote.expiresAt) > Date.now();
    const candidates = remote.data?.registrations.filter(row => row.registration.id === student.meuben_id ||
      (!!student.meuben_thp_id && row.registration.thp_id === student.meuben_thp_id)) ?? [];
    let result: Snapshot<TermSummary>;
    if (candidates.length > 1 || (candidates[0] && !this.compatible(student, candidates[0]))) {
      result = { ...empty<TermSummary>(), error: 'AMBIGUOUS' };
    } else if (candidates.length === 1 && current) {
      const summary = cleanSummary(candidates[0]);
      await this.remember(student, summary);
      const shared = await this.cache.peek<TermSummary>('r:' + summary.registration.id);
      if (!shared?.data || Date.parse(shared.data.checkedAt) < Date.parse(summary.checkedAt)) {
        await this.cache.seed('r:' + summary.registration.id, summary);
      }
      // A fresh classroom snapshot must not pin a failed/expired student observation.
      // The student cache enforces cooldown, retries and single-flight renewal.
      result = await this.individually({ ...student, meuben_id: summary.registration.id,
        meuben_thp_id: summary.registration.thp_id }, false);
      if (student.name.trim() !== result.data?.registration.name.trim()) reasons.push('Nome diferente no MeuBen; dados pendentes de sincronização.');
    } else {
      result = await this.individually(student, force, remote.error === 'INTEGRATION_ERROR' || remote.error === 'INVALID_RESPONSE' ? remote.error : undefined);
      const matched = result.data && remote.data?.registrations.some(row => row.registration.id === result.data!.registration.id);
      if (current && result.data && !matched) reasons.push('Aluno não consta nesta turma no MeuBen; sincronização pendente.');
      if (current && !result.data && !student.meuben_id && !student.meuben_thp_id) {
        reasons.push('Vínculo do aluno com a turma ainda não confirmado no MeuBen.');
      }
    }
    if (!classroom.meuben_id) reasons.push('Turma ainda não vinculada ao MeuBen; sincronização pendente.');
    if (pending && classroom.meuben_id) reasons.push('Há dados da turma alterados desde a última sincronização confirmada.');
    if (remote.error === 'NOT_FOUND') reasons.push('Turma não encontrada no MeuBen; confira o vínculo de sincronização.');
    return { ...result, studentId: student.id,
      sync: { state: reasons.length ? 'PENDING' : current && result.data ? 'CURRENT' : 'UNKNOWN', reasons },
    };
  }
  async classroom(id: number, user: JwtPayload, force = false) {
    this.validId(id);
    this.checkForce(user, force);
    const classroom = await this.prisma.classroom.findUnique({ where: { id } });
    if (!classroom) throw new NotFoundException('Turma não encontrada');
    await this.access(classroom.school_fk, user);
    const records = await this.prisma.student_data.findMany({ where: { classroom_fk: id }, orderBy: { id: 'asc' } });
    const remote = await this.classroomSnapshot(classroom, force);
    const pending = this.dataPending(classroom, records);
    const results: StudentTerms[] = new Array(records.length);
    let index = 0;
    await Promise.all(Array.from({ length: Math.min(3, records.length) }, async () => {
      while (index < records.length) {
        const i = index++;
        results[i] = await this.studentResult(records[i], classroom, remote, pending, force);
      }
    }));
    return { classroomId: id, checkedAt: remote.checkedAt, error: remote.error, students: results };
  }
  async student(id: number, user: JwtPayload, force = false): Promise<StudentTerms> {
    this.checkForce(user, force);
    const student = await this.prisma.student_data.findUnique({ where: { id } });
    if (!student) throw new NotFoundException('Aluno não encontrado');
    await this.access(student.school_fk, user);
    const classroom = await this.prisma.classroom.findUnique({ where: { id: student.classroom_fk } });
    if (!classroom) throw new NotFoundException('Turma não encontrada');
    await this.access(classroom.school_fk, user);
    const remote = await this.classroomSnapshot(classroom, false);
    if (force) {
      const refreshed = await this.individually(student, true);
      // Membership remains evaluated using the independent classroom observation.
      const records = await this.prisma.student_data.findMany({ where: { classroom_fk: classroom.id }, orderBy: { id: 'asc' } });
      const view = await this.studentResult(student, classroom, remote, this.dataPending(classroom, records), false);
      return { ...view, ...refreshed, studentId: id };
    }
    const records = await this.prisma.student_data.findMany({ where: { classroom_fk: classroom.id }, orderBy: { id: 'asc' } });
    return this.studentResult(student, classroom, remote, this.dataPending(classroom, records), false);
  }
}
