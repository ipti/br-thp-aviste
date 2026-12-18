require('reflect-metadata');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {TermsCache}=require('../dist/terms/terms-cache.service');
const {TermsClient,TermsUpstreamError}=require('../dist/terms/terms-client.service');
const {TermsService}=require('../dist/terms/terms.service');
const {TermsController}=require('../dist/terms/terms.controller');
const {snapshotExpiry,validateSummary,validateClassroom}=require('../dist/terms/terms.types');
const {MigrationService}=require('../dist/migration/migration.service');
const {ForbiddenException}=require('@nestjs/common');
const axios=require('axios').default;
const config={getOrThrow:k=>k==='MIGRATION_TOKEN'?'secret-test':'https://example.invalid',get:()=>undefined};
const admin={id:1,role:'ADMIN',username:'a'},doctor={...{id:2,role:'MEDICO',username:'m'}};
function summary(id=123,patch={}) {return {
  registration:{id,thp_id:'202611'+String(id).padStart(5,'0'),name:'Ana',status:'ACTIVE'},checkedAt:new Date().toISOString(),
  hasAnyTerm:false,hasActiveTerm:false,hasValidTerm:false,hasAdhesionTerm:false,hasActiveAdhesionTerm:false,
  hasValidAdhesionTerm:false,hasValidUnspecifiedTerm:false,satisfiesTermRequirement:false,adhesionTerm:null,terms:[],...patch,
};}
function term(patch={}) {return {id:45,status:'ACTIVE_TERM',isActive:true,isValid:true,
  dateTerm:new Date(Date.now()-86400000).toISOString(),dateValid:new Date(Date.now()+86400000).toISOString(),
  createdAt:new Date().toISOString(),type:{id:1,code:'ADHESION',label:'Adesão',active:true,isAdhesionTerm:true},...patch};}
