import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateStudentDto } from './create-student.dto';

// Herda validações e transformações (CPF/telefone somente dígitos) do cadastro.
export class UpdateStudentDto extends PartialType(
  OmitType(CreateStudentDto, ['classroom_fk', 'school_fk'] as const),
) {}
