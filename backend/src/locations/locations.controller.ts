import {
  BadRequestException, Controller, Get, NotFoundException, Param, ParseIntPipe, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { CepResult, CepService } from './cep.service';

/** Estados e cidades locais (códigos IBGE, iguais aos do Meuben), sem depender da API do Meuben. */
@ApiTags('locations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('locations')
export class LocationsController {
  constructor(private readonly prisma: PrismaService, private readonly cepService: CepService) {}

  @Get('states')
  @ApiOkResponse({ description: 'Lista de estados ordenada pelo nome' })
  states() {
    return this.prisma.state.findMany({ orderBy: { name: 'asc' } });
  }

  @Get('cep/:cep')
  @ApiOkResponse({
    description: 'Endereço do CEP pelo ViaCEP (cidade pelo código IBGE). '
      + 'Se a API falhar, usa as faixas locais de CEP (somente cidade e estado). 404 se não encontrado.',
  })
  byCep(@Param('cep') raw: string): Promise<CepResult> {
    const cep = raw.replace(/\D/g, '');
    if (cep.length !== 8) throw new BadRequestException('CEP deve ter 8 dígitos');
    return this.cepService.lookup(cep);
  }

  @Get('states/:id/cities')
  @ApiOkResponse({ description: 'Cidades do estado, ordenadas pelo nome' })
  async cities(@Param('id', ParseIntPipe) id: number) {
    const state = await this.prisma.state.findUnique({ where: { id } });
    if (!state) throw new NotFoundException('Estado não encontrado');
    return this.prisma.city.findMany({
      where: { state_fk: id },
      select: { id: true, name: true, state_fk: true },
      orderBy: { name: 'asc' },
    });
  }
}
