import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsPositive, IsString, Matches, Min } from 'class-validator';

export class PostMigrationDto {
  @ApiProperty({ description: 'ID no Meuben para vincular uma turma ja migrada', required: false })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @IsPositive()
  idClassroom?: number;

  @ApiProperty({
    description: 'Cria uma nova turma no Meuben mesmo quando o lookup retorna REVIEW_REQUIRED '
      + '(alunos ja matriculados em outra turma do projeto/ano). Os alunos existentes passam a ter '
      + 'matricula tambem na nova turma. Nao se aplica a AMBIGUOUS. Somente em POST /migration/send.',
    required: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  forceCreate?: boolean;

  @ApiProperty({ description: 'ID do projeto no meuben', example: 123 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  project: number;

  @ApiProperty({ description: 'Nome da turma no meuben' })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: 'name nao pode conter apenas espacos' })
  name: string;

  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  year: number;

  @ApiProperty({ description: 'ID da turma no visao', example: 10, required: false })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @IsPositive()
  id?: number;

  @ApiProperty({
    description: 'Campo legado de ID da turma no visao (retrocompatibilidade)',
    example: 10,
    required: false,
  })
  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @IsPositive()
  classroom_fk?: number;
}
