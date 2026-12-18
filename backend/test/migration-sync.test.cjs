require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MigrationSyncService, nextMeubenSyncAt } = require('../dist/migration/migration-sync.service');
const { MigrationService } = require('../dist/migration/migration.service');
const { ConflictException } = require('@nestjs/common');
const axios = require('axios').default;
const config = { getOrThrow: key => key === 'MIGRATION_TOKEN' ? 'test-token' : 'https://example.invalid', get: () => undefined };
function student(overrides = {}) {
  return { id: 1, classroom_fk: 10, name: 'Ana', birthday: new Date('2014-03-15T00:00:00.000Z'), cpf: null,
    sex: 1, color_race: 3, zone: 0, deficiency: false, meuben_id: null, meuben_thp_id: null, ...overrides };
}
function fixture(overrides = {}, initialStudents = [student()]) {
  const state = { id: 10, name: 'Turma A', year: 2026, meuben_id: 90, meuben_project: 2,
    meuben_name: 'Turma A', meuben_source_name: 'Turma A', meuben_source_year: 2026, meuben_year: 2026,
    meuben_lock_until: null, meuben_synced_hash: null, ...overrides };
  const rows = initialStudents;
  const calls = [];
  const prisma = {
    meuben_terms_cache: { updateMany: async () => ({ count: 0 }) },
    classroom: {
      updateMany: async ({where, data}) => {
        if (where.OR && state.meuben_lock_until && state.meuben_lock_until > new Date()) return {count:0};
        if (where.meuben_lock && state.meuben_lock !== where.meuben_lock) return {count:0};
        Object.assign(state,data); return {count:1};
      },
      findUnique: async ({where}) => where.meuben_id ? (state.meuben_id === where.meuben_id ? {...state} : null) : {...state},
      findMany: async () => state.meuben_id ? [{id:10}] : [],
      update: async ({data}) => Object.assign(state,data),
    },
    student_data: {
      findMany: async ({where}) => rows.filter(row => row.classroom_fk === where.classroom_fk).map(row => ({...row})),
      updateMany: async ({where, data}) => { const row = rows.find(row => row.id === where.id); if(row) Object.assign(row,data); return {count:row?1:0}; },
    },
    $transaction: async fn => fn(prisma),
  };
  const client = new MigrationService(prisma,config);
  client.lookup = async () => ({status:'MATCHED',idClassroom:90});
  client.sendStudents = async () => { throw Error('Unexpected creation'); };
  client.sync = async (id,payload) => {
    calls.push({id,payload});
    return {idClassroom:id, registration:payload.registration.map((row,i) => ({id:row.id || 501+i,thp_id:row.thp_id || '20261100501'}))};
  };
  return { state,rows,calls,client,prisma,service:new MigrationSyncService(prisma,client) };
}
const dto = {id:10,project:2,name:'Turma A',year:2026};
test('complete roster, optional CPF, exact dates, IDs saved by order, and unchanged snapshots skipped',async () => {
  const f=fixture({},[student(),student({id:2,name:'Bia',meuben_id:700,meuben_thp_id:'THP700'})]);
  await f.service.send(dto,true);
  assert.equal(f.calls[0].payload.registration.length,2);
  assert.equal(f.calls[0].payload.registration[0].birthday,'2014-03-15');
  assert.equal(f.calls[0].payload.registration[0].cpf,null);
  assert.equal(f.calls[0].payload.registration[0].sex,2);
  assert.equal(f.rows[0].meuben_id,501);
  assert.equal(f.rows[1].meuben_id,700);
  assert.equal(f.calls[0].payload.registration[0].enrollment_status,undefined);
  await f.service.tick(); assert.equal(f.calls.length,1);
  f.rows[0].name='Ana corrigida'; await f.service.tick();
  assert.equal(f.calls[1].payload.registration[0].id,501);
  assert.equal(f.calls[1].payload.registration[0].name,'Ana corrigida');
});
test('last student removed sends an empty full roster',async () => {
  const f=fixture(); await f.service.send(dto,true); f.rows.length=0;
  await f.service.tick(); assert.deepEqual(f.calls[1].payload.registration,[]);
});
test('transfer retains global IDs in destination while source becomes empty',async () => {
  const f=fixture({},[student({meuben_id:501,meuben_thp_id:'THP501',classroom_fk:11})]);
  await f.service.send(dto,true); assert.deepEqual(f.calls[0].payload.registration,[]);
  f.rows[0].classroom_fk=10; await f.service.tick();
  assert.equal(f.calls[1].payload.registration[0].id,501);
  assert.equal(f.calls[1].payload.registration[0].thp_id,'THP501');
});
test('unmapped classroom uses lookup once; ambiguous lookup never creates or syncs',async () => {
  const f=fixture({meuben_id:null,meuben_project:null});
  let lookups=0;
  f.client.lookup=async()=>{lookups++;return {status:'MATCHED',idClassroom:90};};
  await f.service.send(dto,true); assert.equal(f.state.meuben_id,90);
  await f.service.send(dto,true);
  assert.equal(lookups,1);
  assert.equal(f.calls[1].id,90);
  const g=fixture({meuben_id:null,meuben_project:null});
  g.client.lookup=async()=>({status:'AMBIGUOUS',idClassroom:null});
  await assert.rejects(g.service.send(dto,true), ConflictException);
  assert.equal(g.calls.length,0); assert.equal(g.state.meuben_id,null);
});
test('review required without same-name classroom names the classroom and students already enrolled',async()=>{
  const f=fixture({meuben_id:null,meuben_project:null},[student(),student({id:2,name:'Bia'})]);
  f.client.lookup=async()=>({status:'REVIEW_REQUIRED',idClassroom:null,totalCandidates:1,candidates:[
    {idClassroom:55,name:'Turma Antiga',year:2026,active:true,nameMatches:false,matchedRegistrations:1,totalRegistrations:12,matchedStudents:[1]},
  ]});
  let creations=0; f.client.sendStudents=async()=>{creations++;return {idClassroom:1};};
  const error=await f.service.send(dto).catch(e=>e);
  assert.ok(error instanceof ConflictException);
  const body=error.getResponse();
  assert.match(body.message,/Nao existe turma "Turma A".*"Turma Antiga" \(ID 55\): Bia/);
  assert.equal(body.lookupStatus,'REVIEW_REQUIRED');
  assert.deepEqual(body.candidates[0].students,[{student_id:2,name:'Bia'}]);
  assert.deepEqual(body.options.map(o=>o.action),['LINK','FORCE_CREATE','FIX_DATA']);
  assert.equal(body.options[0].idClassroom,55);
  assert.equal(creations,0); assert.equal(f.calls.length,0);
});
test('forceCreate creates despite REVIEW_REQUIRED, never despite AMBIGUOUS or on sync-only',async()=>{
  const review={status:'REVIEW_REQUIRED',idClassroom:null,candidates:[
    {idClassroom:55,project:2,projectName:'Projeto X',name:'Turma Antiga',year:2026,active:true,nameMatches:false,
     matchedRegistrations:1,totalRegistrations:12,matchedStudents:[0]}]};
  const f=fixture({meuben_id:null,meuben_project:null});
  f.client.lookup=async()=>review;
  let creations=0; f.client.sendStudents=async()=>{creations++;return {idClassroom:123};};
  const error=await f.service.send(dto).catch(e=>e);
  assert.match(error.getResponse().message,/projeto 2 - Projeto X, ano 2026.*"Turma Antiga" \(ID 55, projeto Projeto X\): Ana/);
  assert.equal(error.getResponse().projectName,'Projeto X');
  await assert.rejects(f.service.send({...dto,forceCreate:true},true),ConflictException);
  assert.equal(creations,0);
  await f.service.send({...dto,forceCreate:true});
  assert.equal(creations,1); assert.equal(f.state.meuben_id,123); assert.equal(f.calls[0].id,123);
  const g=fixture({meuben_id:null,meuben_project:null});
  g.client.lookup=async()=>({status:'AMBIGUOUS',idClassroom:null,candidates:[]});
  g.client.sendStudents=async()=>{throw Error('Unexpected creation');};
  const ambiguous=await g.service.send({...dto,forceCreate:true}).catch(e=>e);
  assert.ok(ambiguous instanceof ConflictException);
  assert.ok(!ambiguous.getResponse().options.some(o=>o.action==='FORCE_CREATE'));
});
test('review required with same-name classroom lists the missing students',async()=>{
  const f=fixture({meuben_id:null,meuben_project:null},[student(),student({id:2,name:'Bia'})]);
  f.client.lookup=async()=>({status:'REVIEW_REQUIRED',idClassroom:null,candidates:[
    {idClassroom:56,name:'Turma A',year:2026,active:true,nameMatches:true,matchedRegistrations:1,totalRegistrations:1,matchedStudents:[0]},
  ]});
  const error=await f.service.send(dto,true).catch(e=>e);
  assert.match(error.getResponse().message,/"Turma A" \(ID 56\) tem o mesmo nome, mas 1 de 2 .*\(Bia\)/);
});
test('explicit remote ID bypasses lookup and project changes are refused',async()=>{
  const f=fixture({meuben_id:null,meuben_project:null});
  f.client.lookup=async()=>{throw Error('Unexpected lookup');};
  await f.service.send({...dto,idClassroom:123},true); assert.equal(f.state.meuben_id,123);
  await assert.rejects(f.service.send({...dto,project:4},true),ConflictException);
  assert.equal(f.calls.length,1);
});
test('remote conflict keeps snapshot pending and next tick retries',async()=>{
  const f=fixture(); const sync=f.client.sync;
  f.client.sync=async()=>{throw new ConflictException('Conflict');};
  await assert.rejects(f.service.send(dto,true),ConflictException);
  assert.equal(f.state.meuben_synced_hash,null); assert.ok(f.state.meuben_sync_error);
  assert.equal(f.state.meuben_lock,null);
  f.client.sync=sync; await f.service.tick(); assert.equal(f.calls.length,1); assert.equal(f.state.meuben_sync_error,null);
});
test('database lease rejects overlapping sync and permits retry after expiration',async()=>{
  const f=fixture({meuben_lock_until:new Date(Date.now()+60000)});
  await assert.rejects(f.service.send(dto,true),ConflictException);
  f.state.meuben_lock_until=new Date(0); await f.service.send(dto,true); assert.equal(f.calls.length,1);
});
test('source changes during remote request are not acknowledged as sent',async()=>{
  const f=fixture(); const sync=f.client.sync;
  f.client.sync=async(...args)=>{ const result=await sync(...args); f.rows[0].name='Novo nome'; return result; };
  await f.service.send(dto,true); f.client.sync=sync; await f.service.tick();
  assert.equal(f.calls[1].payload.registration[0].name,'Novo nome');
});
test('custom destination name/year retained until source changes',async()=>{
  const f=fixture(); await f.service.send({...dto,name:'Escola - Turma A',year:2025},true);
  await f.service.tick(); assert.equal(f.calls.length,1);
  f.state.name='Turma B'; f.state.year=2027; await f.service.tick();
  assert.equal(f.calls[1].payload.name,'Turma B'); assert.equal(f.calls[1].payload.year,2027);
});
test('birthday DATE is sent to Meuben as YYYY-MM-DD and minority uses the real date',()=>{
  const f=fixture();
  assert.equal(f.client.mapStudent(student(),true).birthday,'2014-03-15');
  // Adulto sem telefone: erro; menor sem responsável: erro de responsável (envio inicial).
  const adult=f.client.mapStudent(student({birthday:new Date('1990-01-01T00:00:00.000Z'),telephone:null}),false);
  assert.ok(adult.errors.includes('telephone'));
  const minor=f.client.mapStudent(student({cpf:'52998224725'}),false);
  assert.ok(minor.errors.includes('responsable_name'));
});
test('invalid local student aborts before calling remote; omitted remote fields stay omitted',async()=>{
  const f=fixture({},[student({sex:7})]);
  await assert.rejects(f.service.send(dto,true)); assert.equal(f.calls.length,0);
  const mapped=f.client.mapStudent(student(),true);
  assert.equal(mapped.status,'ACTIVE'); assert.equal(mapped.avatar_url,undefined);
  assert.equal(mapped.enrollment_status,undefined);
  for (const field of ['kinship','kinship_description','cep','address','number','complement',
    'neighborhood','state_fk','city_fk','deficiency_description','date_registration']) {
    assert.equal(field in mapped,false,field+' vazio deve ser omitido');
  }
});
test('color_race and zone are converted to Meuben codes',()=>{
  const f=fixture();
  // Aviste 0 Branca,1 Preta,2 Amarela,3 Parda,4 Indigena,5 Nao declarado -> Meuben
  const colors=[0,1,2,3,4,5].map(c=>f.client.mapStudent(student({color_race:c}),true).color_race);
  assert.deepEqual(colors,[1,2,4,3,5,0]);
  // Aviste 0 Urbana,1 Rural -> Meuben 2 Urbana,1 Rural
  assert.equal(f.client.mapStudent(student({zone:0}),true).zone,2);
  assert.equal(f.client.mapStudent(student({zone:1}),true).zone,1);
  assert.deepEqual(f.client.mapStudent(student({zone:2}),true).errors,['zone']);
  assert.deepEqual(f.client.mapStudent(student({color_race:6}),true).errors,['color_race']);
});
test('new profile fields are sent; create payload keeps only fields Meuben POST accepts',()=>{
  const f=fixture();
  const createdAt=new Date('2026-11-04T12:00:00.000Z');
  const mapped=f.client.mapStudent(student({cpf:'123.456.789-00',telephone:'(79) 99999-1234',
    deficiency:true,deficiency_description:' Baixa visão ',kinship:'MAE',kinship_description:'Avó materna',
    cep:'49000000',address:'Rua A',number:'10',complement:null,neighborhood:'Centro',state_fk:28,city_fk:2800308,
    status:'INACTIVE',createdAt}),true);
  assert.equal(mapped.cpf,'12345678900'); assert.equal(mapped.telephone,'79999991234');
  assert.equal(mapped.deficiency_description,'Baixa visão'); assert.equal(mapped.kinship,'MAE');
  assert.equal(mapped.status,'INACTIVE'); assert.equal(mapped.date_registration,createdAt.toISOString());
  assert.equal(mapped.city_fk,2800308); assert.equal('complement' in mapped,false);
  const create=f.client.toCreateRegistration(mapped);
  assert.deepEqual(Object.keys(create).sort(),['color_race','cpf','deficiency','deficiency_description','image_sharing_not_authorized',
    'is_legal_responsible','kinship','name','responsable_cpf','responsable_email','responsable_name',
    'responsable_telephone','sex','telephone','birthday','zone'].sort());
  // descricao so vai quando ha deficiencia
  assert.equal('deficiency_description' in f.client.mapStudent(student({deficiency_description:'x'}),true),false);
});
test('values Meuben would reject are reported before sending',()=>{
  const f=fixture();
  assert.deepEqual(f.client.mapStudent(student({cpf:'1234567890'}),true).errors,['cpf']);
  assert.deepEqual(f.client.mapStudent(student({telephone:'+55 (79) 99999-1234'}),true).errors,['telephone']);
  assert.deepEqual(f.client.mapStudent(student({name:'A'.repeat(101)}),true).errors,['name']);
});
test('PUT uses the sync URL, query authentication, and preserves remote 409',async()=>{
  const original=axios.put;
  try {
    const f=fixture(); const real=new MigrationService(f.prisma,config); let request;
    axios.put=async(...args)=>{request=args;return {data:{idClassroom:90,registration:[]}};};
    await real.sync(90,{registration:[]});
    assert.equal(request[0],'https://example.invalid/migration-bff/classroom/90/sync');
    assert.equal(request[2].params.token,'test-token');
    axios.put=async()=>{throw {isAxiosError:true,response:{status:409}};};
    await assert.rejects(real.sync(90,{registration:[]}),ConflictException);
  } finally {axios.put=original;}
});

