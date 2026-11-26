const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../src/features/terms/termsPresentation.ts'),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText;
const exportsObject={};vm.runInNewContext(code,{exports:exportsObject,Date});
const {hasRequiredActiveTerm,cardTermStatus,stale,matchesTermFilter}=exportsObject;
const now=Date.parse('2026-11-26T12:00:00Z');
const term={status:'ACTIVE_TERM',isActive:true,dateTerm:'2026-01-01T00:00:00Z',dateValid:'2026-11-26T12:00:00Z',type:{code:'UNSPECIFIED',active:true}};
const view={data:{hasActiveAdhesionTerm:false,hasValidUnspecifiedTerm:true,satisfiesTermRequirement:true,terms:[term]},expiresAt:'2026-11-26T12:15:00Z',error:null,sync:{state:'CURRENT'}};
test('active adhesion qualifies even with expired dates; temporal validity is required only for UNSPECIFIED',()=>{
  const data={...view.data,hasActiveAdhesionTerm:true,hasValidUnspecifiedTerm:false,
    terms:[{...term,type:{code:'ADHESION',active:true},dateValid:'2025-01-01T00:00:00Z'}]};
  assert.equal(hasRequiredActiveTerm(data,now),true);
  assert.equal(cardTermStatus({...view,data},false,now).label,'Termo ativo');
});
test('UNSPECIFIED expiry is inclusive and a passed expiry no longer qualifies',()=>{
  assert.equal(hasRequiredActiveTerm(view.data,now),true);
  assert.equal(hasRequiredActiveTerm(view.data,now+1),false);
  assert.equal(cardTermStatus(view,false,now+1).label,'Sem termo ativo');
});
test('pending, inactive, invalid, future or undated UNSPECIFIED does not qualify',()=>{
  for(const change of [{status:'PENDING_TERM'},{status:'TERM_ANALYSIS'},{status:'INACTIVE_TERM'},{status:'INVALID_TERM'},
    {isActive:false},{dateTerm:'2026-12-01T00:00:00Z'},{dateValid:null},{type:{code:'UNSPECIFIED',active:false}}]) {
    assert.equal(hasRequiredActiveTerm({...view.data,terms:[{...term,...change}]},now),false);
  }
});
test('another active term type does not substitute adhesion or UNSPECIFIED',()=>{
  assert.equal(hasRequiredActiveTerm({...view.data,hasValidUnspecifiedTerm:false,hasActiveTerm:true,hasValidTerm:true},now),false);
  assert.equal(hasRequiredActiveTerm({...view.data,terms:[{...term,type:{code:'IMAGE',active:true}}]},now),false);
});
test('both alternatives use OR and labels are always the same two statuses',()=>{
  for(const adhesion of [false,true])for(const unspecified of [false,true]){
    const data={...view.data,hasActiveAdhesionTerm:adhesion,hasValidUnspecifiedTerm:unspecified};
    assert.equal(hasRequiredActiveTerm(data,now),adhesion||unspecified);
    assert.equal(cardTermStatus({...view,data},false,now).label,adhesion||unspecified?'Termo ativo':'Sem termo ativo');
  }
});
test('unknown and unavailable queries are never counted as no active term',()=>{
  for(const data of [undefined,{data:null,error:'UNAVAILABLE'}]){
    assert.equal(matchesTermFilter(data,'yes',now),false);
    assert.equal(matchesTermFilter(data,'no',now),false);
    assert.equal(matchesTermFilter(data,'unknown',now),true);
  }
  assert.equal(cardTermStatus({data:null,error:'UNAVAILABLE'},false,now).label,'Consulta indisponível');
});
test('filters use exactly the same active-term rule as the card',()=>{
  assert.equal(matchesTermFilter(view,'yes',now),true);
  assert.equal(matchesTermFilter(view,'no',now),false);
  assert.equal(matchesTermFilter(view,'yes',now+1),false);
  assert.equal(matchesTermFilter(view,'no',now+1),true);
});
test('failed refresh retains the known status with stale indication',()=>{
  const old={...view,error:'UNAVAILABLE'};
  assert.equal(stale(old,now),true);assert.equal(matchesTermFilter(old,'stale',now),true);
  assert.equal(cardTermStatus(old,false,now).label,'Termo ativo');
  assert.equal(cardTermStatus(old,false,now).tone,'neutral');
});
