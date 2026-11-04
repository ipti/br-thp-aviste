import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { MigrationSyncService } from './migration-sync.service';
import { MigrationService } from './migration.service';
import { PostMigrationDto } from './dto/post-migration.dto';

@ApiTags('migration')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@Controller('migration')
export class MigrationController {
  constructor(private readonly migrationService: MigrationService, private readonly syncService: MigrationSyncService) {}

  @Get('projects')
  @ApiOkResponse({ description: 'Lista de projetos disponíveis no meuben' })
  getProjects(): Promise<unknown> {
    return this.migrationService.getProjects();
  }

  @Put('sync')
  @ApiOkResponse({ description: 'Sincroniza a lista completa e ativa atualizacoes automaticas' })
  syncStudents(@Body() dto: PostMigrationDto): Promise<unknown> {
    return this.syncService.send(dto, true);
  }

  @Post('send')
  @ApiOkResponse({ description: 'Resultado do envio ao meuben' })
  sendStudents(@Body() dto: PostMigrationDto): Promise<unknown> {
    return this.syncService.send(dto);
  }
}