test('new migration persists remote classroom ID even when first sync fails',async()=>{
  const f=fixture({meuben_id:null,meuben_project:null}); let creations=0;
  f.client.lookup=async()=>({status:'NOT_FOUND',idClassroom:null});
  f.client.sendStudents=async()=>{creations++;return {idClassroom:123};};
  const sync=f.client.sync; f.client.sync=async()=>{throw new ConflictException('retry');};
  await assert.rejects(f.service.send(dto),ConflictException);
  assert.equal(f.state.meuben_id,123);
  f.client.sync=sync; await f.service.tick();
  assert.equal(creations,1); assert.equal(f.rows[0].meuben_id,501);
});
test('unexpected response does not acknowledge snapshot or overwrite student IDs',async()=>{
  const f=fixture();f.client.sync=async()=>({idClassroom:90,registration:[]});
  await assert.rejects(f.service.send(dto,true),ConflictException);
  assert.equal(f.state.meuben_synced_hash,null); assert.equal(f.rows[0].meuben_id,null);
});
test('explicit ID already linked to another local classroom never reaches remote sync',async()=>{
  const f=fixture({meuben_id:null,meuben_project:null});
  const find=f.prisma.classroom.findUnique;
  f.prisma.classroom.findUnique=async args=>args.where.meuben_id ? {id:11,meuben_id:123} : find(args);
  await assert.rejects(f.service.send({...dto,idClassroom:123},true),ConflictException);
  assert.equal(f.calls.length,0);
});

