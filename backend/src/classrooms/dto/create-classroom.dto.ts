import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsPositive, IsString, Max, Min, MinLength } from 'class-validator';

export class CreateClassroomDto {
  @ApiProperty({ example: '5º Ano A' })
  @IsString()
  @MinLength(1)
  name: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  @IsPositive()
  school_fk: number;

  @ApiPropertyOptional({ example: 2026 })
  @IsOptional()
  // "2026" (texto) ainda é aceito durante a transição; vazio vira null.
  @Transform(({ value }) =>
    value === '' || value === null ? null
      : typeof value === 'string' && /^\s*\d+\s*$/.test(value) ? Number(value) : value)
  @IsInt({ message: 'year deve ser um ano com 4 dígitos' })
  @Min(1900, { message: 'year deve ser maior ou igual a 1900' })
  @Max(2200, { message: 'year deve ser menor ou igual a 2200' })
  year?: number | null;
}
