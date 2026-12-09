import {
  BadRequestException, ConflictException, Injectable, Logger,
  NotFoundException, OnModuleDestroy, OnModuleInit,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ClassroomLookupResult, MigrationService } from './migration.service';
import { PostMigrationDto } from './dto/post-migration.dto';

const NAMES_IN_MESSAGE = 5;
const listNames = (names: string[]) => names.length <= NAMES_IN_MESSAGE
  ? names.join(', ')
  : names.slice(0, NAMES_IN_MESSAGE).join(', ') + ' e mais ' + (names.length - NAMES_IN_MESSAGE);

/** Explica por que o lookup do Meuben nao permite vincular nem criar a turma, e o que pode ser feito. */
export function describeLookupConflict(lookup: ClassroomLookupResult, local: {
  project: number; name: string; year: number; students: Array<{ id: number; name: string }>;
}, syncOnly = false) {
  const candidates = (lookup.candidates ?? []).map(candidate => ({
    idClassroom: candidate.idClassroom, name: candidate.name, year: candidate.year,
    project: candidate.project ?? local.project, projectName: candidate.projectName ?? null,
    active: candidate.active, nameMatches: candidate.nameMatches,
    matchedRegistrations: candidate.matchedRegistrations, totalRegistrations: candidate.totalRegistrations,
    students: candidate.matchedStudents?.map(i => local.students[i]).filter(Boolean)
      .map(student => ({ student_id: student.id, name: student.name })),
  }));
  const projectName = candidates.find(c => c.projectName)?.projectName;
  const where = 'projeto ' + local.project + (projectName ? ' - ' + projectName : '') + ', ano ' + local.year;
  const label = (c: typeof candidates[number]) => '"' + c.name + '" (ID ' + c.idClassroom
    + (c.projectName ? ', projeto ' + c.projectName : '') + (c.active ? '' : ', inativa') + ')';
  const found = (c: typeof candidates[number]) => c.students?.length
    ? listNames(c.students.map(s => s.name)) : c.matchedRegistrations + ' aluno(s)';
  const sameName = candidates.filter(c => c.nameMatches);

  const options: Array<Record<string, unknown>> = candidates.map(c => ({
    action: 'LINK', idClassroom: c.idClassroom,
    description: 'Vincular a turma ' + label(c) + ' e sincronizar os alunos com ela. Reenvie com idClassroom: '
      + c.idClassroom + '.',
  }));
  const canForce = lookup.status === 'REVIEW_REQUIRED';
  if (canForce) {
    options.push({
      action: 'FORCE_CREATE', forceCreate: true,
      description: 'Criar uma nova turma "' + local.name + '" mesmo assim. Os alunos ja existentes nao sao duplicados,'
        + ' mas passam a ter matricula tambem na nova turma. Reenvie em POST /migration/send com forceCreate: true.',
    });
  }
  options.push({ action: 'FIX_DATA',
    description: 'Corrigir nome, ano ou alunos no Aviste/Meuben e tentar novamente.' });

  let message: string;
  if (lookup.status === 'AMBIGUOUS') {
    message = 'Mais de uma turma do Meuben (' + where + ') corresponde a "' + local.name + '": '
      + sameName.map(label).join(', ') + '. Informe o idClassroom da turma correta.';
  } else if (lookup.status === 'REVIEW_REQUIRED' && sameName.length) {
    message = sameName.map(c => {
      const matched = new Set(c.students?.map(s => s.student_id));
      const missing = c.students ? local.students.filter(s => !matched.has(s.id)).map(s => s.name) : [];
      return 'A turma ' + label(c) + ' tem o mesmo nome, mas ' + (local.students.length - c.matchedRegistrations)
        + ' de ' + local.students.length + ' aluno(s) enviados nao estao nela'
        + (missing.length ? ' (' + listNames(missing) + ')' : '');
    }).join('; ') + '. Informe o idClassroom para vincular a essa turma ou forceCreate: true para criar outra.';
  } else if (lookup.status === 'REVIEW_REQUIRED') {
    message = 'Nao existe turma "' + local.name + '" no Meuben (' + where + '), mas alunos desta turma ja estao'
      + ' matriculados em outra(s) turma(s) do mesmo projeto e ano: '
      + candidates.map(c => label(c) + ': ' + found(c)).join('; ')
      + '. Se for a mesma turma com outro nome, informe o idClassroom; para criar uma nova turma mesmo assim,'
      + ' reenvie com forceCreate: true.';
  } else {
    message = 'Turma nao identificada no Meuben (' + lookup.status + ', ' + where + ').'
      + ' Confira o projeto, nome, ano e alunos antes de tentar novamente';
  }
  if (syncOnly && canForce) message += ' (A criacao so e feita por POST /migration/send.)';
  return {
    message, lookupStatus: lookup.status, project: local.project, projectName: projectName ?? null,
    totalCandidates: lookup.totalCandidates ?? candidates.length, candidates, options,
  };
}

