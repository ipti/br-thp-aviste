import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, MinLength } from 'class-validator';
import { DateOnly } from '../../common/decorators/date-only.decorator';

export class UpdateGlassesDeliveryDto {
  @ApiProperty({ example: '2026-05-08', type: String, format: 'date', description: 'YYYY-MM-DD' })
  @DateOnly({ notFuture: true })
  data_entrega_oculos: Date;

  @ApiProperty({ example: 'Maria da Silva' })
  @IsString()
  @MinLength(2)
  responsavel_entrega_oculos: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  entrega_oculos_confirmada: boolean;
}
