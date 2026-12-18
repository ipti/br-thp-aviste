import * as yup from 'yup';
import { CEP_RE } from './profileOptions';

export interface AddressValues {
  cep: string;
  address: string;
  number: string;
  complement: string;
  neighborhood: string;
  state_fk: number | null;
  city_fk: number | null;
}

export const addressSchema = {
  cep:          yup.string().test('cep', 'Use 00000-000', (v) => !v || CEP_RE.test(v)),
  address:      yup.string().max(100, 'Máximo de 100 caracteres'),
  number:       yup.string().max(10, 'Máximo de 10 caracteres'),
  complement:   yup.string().max(100, 'Máximo de 100 caracteres'),
  neighborhood: yup.string().trim().required('Obrigatório').max(100, 'Máximo de 100 caracteres'),
  state_fk:     yup.number().nullable().required('Obrigatório'),
  city_fk:      yup.number().nullable().required('Obrigatório'),
};

/** Converte os valores do formulário para o formato da API (vazio vira null). */
export const addressPayload = (v: AddressValues) => ({
  cep:          v.cep || null,
  address:      v.address || null,
  number:       v.number || null,
  complement:   v.complement || null,
  neighborhood: v.neighborhood || null,
  state_fk:     v.state_fk ?? null,
  city_fk:      v.city_fk ?? null,
});
