import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PrismaService } from '../prisma/prisma.service';

type ViaCepResponse = {
  cep?: string;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  ibge?: string;
  erro?: boolean | string;
};

export type CepResult = {
  cep: string;
  address: string | null;
  neighborhood: string | null;
  state: { id: number; acronym: string; name: string } | null;
  city: { id: number; name: string; state_fk: number } | null;
  /** viacep = API de CEP; local = faixa de CEP das cidades (reserva quando a API falha). */
  source: 'viacep' | 'local';
};

/**
 * Consulta o CEP no ViaCEP. O código IBGE retornado é o mesmo ID das tabelas city/state
 * (e do Meuben). Se a API estiver fora do ar ou não conhecer o CEP, usa as faixas locais.
 */
@Injectable()
export class CepService {
  private readonly logger = new Logger(CepService.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(private readonly prisma: PrismaService, config: ConfigService) {
    this.baseUrl = (config.get<string>('CEP_API_URL') || 'https://viacep.com.br/ws').replace(/\/+$/, '');
    this.timeoutMs = Number(config.get<string>('CEP_API_TIMEOUT_MS')) || 4000;
  }

  async lookup(cep: string): Promise<CepResult> {
    const remote = await this.fetchViaCep(cep);
    if (remote?.ibge) {
      const city = await this.prisma.city.findUnique({
        where: { id: Number(remote.ibge) },
        select: { id: true, name: true, state_fk: true, state: true },
      });
      if (city) {
        const { state, ...cityData } = city;
        return {
          cep,
          address: remote.logradouro?.trim() || null,
          neighborhood: remote.bairro?.trim() || null,
          state,
          city: cityData,
          source: 'viacep',
        };
      }
      this.logger.warn(`Cidade IBGE ${remote.ibge} do CEP nao existe na tabela local`);
    }

    const local = await this.lookupLocal(cep);
    if (local) {
      return {
        ...local,
        address: remote?.logradouro?.trim() || null,
        neighborhood: remote?.bairro?.trim() || null,
      };
    }
    throw new NotFoundException('CEP não encontrado');
  }

  /** null quando o ViaCEP não conhece o CEP ou está indisponível. */
  private async fetchViaCep(cep: string): Promise<ViaCepResponse | null> {
    try {
      const { data } = await axios.get<ViaCepResponse>(`${this.baseUrl}/${cep}/json/`, {
        timeout: this.timeoutMs,
      });
      if (!data || data.erro === true || data.erro === 'true') return null;
      return data;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status ?? error.code : 'UNKNOWN';
      this.logger.warn(`Consulta de CEP indisponivel (${status}); usando faixas locais`);
      return null;
    }
  }

  /** Faixas de CEP por cidade; nas sobreposições (ex.: São Paulo x Osasco) a mais estreita vence. */
  private async lookupLocal(cep: string): Promise<CepResult | null> {
    const matches = await this.prisma.city.findMany({
      where: { cep_initial: { lte: cep }, cep_final: { gte: cep } },
      select: { id: true, name: true, state_fk: true, cep_initial: true, cep_final: true, state: true },
    });
    if (!matches.length) return null;
    const width = (c: (typeof matches)[number]) => Number(c.cep_final) - Number(c.cep_initial);
    const best = matches.reduce((a, b) => (width(b) < width(a) ? b : a));
    return {
      cep,
      address: null,
      neighborhood: null,
      state: best.state,
      city: { id: best.id, name: best.name, state_fk: best.state_fk },
      source: 'local',
    };
  }
}
