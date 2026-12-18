import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Kinship, StudentStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { DateOnly } from '../../common/decorators/date-only.decorator';
import {
  IsBoolean, IsEnum, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';

/** Remove mascara: mantem somente digitos; vazio vira null. */
const OnlyDigits = () => Transform(({ value }) => {
  if (value === null || value === undefined) return value;
  const digits = String(value).replace(/\D/g, '');
  return digits.length ? digits : null;
});

/** Texto opcional: aplica trim; vazio vira null. */
const OptionalText = () => Transform(({ value }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
});

const CPF = /^\d{11}$/;
const PHONE = /^\d{10,11}$/;

export class CreateStudentDto {
  @ApiProperty() @IsInt() @Min(0) classroom_fk: number;
  @ApiProperty() @IsInt() @Min(0) school_fk: number;

  @ApiProperty({ example: 'Maria da Silva' })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiProperty({
    example: '2015-03-15', type: String, format: 'date',
    description: 'YYYY-MM-DD (DD/MM/YYYY ainda é aceito durante a transição)',
  })
  @DateOnly({ notFuture: true })
  birthday: Date;

  @ApiPropertyOptional({ example: '12345678900', description: 'Somente dígitos (máscara é removida)' })
  @OnlyDigits()
  @IsOptional()
  @Matches(CPF, { message: 'cpf deve ter 11 dígitos' })
  cpf?: string | null;

  @ApiProperty({ description: '0=Masculino, 1=Feminino' })
  @IsInt()
  @Min(0)
  @Max(1)
  sex: number;

  @ApiProperty({ description: '0=Branca, 1=Preta, 2=Amarela, 3=Parda, 4=Indígena, 5=Não declarado' })
  @IsInt()
  @Min(0)
  @Max(5)
  color_race: number;

  @ApiProperty({ description: '0=Urbana, 1=Rural' })
  @IsInt()
  @Min(0)
  @Max(1)
  zone: number;

  @ApiProperty() @IsBoolean() deficiency: boolean;

  @ApiPropertyOptional({ description: 'Descrição da deficiência (ignorada quando deficiency=false)' })
  @OptionalText()
  @IsOptional()
  @IsString()
  deficiency_description?: string | null;

  @ApiPropertyOptional({ description: 'Manhã | Tarde | Noite | Integral' })
  @IsOptional()
  @IsString()
  turno?: string;

  @ApiProperty() @IsBoolean() permission: boolean;

  @ApiPropertyOptional({ enum: StudentStatus, default: StudentStatus.ACTIVE })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiPropertyOptional({ example: '79999999999', description: 'Somente dígitos (DDD + número)' })
  @OnlyDigits()
  @IsOptional()
  @Matches(PHONE, { message: 'telephone deve ter DDD + número (10 ou 11 dígitos)' })
  telephone?: string | null;

  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() responsable_name?: string | null;

  @ApiPropertyOptional({ example: '12345678900', description: 'Somente dígitos (máscara é removida)' })
  @OnlyDigits()
  @IsOptional()
  @Matches(CPF, { message: 'responsable_cpf deve ter 11 dígitos' })
  responsable_cpf?: string | null;

  @ApiPropertyOptional({ example: '79999999999', description: 'Somente dígitos (DDD + número)' })
  @OnlyDigits()
  @IsOptional()
  @Matches(PHONE, { message: 'responsable_telephone deve ter DDD + número (10 ou 11 dígitos)' })
  responsable_telephone?: string | null;

  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() responsable_email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() is_legal_responsible?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() image_sharing_not_authorized?: boolean;

  @ApiPropertyOptional({ enum: Kinship, description: 'Parentesco do responsável. Obrigatório para menores de idade' })
  @IsOptional()
  @IsEnum(Kinship)
  kinship?: Kinship | null;

  @ApiPropertyOptional({ description: 'Descrição complementar do parentesco' })
  @OptionalText()
  @IsOptional()
  @IsString()
  kinship_description?: string | null;

  @ApiPropertyOptional({ example: '49000000', description: 'Somente dígitos' })
  @OnlyDigits()
  @IsOptional()
  @Matches(/^\d{8}$/, { message: 'cep deve ter 8 dígitos' })
  cep?: string | null;

  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(100) address?: string | null;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(10) number?: string | null;
  @ApiPropertyOptional() @OptionalText() @IsOptional() @IsString() @MaxLength(100) complement?: string | null;
  @ApiProperty({ description: 'Bairro ou povoado' })
  @OptionalText()
  @IsString({ message: 'Bairro/povoado é obrigatório' })
  @MaxLength(100)
  neighborhood: string;

  @ApiProperty({ example: 28, description: 'Código IBGE do estado' })
  @IsInt({ message: 'Estado é obrigatório' })
  @Min(1)
  state_fk: number;

  @ApiProperty({ example: 2800308, description: 'Código IBGE da cidade' })
  @IsInt({ message: 'Cidade é obrigatória' })
  @Min(1)
  city_fk: number;
}
