import { Injectable } from '@nestjs/common';
import { student_data } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SchoolReportDto } from './dto/general-report-response.dto';
import { GeneralReportFilterDto } from './dto/general-report-filter.dto';
import { endOfLocalDay, parseDateOnly, startOfLocalDay } from '../common/dates';

/** Campo DATE (meia-noite UTC) dentro do período, inclusive nas pontas. */
function inDateRange(value: Date | null, start: string, end: string): boolean {
  const from = parseDateOnly(start.slice(0, 10));
  const to = parseDateOnly(end.slice(0, 10));
  return !!value && !!from && !!to && value >= from && value <= to;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async generalReport(filter?: GeneralReportFilterDto): Promise<SchoolReportDto[]> {
    const schools = await this.prisma.school.findMany({
      where: filter?.schoolIds?.length ? { id: { in: filter.schoolIds } } : undefined,
      orderBy: { name: 'asc' },
    });

    return Promise.all(
      schools.map(async (school) => {
        const [allStudents, countClassroom] = await Promise.all([
          this.prisma.student_data.findMany({ where: { school_fk: school.id } }),
          this.prisma.classroom.count({ where: { school_fk: school.id } }),
        ]);

        const students = filter ? this.applyFilter(allStudents, filter) : allStudents;

        return {
          schoolId: school.id,
          school: school.name,
          countClassroom,
          countRegister: students.length,
          countQuestianarioPais: this.countQuestionnaire(students),
          countRegisterTriados: this.countTriaged(students),
          countForwardedConsultation: students.filter((s) => s.points >= 5).length,
          countConsultationCompleted: students.filter((s) => s.consulta_concluida).length,
          countReceitaOculosCompleted: this.countPrescription(students),
          countEntregaOculosCompleted: students.filter((s) => s.entrega_oculos_concluida).length,
        };
      }),
    );
  }

  private applyFilter(students: student_data[], f: GeneralReportFilterDto): student_data[] {
    return students.filter((s) => {
      // createdAt tem horário: o período é contado em dias de Brasília.
      if (f.startDate && f.endDate) {
        const start = startOfLocalDay(f.startDate);
        const end = endOfLocalDay(f.endDate);
        if (s.createdAt < start || s.createdAt > end) return false;
      }
      if (f.triagemStart && f.triagemEnd && !inDateRange(s.data_triagem, f.triagemStart, f.triagemEnd)) return false;
      if (f.consultaStart && f.consultaEnd && !inDateRange(s.data_consulta, f.consultaStart, f.consultaEnd)) return false;
      if (f.entregaStart && f.entregaEnd && !inDateRange(s.data_entrega_oculos, f.entregaStart, f.entregaEnd)) return false;
      return true;
    });
  }

  private countQuestionnaire(students: student_data[]): number {
    return students.filter(
      (s) =>
        s.questionario_pais_concluido ||
        (s.horas_atividades_ao_ar_livre !== null && s.horas_uso_aparelhos_eletronicos !== null),
    ).length;
  }

  private countTriaged(students: student_data[]): number {
    return students.filter(
      (s) =>
        s.triagem_concluida ||
        (s.acuidade_triagem_direito &&
          s.acuidade_triagem_esquerdo &&
          s.test_cover &&
          s.test_mancha_branca &&
          s.test_movimento_ocular),
    ).length;
  }

  private countPrescription(students: student_data[]): number {
    return students.filter(
      (s) =>
        s.receita_oculos_concluida ||
        (s.receita_esferico_od && s.receita_cilindrico_od),
    ).length;
  }
}