function match(row,where) {
  return Object.entries(where).every(([key,value])=>{
    if(key==='OR') return value.some(part=>match(row,part));
    if(value&&typeof value==='object'&&!(value instanceof Date)) {
      if('lt' in value) return row[key]!==null && row[key]<value.lt;
      if('lte' in value) return row[key]!==null && row[key]<=value.lte;
    }
    return row[key]===value;
  });
}
function fixture(patch={}) {
  const rows=new Map(), students=[{id:1,classroom_fk:10,school_fk:5,meuben_id:123,meuben_thp_id:'20261100123',
    cpf:'123.456.789-00',name:'Ana',birthday:new Date('2014-03-15T00:00:00.000Z'),sex:1,color_race:3,zone:0,deficiency:false,permission:true}];
  const classroom={id:10,school_fk:5,meuben_id:90,meuben_project:2,name:'Turma A',year:2026,
    meuben_name:'Turma A',meuben_source_name:'Turma A',meuben_source_year:2026,meuben_year:2026,meuben_synced_hash:null,...patch};
  const calls={classroom:0,student:0,updates:[]};let allowed=true;
  const prisma={
    meuben_terms_cache:{
      upsert:async({where,create})=>{if(!rows.has(where.key)) rows.set(where.key,{key:create.key,data:null,checked_at:null,expires_at:null,attempted_at:null,retry_at:null,error_code:null,lease:null,lease_until:null});return structuredClone(rows.get(where.key));},
      findUnique:async({where})=>rows.has(where.key)?structuredClone(rows.get(where.key)):null,
      updateMany:async({where,data})=>{let count=0;for(const row of rows.values()) if(match(row,where)){Object.assign(row,data);count++;}return{count};},
    },
    classroom:{findUnique:async()=>({...classroom})},
    student_data:{
      findUnique:async({where})=>students.find(s=>s.id===where.id)||null,
      findMany:async({where})=>students.filter(s=>s.classroom_fk===where.classroom_fk).map(s=>({...s})),
      updateMany:async({where,data})=>{let count=0;for(const s of students) if(match(s,where)){Object.assign(s,data);count++;calls.updates.push(data);}return{count};},
    },user_school:{findUnique:async()=>allowed?{}:null},
  };
  const client={
    classroom:async()=>{calls.classroom++;return {classroom:{id:90,name:'Turma A',year:2026,projectId:2,requiresActiveTerm:true},checkedAt:new Date().toISOString(),registrations:students.filter(s=>s.meuben_id).map(s=>({...summary(s.meuben_id),idRegisterClassroom:501,enrollmentStatus:'APPROVED',eligibleForReport:false}))};},
    student:async()=>{calls.student++;return summary();},
  };
  const cache=new TermsCache(prisma),migration=new MigrationService(prisma,config),service=new TermsService(prisma,cache,client,migration);
  return {cache,prisma,client,migration,service,rows,students,classroom,calls,deny:()=>{allowed=false;}};
}
test('fresh shared cache avoids calls; force refresh bypasses TTL',async()=>{
  const f=fixture();let count=0;const fetch=async()=>{count++;return summary();};
  await f.cache.load('r:123',fetch);await f.cache.load('r:123',fetch);
  assert.equal(count,1);await f.cache.load('r:123',fetch,true);assert.equal(count,2);
});
test('simultaneous requests share the same upstream work',async()=>{
  const f=fixture();let resolve,calls=0;const gate=new Promise(r=>resolve=r);
  const fetch=async()=>{calls++;await gate;return summary();};
  const a=f.cache.load('r:123',fetch),b=f.cache.load('r:123',fetch);
  await new Promise(setImmediate);resolve();await Promise.all([a,b]);assert.equal(calls,1);
});
test('failed refresh preserves last good snapshot; error cooldown applies even to manual refresh',async()=>{
  const f=fixture();await f.cache.load('r:123',async()=>summary());
  let count=0;const fail=async()=>{count++;throw new TermsUpstreamError('UNAVAILABLE');};
  const result=await f.cache.load('r:123',fail,true);
  assert.equal(result.data.registration.id,123);assert.equal(result.error,'UNAVAILABLE');assert.ok(result.checkedAt);
  await f.cache.load('r:123',fail,true);assert.equal(count,1);
});
test('404 is different from a successful response with no terms',async()=>{
  const f=fixture();const missing=await f.cache.load('r:999',async()=>{throw new TermsUpstreamError('NOT_FOUND');});
  const none=await f.cache.load('r:123',async()=>summary());
  assert.equal(missing.data,null);assert.equal(missing.error,'NOT_FOUND');
  assert.equal(none.data.hasAnyTerm,false);assert.equal(none.error,null);
});
test('expiry respects inclusive validity boundary, future start and 15-minute maximum',()=>{
  const at='2026-11-26T12:00:00.000Z';
  assert.equal(snapshotExpiry(summary(123,{checkedAt:at})).toISOString(),'2026-11-26T12:15:00.000Z');
  const data=summary(123,{checkedAt:at,terms:[term({type:{id:2,code:'UNSPECIFIED',label:'Termo',active:true,isAdhesionTerm:false},dateTerm:'2026-01-01T00:00:00Z',dateValid:'2026-11-26T12:01:00Z'})]});
  assert.equal(snapshotExpiry(data).toISOString(),'2026-11-26T12:01:00.001Z');
  data.terms[0].dateTerm='2026-11-26T12:00:30Z';
  assert.equal(snapshotExpiry(data).toISOString(),'2026-11-26T12:00:30.000Z');
});
test('newer successful observations are not overwritten by older classroom snapshots',async()=>{
  const f=fixture();const latest=summary(123,{checkedAt:'2026-11-26T12:05:00Z',hasAnyTerm:true});
  await f.cache.seed('r:123',latest);await f.cache.seed('r:123',summary(123,{checkedAt:'2026-11-26T12:00:00Z'}));
  assert.equal((await f.cache.peek('r:123')).data.hasAnyTerm,true);
});
test('database lease prevents duplicate work across service instances',async()=>{
  const f=fixture();await f.prisma.meuben_terms_cache.upsert({where:{key:'r:123'},create:{key:'r:123'}});
  f.rows.get('r:123').lease_until=new Date(Date.now()+60000);
  const result=await f.cache.load('r:123',async()=>{throw Error('Should not request');});
  assert.equal(result.refreshing,true);assert.equal(result.data,null);
});
test('doctor may read automatically but cannot force refresh; authorization precedes upstream work',async()=>{
  const f=fixture();await f.service.classroom(10,doctor);assert.equal(f.calls.classroom,1);
  await assert.rejects(f.service.student(1,doctor,true),ForbiddenException);
  const g=fixture();g.deny();await assert.rejects(g.service.classroom(10,doctor),ForbiddenException);
  assert.equal(g.calls.classroom,0);assert.equal(g.rows.size,0);
});
test('refresh routes enforce admin/triador roles; read routes do not impose admin-only migration rules',()=>{
  assert.deepEqual(Reflect.getMetadata('roles',TermsController.prototype.refreshClassroom),['ADMIN','TRIADOR']);
  assert.deepEqual(Reflect.getMetadata('roles',TermsController.prototype.refreshStudent),['ADMIN','TRIADOR']);
  assert.equal(Reflect.getMetadata('roles',TermsController.prototype.classroom),undefined);
});
test('one classroom call supplies all mapped students; remote-only students are not added',async()=>{
  const f=fixture();const get=f.client.classroom;
  f.client.classroom=async()=>{const data=await get();data.registrations.push({...summary(999),idRegisterClassroom:888,enrollmentStatus:'PENDING',eligibleForReport:false});return data;};
  const result=await f.service.classroom(10,admin);
  assert.equal(result.students.length,1);assert.equal(f.calls.classroom,1);assert.equal(f.calls.student,0);
  const individual=await f.service.student(1,admin);assert.equal(individual.data.registration.id,123);assert.equal(f.calls.classroom,1);
});
test('unmapped CPF resolves and saves only unique identifiers, never permission or enrollment',async()=>{
  const f=fixture({meuben_id:null});f.students[0].meuben_id=null;f.students[0].meuben_thp_id=null;
  f.client.student=async params=>{f.calls.student++;assert.equal(params.cpf,'12345678900');return summary();};
  const result=await f.service.student(1,admin);
  assert.equal(result.data.registration.id,123);assert.equal(f.students[0].meuben_id,123);
  assert.equal(f.students[0].permission,true);assert.deepEqual(Object.keys(f.calls.updates[0]).sort(),['meuben_id','meuben_thp_id']);
  assert.equal(result.sync.state,'PENDING');
});
test('student absent from remote class is consulted individually and marked pending',async()=>{
  const f=fixture();f.client.classroom=async()=>({classroom:{id:90,projectId:2},checkedAt:new Date().toISOString(),registrations:[]});
  const result=await f.service.student(1,admin);
  assert.equal(result.data.registration.id,123);assert.equal(f.calls.student,1);
  assert.equal(result.sync.state,'PENDING');assert.match(result.sync.reasons.join(' '),/não consta/);
});
test('no identifier is not interpreted as absence of terms',async()=>{
  const f=fixture({meuben_id:null});Object.assign(f.students[0],{meuben_id:null,meuben_thp_id:null,cpf:null});
  const result=await f.service.student(1,admin);assert.equal(result.error,'NO_IDENTIFIER');assert.equal(result.data,null);assert.equal(f.calls.student,0);
});
test('ambiguous CPF never saves a mapping',async()=>{
  const f=fixture({meuben_id:null});Object.assign(f.students[0],{meuben_id:null,meuben_thp_id:null});
  f.client.student=async()=>{throw new TermsUpstreamError('AMBIGUOUS');};
  const result=await f.service.student(1,admin);assert.equal(result.error,'AMBIGUOUS');assert.equal(f.students[0].meuben_id,null);
});
test('incompatible ID and THP ID do not return positive status from shared cache',async()=>{
  const f=fixture({meuben_id:null});f.students[0].meuben_thp_id='different';
  await f.cache.seed('r:123',summary());const result=await f.service.student(1,admin);
  assert.equal(result.error,'AMBIGUOUS');assert.equal(result.data,null);
});
test('fingerprint detects source data changes but excludes clinical updates',()=>{
  const f=fixture();const mapped=f.migration.mapStudent(f.students[0],true);
  const registration=[{...mapped,id:123,thp_id:'20261100123'}];
  f.classroom.meuben_synced_hash=createHash('sha256').update(JSON.stringify({project:2,name:'Turma A',year:2026,registration})).digest('hex');
  assert.equal(f.service.dataPending(f.classroom,f.students),false);
  f.students[0].triagem_concluida=true;f.students[0].points=10;
  assert.equal(f.service.dataPending(f.classroom,f.students),false);
  f.students[0].telephone='79999999999';assert.equal(f.service.dataPending(f.classroom,f.students),true);
});
test('contract validation rejects missing booleans and duplicate enrollments',()=>{
  assert.throws(()=>validateSummary({...summary(),satisfiesTermRequirement:'true'}));
  const row={...summary(),idRegisterClassroom:1,enrollmentStatus:'APPROVED',eligibleForReport:false};
  assert.throws(()=>validateClassroom({classroom:{id:90,name:'A',year:2026,projectId:2,requiresActiveTerm:true},checkedAt:row.checkedAt,registrations:[row,row]},90));
  validateSummary(summary(123,{hasActiveAdhesionTerm:true,hasValidAdhesionTerm:false,satisfiesTermRequirement:true,adhesionTerm:term({isValid:false,dateValid:'2025-01-01T00:00:00Z'})}));
});
test('GET client uses query integration key, safe error codes and at most three requests concurrently',async()=>{
  const original=axios.get;let active=0,max=0;const paths=[];
  try {
    axios.get=async(url,options)=>{assert.equal(options.params.token,'secret-test');assert.equal(options.timeout,10000);paths.push(url);active++;max=Math.max(max,active);await new Promise(setImmediate);active--;return {data:summary()};};
    const client=new TermsClient(config);
    await Promise.all(Array.from({length:8},()=>client.student({idRegistration:123})));
    assert.equal(max,3);assert.ok(paths.every(p=>p==='https://example.invalid/migration-bff/registration/terms'));
    axios.get=async()=>{throw {isAxiosError:true,response:{status:400},config:{params:{token:'secret-test'}}};};
    await assert.rejects(client.student({cpf:'12345678900'}),error=>error.code==='INTEGRATION_ERROR'&&!error.message.includes('secret'));
  } finally {axios.get=original;}
});

