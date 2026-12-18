import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { DateOnly } from '../../common/decorators/date-only.decorator';

const ACUIDADE = ['1', '2', '3', '4', '5', '6', '7', 'nenhum'] as const;

export class UpdateScreeningDto {
  @ApiProperty({ enum: ACUIDADE, description: 'Resultado da acuidade — 1 (20/100, pior) a 7 (20/20, melhor) ou nenhum' })
  @IsIn(ACUIDADE)
  acuidade_triagem_direito: string;

  @ApiProperty({ enum: ACUIDADE })
  @IsIn(ACUIDADE)
  acuidade_triagem_esquerdo: string;

  @ApiProperty({ description: '"0"=Passou, "1"=Falhou' })
  @IsIn(['0', '1'])
  test_cover: string;

  @ApiProperty({ description: '"0"=Passou, "1"=Falhou' })
  @IsIn(['0', '1'])
  test_movimento_ocular: string;

  @ApiProperty({ description: '"0"=Passou, "1"=Falhou' })
  @IsIn(['0', '1'])
  test_mancha_branca: string;

  @ApiProperty({ description: '"0"=Não, "1"=Sim' })
  @IsIn(['0', '1'])
  atendimento_oftalmologico_previo: string;

  @ApiPropertyOptional({ description: 'Observações livres da triagem visual' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao_triagem?: string;

  @ApiPropertyOptional({ description: 'Data da triagem (YYYY-MM-DD)' })
  @IsOptional()
  @DateOnly({ notFuture: true })
  data_triagem?: Date;
}
