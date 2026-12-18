import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Kinship, Role, student_data } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PointsService } from '../points/points.service';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { getAllowedSchoolIds } from '../common/access/school-access';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateConsultationDto } from './dto/update-consultation.dto';
import { UpdateGlassesDeliveryDto } from './dto/update-glasses-delivery.dto';
import { UpdatePrescriptionDto } from './dto/update-prescription.dto';
import { UpdateQuestionnaireDto } from './dto/update-questionnaire.dto';
import { UpdateScreeningDto } from './dto/update-screening.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { TransferStudentDto } from './dto/transfer-student.dto';

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pointsService: PointsService,
  ) {}

  private isMinor(birthday: string): boolean {
    const [d, m, y] = birthday.split('/').map(Number);
    const birth = new Date(y, m - 1, d);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const mo = today.getMonth() - birth.getMonth();
    if (mo < 0 || (mo === 0 && today.getDate() < birth.getDate())) age--;
    return age < 18;
  }

  private async ensureSchoolAccess(user: JwtPayload, schoolId: number): Promise<void> {
    if (user.role === Role.ADMIN) return;

    const relation = await this.prisma.user_school.findFirst({
      where: { user_fk: user.id, school_fk: schoolId },
    });

    if (!relation) throw new ForbiddenException('Acesso negado para esta escola');
  }

  async create(dto: CreateStudentDto, user: JwtPayload): Promise<student_data> {
    await this.ensureSchoolAccess(user, dto.school_fk);

    if (this.isMinor(dto.birthday)) {
      const missing = ['responsable_name', 'responsable_cpf', 'responsable_telephone', 'responsable_email']
        .filter((k) => !dto[k as keyof CreateStudentDto]);
      if (missing.length) {
        throw new BadRequestException('Dados do responsável são obrigatórios para menores de idade');
      }
    } else if (!dto.telephone) {
      throw new BadRequestException('Telefone é obrigatório para maiores de idade');
    }

    const data = await this.prepareProfile(dto);
    return this.prisma.student_data.create({ data: { ...dto, ...data } });
  }

  /**
   * Regras dos campos enviados ao Meuben, aplicadas sobre o registro resultante
   * (dto sobre o registro atual, na edição).
   */
  private async prepareProfile(
    dto: CreateStudentDto | UpdateStudentDto,
    current?: student_data,
  ): Promise<Partial<student_data>> {
    const merged = { ...current, ...dto };
    const result: Partial<student_data> = {};

    if (merged.birthday && this.isMinor(merged.birthday)
        && (!merged.kinship || merged.kinship === Kinship.NAO_DEFINIDO)) {
      throw new BadRequestException('Parentesco do responsável é obrigatório para menores de idade');
    }

    if (merged.deficiency === false && merged.deficiency_description) result.deficiency_description = null;

    // Cidade define o estado; estado sem cidade é aceito; estado trocado limpa a cidade antiga.
    if (dto.city_fk) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.city_fk } });
      if (!city) throw new BadRequestException('Cidade não encontrada');
      if (dto.state_fk && dto.state_fk !== city.state_fk) {
        throw new BadRequestException('A cidade não pertence ao estado informado');
      }
      result.state_fk = city.state_fk;
    } else if (dto.state_fk) {
      const state = await this.prisma.state.findUnique({ where: { id: dto.state_fk } });
      if (!state) throw new BadRequestException('Estado não encontrado');
      if (dto.city_fk === undefined && current?.city_fk && current.state_fk !== dto.state_fk) {
        result.city_fk = null;
      }
    }

    // Estado, cidade e bairro/povoado são obrigatórios no cadastro e na edição.
    const final = { ...merged, ...result };
    const missing = [
      !final.state_fk && 'estado',
      !final.city_fk && 'cidade',
      !final.neighborhood?.trim() && 'bairro/povoado',
    ].filter(Boolean);
    if (missing.length) {
      throw new BadRequestException(`Endereço incompleto: informe ${missing.join(', ')}`);
    }

    return result;
  }

  async findAll(
    user: JwtPayload,
    params: { classroomId?: number; schoolId?: number },
  ): Promise<student_data[]> {
    const allowedSchoolIds = await getAllowedSchoolIds(this.prisma, user);

    if (allowedSchoolIds && params.schoolId && !allowedSchoolIds.includes(params.schoolId)) {
      throw new ForbiddenException('Acesso negado para esta escola');
    }

    const schoolConstraint = params.schoolId
      ? { school_fk: params.schoolId }
      : allowedSchoolIds
        ? { school_fk: { in: allowedSchoolIds } }
        : {};

    return this.prisma.student_data.findMany({
      where: {
        ...(params.classroomId && { classroom_fk: params.classroomId }),
        ...schoolConstraint,
      },
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: number, user: JwtPayload): Promise<student_data> {
    const student = await this.prisma.student_data.findUnique({
      where: { id },
      include: { state: true, city: { select: { id: true, name: true } } },
    });
    if (!student) throw new NotFoundException('Aluno não encontrado');

    await this.ensureSchoolAccess(user, student.school_fk);
    return student;
  }

  async update(id: number, dto: UpdateStudentDto, user: JwtPayload): Promise<student_data> {
    const current = await this.findOne(id, user);
    await this.ensureSchoolAccess(user, current.school_fk);
    const data = await this.prepareProfile(dto, current);
    return this.prisma.student_data.update({ where: { id }, data: { ...dto, ...data } });
  }

  async updateQuestionnaire(id: number, dto: UpdateQuestionnaireDto, user: JwtPayload): Promise<student_data> {
    await this.findOne(id, user);
    return this.prisma.student_data.update({
      where: { id },
      data: { ...dto, questionario_pais_concluido: true },
    });
  }

  async updateScreening(id: number, dto: UpdateScreeningDto, user: JwtPayload): Promise<student_data> {
    const existing = await this.findOne(id, user);
    const { data_triagem: dataTriagemStr, ...rest } = dto;
    const data_triagem = dataTriagemStr
      ? new Date(dataTriagemStr)
      : (existing.data_triagem ?? new Date());
    const updated = await this.prisma.student_data.update({
      where: { id },
      data: { ...rest, triagem_concluida: true, data_triagem },
    });
    const points = this.pointsService.calculate(updated);
    return this.prisma.student_data.update({ where: { id }, data: { points } });
  }

  async updatePrescription(id: number, dto: UpdatePrescriptionDto, user: JwtPayload): Promise<student_data> {
    await this.findOne(id, user);
    return this.prisma.student_data.update({
      where: { id },
      data: { ...dto, receita_oculos_concluida: true },
    });
  }

  async updateConsultation(id: number, dto: UpdateConsultationDto, user: JwtPayload): Promise<student_data> {
    await this.findOne(id, user);
    const { data_consulta, ...rest } = dto;
    return this.prisma.student_data.update({
      where: { id },
      data: { ...rest, data_consulta: new Date(data_consulta), consulta_concluida: true },
    });
  }

  async markGlassesDelivered(id: number, dto: UpdateGlassesDeliveryDto, user: JwtPayload): Promise<student_data> {
    await this.findOne(id, user);
    return this.prisma.student_data.update({
      where: { id },
      data: {
        data_entrega_oculos: new Date(dto.data_entrega_oculos),
        responsavel_entrega_oculos: dto.responsavel_entrega_oculos,
        entrega_oculos_concluida: dto.entrega_oculos_confirmada,
      },
    });
  }

  async transfer(id: number, dto: TransferStudentDto, user: JwtPayload): Promise<student_data> {
    const student = await this.findOne(id, user);
    const classroom = await this.prisma.classroom.findUnique({ where: { id: dto.classroom_fk } });
    if (!classroom) throw new NotFoundException('Turma não encontrada');
    if (classroom.school_fk !== student.school_fk)
      throw new BadRequestException('A turma de destino não pertence à mesma escola do aluno');
    if (dto.classroom_fk === student.classroom_fk)
      throw new BadRequestException('O aluno já está nesta turma');
    return this.prisma.student_data.update({ where: { id }, data: { classroom_fk: dto.classroom_fk } });
  }

  async remove(id: number, user: JwtPayload): Promise<void> {
    await this.findOne(id, user);
    await this.prisma.student_data.delete({ where: { id } });
  }
}