test('classroom integration errors do not cause one repeated failed authentication call per student',async()=>{
  const f=fixture();f.client.classroom=async()=>{throw new TermsUpstreamError('INTEGRATION_ERROR');};
  const result=await f.service.classroom(10,admin);
  assert.equal(result.students[0].error,'INTEGRATION_ERROR');assert.equal(f.calls.student,0);
  assert.equal(result.students[0].sync.state,'UNKNOWN');
});
test('invalid identity on refresh does not wipe an earlier successful observation',async()=>{
  const f=fixture({meuben_id:null});await f.service.student(1,admin);
  f.client.student=async()=>summary(999);
  const result=await f.service.student(1,admin,true);
  assert.equal(result.error,'AMBIGUOUS');assert.equal(result.data.registration.id,123);
});
test('module providers resolve without connecting to a real database',async()=>{
  const {Test}=require('@nestjs/testing');const {ConfigModule,ConfigService}=require('@nestjs/config');
  const {PrismaModule}=require('../dist/prisma/prisma.module');const {PrismaService}=require('../dist/prisma/prisma.service');
  const {TermsModule}=require('../dist/terms/terms.module');const f=fixture();
  const module=await Test.createTestingModule({imports:[ConfigModule.forRoot({isGlobal:true,ignoreEnvFile:true}),PrismaModule,TermsModule]})
    .overrideProvider(ConfigService).useValue(config).overrideProvider(PrismaService).useValue(f.prisma).compile();
  assert.ok(module.get(TermsService));await module.close();
});