test('daily schedule resolves the next midnight in Sao Paulo, including month/year boundaries',()=>{
  for (const [now, expected] of [
    ['2026-11-04T15:00:00Z','2026-11-05T03:00:00.000Z'],
    ['2026-11-05T02:59:59.999Z','2026-11-05T03:00:00.000Z'],
    ['2026-11-05T03:00:00Z','2026-11-06T03:00:00.000Z'],
    ['2026-11-05T03:00:00.001Z','2026-11-06T03:00:00.000Z'],
    ['2026-12-31T23:00:00Z','2027-01-01T03:00:00.000Z'],
    ['2027-01-01T03:00:00Z','2027-01-02T03:00:00.000Z'],
  ]) assert.equal(nextMeubenSyncAt(new Date(now)).toISOString(),expected);
});
test('startup waits for midnight, scheduled run re-arms timer, shutdown cancels it',async()=>{
  const originalSet=global.setTimeout, originalClear=global.clearTimeout;
  const timers=[]; let cancelled, ticks=0;
  try {
    global.setTimeout=(callback,delay)=>{
      const timer={callback,delay,unref(){}}; timers.push(timer); return timer;
    };
    global.clearTimeout=timer=>{cancelled=timer;};
    const f=fixture(); f.service.tick=async()=>{ticks++;};
    const before=Date.now();
    f.service.onModuleInit();
    assert.equal(ticks,0); assert.equal(timers.length,1);
    const expected=nextMeubenSyncAt(new Date(before)).getTime()-before;
    assert.ok(Math.abs(timers[0].delay-expected)<1000);
    assert.ok(timers[0].delay>0);
    timers[0].callback();
    assert.equal(ticks,1); assert.equal(timers.length,2);
    f.service.onModuleDestroy(); assert.equal(cancelled,timers[1]);
  } finally { global.setTimeout=originalSet; global.clearTimeout=originalClear; }
});
