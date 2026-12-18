require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseDateOnly, toDateOnly, todayDateOnly, ageAt, isMinor, startOfLocalDay, endOfLocalDay,
} = require('../dist/common/dates');
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { CreateClassroomDto } = require('../dist/classrooms/dto/create-classroom.dto');
const { UpdateConsultationDto } = require('../dist/students/dto/update-consultation.dto');

const d = (iso) => new Date(`${iso}T00:00:00.000Z`);

test('parseDateOnly accepts YYYY-MM-DD and DD/MM/YYYY, rejecting impossible dates', () => {
  assert.equal(parseDateOnly('2014-03-15').toISOString(), '2014-03-15T00:00:00.000Z');
  assert.equal(parseDateOnly(' 15/03/2014 ').toISOString(), '2014-03-15T00:00:00.000Z');
  assert.equal(parseDateOnly('2024-02-29').toISOString(), '2024-02-29T00:00:00.000Z');
  for (const invalid of ['31/02/2014', '2023-02-29', '2014-13-01', '15-03-2014', '2014/03/15', '', null, undefined]) {
    assert.equal(parseDateOnly(invalid), null, String(invalid));
  }
  assert.equal(toDateOnly(d('2014-03-15')), '2014-03-15');
});

test('ageAt counts complete years, including birthday on the day and 29/02', () => {
  assert.equal(ageAt(d('2008-12-18'), d('2026-12-18')), 18);
  assert.equal(ageAt(d('2008-12-19'), d('2026-12-18')), 17);
  assert.equal(ageAt(d('2008-02-29'), d('2026-02-28')), 17);
  assert.equal(ageAt(d('2008-02-29'), d('2026-03-01')), 18);
  assert.equal(isMinor(d('2008-12-19'), d('2026-12-18')), true);
  assert.equal(isMinor(d('2008-12-18'), d('2026-12-18')), false);
});

test('today and day boundaries follow Brasilia, not UTC', () => {
  // 01:30 UTC de 19/12 ainda é 18/12 em Brasília.
  assert.equal(toDateOnly(todayDateOnly(new Date('2026-12-19T01:30:00.000Z'))), '2026-12-18');
  assert.equal(startOfLocalDay('2026-04-01').toISOString(), '2026-04-01T03:00:00.000Z');
  assert.equal(endOfLocalDay('2026-04-01').toISOString(), '2026-04-02T02:59:59.999Z');
});

test('DateOnly DTO converts to Date and rejects invalid or future dates', async () => {
  const ok = plainToInstance(UpdateConsultationDto, {
    data_consulta: '2026-04-28', crm_medico: '1', nome_medico: 'Dr', precisa_oculos: 'sim',
  });
  assert.ok(ok.data_consulta instanceof Date);
  assert.equal(ok.data_consulta.toISOString(), '2026-04-28T00:00:00.000Z');
  const props = async (value) =>
    (await validate(plainToInstance(UpdateConsultationDto, { data_consulta: value })))
      .filter((e) => e.property === 'data_consulta');
  assert.equal((await props('2026-04-28')).length, 0);
  assert.equal((await props('31/02/2026')).length, 1);
  assert.equal((await props('2999-01-01')).length, 1);
});

test('classroom year accepts numbers and numeric text, rejecting other values', async () => {
  const errors = async (year) =>
    (await validate(plainToInstance(CreateClassroomDto, { name: 'T', school_fk: 1, year })))
      .filter((e) => e.property === 'year');
  assert.equal(plainToInstance(CreateClassroomDto, { year: '2026' }).year, 2026);
  assert.equal(plainToInstance(CreateClassroomDto, { year: '' }).year, null);
  assert.equal((await errors(2026)).length, 0);
  assert.equal((await errors('2026')).length, 0);
  assert.equal((await errors('20x6')).length, 1);
  assert.equal((await errors(1800)).length, 1);
});