test('global student cache strips enrollment and undocumented identity fields',async()=>{
  const f=fixture();const item={...summary(),enrollmentStatus:'REPROVED',eligibleForReport:false};
  item.registration.cpf='12345678900';
  await f.cache.seed('r:123',item);const cached=(await f.cache.peek('r:123')).data;
  assert.equal(cached.enrollmentStatus,undefined);assert.equal(cached.eligibleForReport,undefined);
  assert.equal(cached.registration.cpf,undefined);
});

test('normalized requirement follows active adhesion OR valid UNSPECIFIED, ignoring generic active term',()=>{
  const {cleanSummary}=require('../dist/terms/terms.types');
  assert.equal(cleanSummary(summary(123,{hasActiveAdhesionTerm:true,satisfiesTermRequirement:false})).satisfiesTermRequirement,true);
  assert.equal(cleanSummary(summary(123,{hasValidUnspecifiedTerm:true,satisfiesTermRequirement:false})).satisfiesTermRequirement,true);
  assert.equal(cleanSummary(summary(123,{hasActiveTerm:true,hasValidTerm:true,satisfiesTermRequirement:true})).satisfiesTermRequirement,false);
});

test('failed fresh snapshot retries once cooldown ends, before the original 15-minute expiry',async()=>{
  const f=fixture();await f.cache.load('r:123',async()=>summary());
  await f.cache.load('r:123',async()=>{throw new TermsUpstreamError('UNAVAILABLE');},true);
  assert.ok(f.rows.get('r:123').expires_at>new Date());
  f.rows.get('r:123').retry_at=new Date(0);let calls=0;
  const renewed=await f.cache.load('r:123',async()=>{calls++;return summary();});
  assert.equal(calls,1);assert.equal(renewed.error,null);
});
test('opening classroom retries failed student snapshots even when classroom roster is cached',async()=>{
  const f=fixture();await f.service.classroom(10,admin);
  await f.cache.load('r:123',async()=>{throw new TermsUpstreamError('UNAVAILABLE');},true);
  f.rows.get('r:123').retry_at=new Date(0);
  const result=await f.service.classroom(10,admin);
  assert.equal(f.calls.classroom,1);assert.equal(f.calls.student,1);
  assert.equal(result.students[0].error,null);
});
test('active adhesion dates do not prematurely expire the term-status cache',()=>{
  const checkedAt='2026-11-26T12:00:00.000Z';
  const data=summary(123,{checkedAt,hasActiveAdhesionTerm:true,
    terms:[term({dateTerm:'2026-01-01T00:00:00Z',dateValid:'2026-11-26T12:00:01Z'})]});
  assert.equal(snapshotExpiry(data).toISOString(),'2026-11-26T12:15:00.000Z');
});
test('network timeout is distinguished from generic unavailability',async()=>{
  const original=axios.get;let calls=0;
  try {
    axios.get=async()=>{calls++;throw {isAxiosError:true,code:'ECONNABORTED'};};
    await assert.rejects(new TermsClient(config).student({idRegistration:123}),error=>error.code==='TIMEOUT');
    assert.equal(calls,2);
  }finally{axios.get=original;}
});