const SYNC_TIME_ZONE = 'America/Sao_Paulo';
const localTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: SYNC_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function localParts(date: Date): Record<string, number> {
  return Object.fromEntries(localTime.formatToParts(date)
    .filter(part => part.type !== 'literal').map(part => [part.type, Number(part.value)]));
}

export function nextMeubenSyncAt(now = new Date()): Date {
  const today = localParts(now);
  const target = Date.UTC(today.year, today.month - 1, today.day + 1);
  let candidate = target;
  // Resolve the local midnight through the IANA zone, independent of the server timezone.
  for (let i = 0; i < 3; i++) {
    const parts = localParts(new Date(candidate));
    const offset = Date.UTC(parts.year, parts.month - 1, parts.day,
      parts.hour, parts.minute, parts.second) - candidate;
    candidate = target - offset;
  }
  return new Date(candidate);
}

@Injectable()
export class MigrationSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MigrationSyncService.name);
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly migration: MigrationService) {}

  onModuleInit(): void {
    this.scheduleNextRun();
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private scheduleNextRun(): void {
    const now = new Date();
    this.timer = setTimeout(() => {
      this.scheduleNextRun();
      void this.tick();
    }, nextMeubenSyncAt(now).getTime() - now.getTime());
    this.timer.unref();
  }

  // The database is the durable queue: skip only acknowledged snapshots.
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const classrooms = await this.prisma.classroom.findMany({
        where: { meuben_id: { not: null } }, select: { id: true },
      });
      for (const classroom of classrooms) {
        try { await this.synchronize(classroom.id); }
        catch { this.logger.warn('Sincronizacao pendente para turma ' + classroom.id); }
      }
    } catch { this.logger.error('Falha ao consultar turmas para sincronizacao'); }
    finally { this.running = false; }
  }

  async send(dto: PostMigrationDto, syncOnly = false): Promise<unknown> {
    const id = dto.id ?? dto.classroom_fk;
    if (!id) throw new BadRequestException('ID da turma e obrigatorio');
    return this.synchronize(id, dto, syncOnly);
  }

  async synchronize(id: number, dto?: PostMigrationDto, syncOnly = true): Promise<unknown> {
    const lock = randomUUID();
    const acquired = await this.prisma.classroom.updateMany({
      where: { id, OR: [{ meuben_lock_until: null }, { meuben_lock_until: { lt: new Date() } }] },
      data: { meuben_lock: lock, meuben_lock_until: new Date(Date.now() + 1800000) },
    });
    if (!acquired.count) throw new ConflictException('Turma inexistente ou sincronizacao em andamento. Tente novamente');
    try { return await this.syncLocked(id, dto, syncOnly); }
    catch (error) {
      await this.prisma.classroom.updateMany({ where: { id, meuben_lock: lock }, data: {
        meuben_sync_error: error instanceof ConflictException ? 'Conflito: confira projeto e identificadores.' :
          error instanceof BadRequestException ? 'Dados invalidos. Revise os alunos.' :
          'Sincronizacao pendente. Tente pelo botao ou aguarde a proxima verificacao a meia-noite.',
      } });
      throw error;
    } finally {
      await this.prisma.classroom.updateMany({ where: { id, meuben_lock: lock },
        data: { meuben_lock: null, meuben_lock_until: null } });
    }
  }

  private async syncLocked(id: number, dto: PostMigrationDto | undefined, syncOnly: boolean): Promise<unknown> {
    const classroom = await this.prisma.classroom.findUnique({ where: { id } });
    if (!classroom) throw new NotFoundException('Turma nao encontrada');
    if (dto && classroom.meuben_project && dto.project !== classroom.meuben_project) {
      throw new ConflictException('A sincronizacao nao transfere turmas de projeto');
    }
    if (dto?.idClassroom && classroom.meuben_id && dto.idClassroom !== classroom.meuben_id) {
      throw new ConflictException('Esta turma ja esta vinculada a outro ID no Meuben');
    }
    const project = classroom.meuben_project ?? dto?.project;
    const name = dto?.name ?? (classroom.name === classroom.meuben_source_name
      ? classroom.meuben_name ?? classroom.name : classroom.name);
    const year = dto?.year ?? Number(classroom.year === classroom.meuben_source_year ? classroom.meuben_year : classroom.year || classroom.meuben_year);
    if (!project || !Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1) {
      throw new BadRequestException('Projeto e ano validos sao obrigatorios');
    }
    const records = await this.prisma.student_data.findMany({
      where: { classroom_fk: id }, orderBy: { id: 'asc' },
    });
    const errors: Array<{ student_id: number; name: string; missing_or_invalid_fields: string[] }> = [];
    const registration = records.map(record => {
      const mapped = this.migration.mapStudent(record, true);
      if ('errors' in mapped) {
        errors.push({ student_id: record.id, name: record.name, missing_or_invalid_fields: mapped.errors });
        return null;
      }
      return { ...mapped, ...(record.meuben_id ? { id: record.meuben_id } : {}),
        ...(record.meuben_thp_id ? { thp_id: record.meuben_thp_id } : {}) };
    });
    if (errors.length) throw new BadRequestException({ message: 'Revise os dados dos alunos', students: errors });
    const payload = { project, name, year, registration };
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    if (!dto && classroom.meuben_synced_hash === hash) return { unchanged: true };
    let remoteId = classroom.meuben_id ?? dto?.idClassroom;
    if (!remoteId) {
      const lookup = await this.migration.lookup({ project, name, year,
        registration: registration.map(student => {
          if (student?.id) return { id: student.id };
          if (student?.thp_id) return { thp_id: student.thp_id };
          return student?.cpf ? { cpf: student.cpf } : { name: student?.name, birthday: student?.birthday };
        }),
      });
      if (lookup.status === 'MATCHED' && lookup.idClassroom) remoteId = lookup.idClassroom;
      else if (!syncOnly && dto && (lookup.status === 'NOT_FOUND'
          || (lookup.status === 'REVIEW_REQUIRED' && dto.forceCreate === true))) {
        if (lookup.status !== 'NOT_FOUND') {
          this.logger.warn('Criacao forcada da turma ' + id + ' apesar de ' + lookup.status
            + ' (candidatas: ' + (lookup.candidates ?? []).map(c => c.idClassroom).join(', ') + ')');
        }
        const created = await this.migration.sendStudents(dto) as { idClassroom?: number };
        remoteId = created.idClassroom;
        if (!remoteId) throw new ConflictException('Envio sem ID de retorno. Localize a turma antes de reenviar');
      } else {
        throw new ConflictException(describeLookupConflict(lookup, { project, name, year,
          students: records.map(record => ({ id: record.id, name: record.name })) }, syncOnly));
      }
      await this.prisma.classroom.update({ where: { id }, data: {
        meuben_id: remoteId, meuben_project: project, meuben_name: name,
        meuben_source_name: classroom.name, meuben_source_year: classroom.year, meuben_year: year,
      } });
    }
    const owner = await this.prisma.classroom.findUnique({ where: { meuben_id: remoteId } });
    if (owner && owner.id !== id) {
      throw new ConflictException('Este ID do Meuben ja esta vinculado a outra turma local');
    }
    const result = await this.migration.sync(remoteId, payload);
    if (result.idClassroom !== remoteId || !Array.isArray(result.registration) ||
        result.registration.length !== records.length || result.registration.some(student =>
          !Number.isInteger(student.id) || student.id <= 0 || !student.thp_id)) {
      throw new ConflictException('Resposta inesperada do Meuben. Confira a turma antes de reenviar');
    }
    const acknowledgedHash = createHash('sha256').update(JSON.stringify({ ...payload,
      registration: registration.map((student, i) => ({ ...student,
        id: result.registration[i].id, thp_id: result.registration[i].thp_id,
      })),
    })).digest('hex');
    await this.prisma.$transaction(async tx => {
      for (let i = 0; i < records.length; i++) {
        await tx.student_data.updateMany({ where: { id: records[i].id }, data: {
          meuben_id: result.registration[i].id, meuben_thp_id: result.registration[i].thp_id,
        } });
      }
      await tx.classroom.update({ where: { id }, data: {
        meuben_id: remoteId, meuben_project: project, meuben_name: name,
        meuben_source_name: classroom.name, meuben_source_year: classroom.year, meuben_year: year,
        meuben_synced_hash: acknowledgedHash, meuben_synced_at: new Date(), meuben_sync_error: null,
      } });
      // Membership must be rechecked after an enrollment snapshot was applied.
      // Cancelling the lease prevents an older in-flight read from restoring a fresh stale roster.
      await tx.meuben_terms_cache.updateMany({ where: { key: 'class:' + remoteId },
        data: { expires_at: new Date(0), lease: null, lease_until: null } });
    }, { timeout: 30000 });
    return result;
  }
}
