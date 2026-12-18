import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';

export interface State { id: number; acronym: string; name: string }
export interface City { id: number; name: string; state_fk: number }

// Dados estáticos (códigos IBGE): mantidos em cache durante toda a sessão.
export const useStates = () =>
  useQuery({
    queryKey: ['locations', 'states'],
    queryFn: () => api.get<State[]>('/locations/states').then((r) => r.data),
    staleTime: Infinity,
  });

export interface CepLocation {
  cep: string;
  address: string | null;
  neighborhood: string | null;
  state: State | null;
  city: City | null;
  /** viacep = API de CEP; local = faixas de CEP (reserva, só cidade/estado). */
  source: 'viacep' | 'local';
}

/**
 * Endereço pelo CEP: ViaCEP pelo backend, com reserva nas faixas locais de CEP.
 * Retorna null só quando o CEP não existe (404); outros erros são repassados,
 * para não confundir falha do servidor com CEP inexistente.
 */
export const lookupCep = (cep: string): Promise<CepLocation | null> =>
  api.get<CepLocation>(`/locations/cep/${cep.replace(/\D/g, '')}`)
    .then((r) => r.data)
    .catch((error) => {
      if (error?.response?.status === 404) return null;
      throw error;
    });

export const useCities = (stateId?: number | null) =>
  useQuery({
    queryKey: ['locations', 'cities', stateId],
    queryFn: () => api.get<City[]>(`/locations/states/${stateId}/cities`).then((r) => r.data),
    enabled: !!stateId,
    staleTime: Infinity,
  });
