require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios').default;
const { CepService } = require('../dist/locations/cep.service');
const { NotFoundException } = require('@nestjs/common');

const SE = { id: 28, acronym: 'SE', name: 'Sergipe' };
const ARACAJU = { id: 2800308, name: 'ARACAJU', state_fk: 28, cep_initial: '49000001', cep_final: '49099999', state: SE };
const SP = { id: 3550308, name: 'SAO PAULO', state_fk: 35, cep_initial: '01000000', cep_final: '09999999', state: {} };
const OSASCO = { id: 3534401, name: 'OSASCO', state_fk: 35, cep_initial: '06000000', cep_final: '06299999', state: {} };
const config = { get: () => undefined };

function service(cities = [ARACAJU]) {
  const prisma = { city: {
    findUnique: async ({ where }) => cities.find((c) => c.id === where.id) ?? null,
    findMany: async ({ where }) => cities.filter((c) =>
      c.cep_initial <= where.cep_initial.lte && c.cep_final >= where.cep_final.gte),
  } };
  return new CepService(prisma, config);
}
async function withViaCep(impl, fn) {
  const original = axios.get; axios.get = impl;
  try { return await fn(); } finally { axios.get = original; }
}

test('ViaCEP: cidade pelo codigo IBGE, com logradouro e bairro', async () => {
  const r = await withViaCep(async (url) => {
    assert.equal(url, 'https://viacep.com.br/ws/49039022/json/');
    return { data: { logradouro: 'Rua São Vicente', bairro: 'Marivan', uf: 'SE', ibge: '2800308' } };
  }, () => service().lookup('49039022'));
  assert.equal(r.source, 'viacep'); assert.equal(r.city.id, 2800308); assert.equal(r.state.id, 28);
  assert.equal(r.address, 'Rua São Vicente'); assert.equal(r.neighborhood, 'Marivan');
});

test('CEP desconhecido no ViaCEP ("erro": "true") usa a faixa local', async () => {
  const r = await withViaCep(async () => ({ data: { erro: 'true' } }), () => service().lookup('49043412'));
  assert.equal(r.source, 'local'); assert.equal(r.city.id, 2800308); assert.equal(r.address, null);
});

test('ViaCEP fora do ar usa a faixa local; faixa mais estreita vence', async () => {
  const r = await withViaCep(async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); },
    () => service([SP, OSASCO]).lookup('06010000'));
  assert.equal(r.source, 'local'); assert.equal(r.city.name, 'OSASCO');
});

test('CEP inexistente em ambos retorna 404', async () => {
  await withViaCep(async () => ({ data: { erro: true } }), () =>
    assert.rejects(service().lookup('99999999'), NotFoundException));
});
