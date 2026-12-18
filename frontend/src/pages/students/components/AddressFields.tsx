import { useRef, useState } from 'react';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { lookupCep, useCities, useStates } from '../../../features/locations/useLocations';
import type { AddressValues } from '../utils/address';

interface Props {
  idPrefix: string;
  values: AddressValues;
  errors: Partial<Record<keyof AddressValues, string>>;
  touched: Partial<Record<keyof AddressValues, boolean>>;
  setField: (field: keyof AddressValues, value: unknown) => void;
}

/** Campos de endereço; renderizados dentro do grid do formulário pai. */
export const AddressFields = ({ idPrefix, values, errors, touched, setField }: Props) => {
  const { data: states = [], isLoading: loadingStates } = useStates();
  const { data: cities = [], isLoading: loadingCities } = useCities(values.state_fk);
  const [cepStatus, setCepStatus] = useState<'idle' | 'loading' | 'not_found' | 'error'>('idle');
  const latestCep = useRef('');
  const err = (f: keyof AddressValues) => (touched[f] ? errors[f] : undefined);

  // CEP completo: preenche estado, cidade, logradouro e bairro (ViaCEP; reserva local só cidade/estado).
  const onCepChange = async (value: string) => {
    setField('cep', value);
    const digits = value.replace(/\D/g, '');
    latestCep.current = digits;
    if (digits.length !== 8) { setCepStatus('idle'); return; }
    setCepStatus('loading');
    let found: Awaited<ReturnType<typeof lookupCep>>;
    try {
      found = await lookupCep(digits);
    } catch {
      if (latestCep.current === digits) setCepStatus('error');
      return;
    }
    if (latestCep.current !== digits) return; // usuário continuou digitando
    if (!found) { setCepStatus('not_found'); return; }
    setCepStatus('idle');
    if (found.state) setField('state_fk', found.state.id);
    setField('city_fk', found.city?.id ?? null);
    // CEP de cidade inteira (sem logradouro) não apaga o que o usuário já digitou.
    if (found.address) setField('address', found.address);
    if (found.neighborhood) setField('neighborhood', found.neighborhood);
  };

  return (
    <>
      <Input
        id={`${idPrefix}-cep`}
        label={cepStatus === 'loading' ? 'CEP (buscando...)' : 'CEP'}
        value={values.cep}
        onChange={onCepChange}
        error={err('cep') ?? (cepStatus === 'not_found'
          ? 'CEP não encontrado. Selecione estado e cidade'
          : cepStatus === 'error'
            ? 'Não foi possível consultar o CEP agora. Selecione estado e cidade'
            : undefined)}
        placeholder="00000-000"
        mask="cep"
      />
      <Select
        id={`${idPrefix}-state_fk`}
        label="Estado"
        value={values.state_fk}
        onChange={(v) => {
          setField('state_fk', v === null ? null : Number(v));
          setField('city_fk', null);
        }}
        options={states.map((s) => ({ label: s.name, value: s.id }))}
        placeholder={loadingStates ? 'Carregando...' : 'Selecione'}
        error={err('state_fk')}
        required
      />
      <Select
        id={`${idPrefix}-city_fk`}
        label="Cidade"
        value={values.city_fk}
        onChange={(v) => setField('city_fk', v === null ? null : Number(v))}
        options={cities.map((c) => ({ label: c.name, value: c.id }))}
        placeholder={!values.state_fk ? 'Selecione o estado' : loadingCities ? 'Carregando...' : 'Selecione'}
        disabled={!values.state_fk}
        error={err('city_fk')}
        required
      />
      <Input
        id={`${idPrefix}-neighborhood`}
        label="Bairro/Povoado"
        value={values.neighborhood}
        onChange={(v) => setField('neighborhood', v)}
        error={err('neighborhood')}
        required
      />
      <Input
        id={`${idPrefix}-address`}
        label="Logradouro"
        value={values.address}
        onChange={(v) => setField('address', v)}
        error={err('address')}
        placeholder="Rua, avenida..."
      />
      <Input
        id={`${idPrefix}-number`}
        label="Número"
        value={values.number}
        onChange={(v) => setField('number', v)}
        error={err('number')}
      />
      <Input
        id={`${idPrefix}-complement`}
        label="Complemento"
        value={values.complement}
        onChange={(v) => setField('complement', v)}
        error={err('complement')}
      />
    </>
  );
};
