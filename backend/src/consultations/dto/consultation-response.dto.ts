import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ConsultationItemDto {
  @ApiProperty() schoolId: number;
  @ApiProperty() school: string;
  @ApiProperty() classroomId: number;
  @ApiProperty() classroom: string;
  @ApiProperty() studentDataId: number;
  @ApiProperty() studentName: string;
  @ApiProperty({ example: '2015-03-15', description: 'YYYY-MM-DD' }) birthday: string;
  @ApiProperty() points: number;
  @ApiProperty() priority: string;
  @ApiPropertyOptional() precisaOculos?: string | null;
  @ApiProperty() recebiuOculos: boolean;
  @ApiPropertyOptional() acuidadeDireito?: string | null;
  @ApiPropertyOptional() acuidadeEsquerdo?: string | null;
}
