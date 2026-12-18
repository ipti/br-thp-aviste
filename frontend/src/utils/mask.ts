export type InputMask = 'cpf' | 'date' | 'crm' | 'phone' | 'cep';

/** Formata para exibição. CPF, telefone e CEP são gravados somente com dígitos. */
export function applyMask(raw: string | null | undefined, mask: InputMask): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (mask === 'cep') {
    return digits.slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
  }
  if (mask === 'cpf') {
    return digits
      .slice(0, 11)
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
  }
  if (mask === 'date') {
    return digits
      .slice(0, 8)
      .replace(/^(\d{2})(\d)/, '$1/$2')
      .replace(/^(\d{2})\/(\d{2})(\d)/, '$1/$2/$3');
  }
  if (mask === 'phone') {
    const d = digits.slice(0, 11);
    if (d.length <= 2)  return d.length ? `(${d}` : d;
    if (d.length <= 6)  return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }
  if (mask === 'crm') {
    const normalized = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const numberPart = normalized.replace(/[A-Z]/g, '').slice(0, 6);
    const statePart = normalized.replace(/[0-9]/g, '').slice(0, 2);
    return statePart ? `${numberPart}-${statePart}` : numberPart;
  }
  return raw;
}
