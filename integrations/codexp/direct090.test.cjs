const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const C=require('node:crypto'),assert=require('node:assert/strict');
const src=fs.readFileSync(process.argv[2],'utf8');
const extract=name=>src.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n}'))[0];
const [route,K]=Function('path','DEFAULT_WORKDIR',extract('directProject61')+'\n'+extract('isPathInsideRoot')+'\n'+extract('makeDirectKit44')+';return [directProject61,makeDirectKit44()]')(path,'/demo/alpha');
const reg={alpha:'/demo/alpha',beta:'/demo/beta'};
const choose=text=>route('프로젝트: alpha\n'+text,'beta',reg);
for(const text of ['작업 내용\n  repository: makeRepo(),','  repository: x.make({','cd alpha/sub','프로젝트: alpha','비교 대상:\n- beta'])assert.equal(choose(text).project,'alpha');
for(const text of ['## 참고\n참고 문구\n\n작업 프로젝트: beta','cd /demo/beta','프로젝트: beta'])assert.equal(choose(text).code,'PROJECT_CONFLICT');
for(const text of ['cd ../beta','cd x && exit','프로젝트: missing'])assert.equal(choose(text).code,'PROJECT_UNKNOWN');
assert.equal(K.parse('/run\n프로젝트: alpha\n\n[110-10] test\n실행해').stage,'110-10');
assert.equal(K.parse('/run\n작업 설명\n[example]\n실행해').stage,'RUN');
assert.equal(K.parse('/run\n설명'),null);
const code=src.slice(src.indexOf('async function startDirect44('),src.indexOf('let direct44Controller=null;'));
let queue=[],env={projects:{alpha:{workdir:reg.alpha,model:'demo',reasoningEffort:'medium'}},jobQueue:{jobs:queue}},writes=0;
async function enqueue(chatId,instr,x,y,{meta}){
  const j={id:'J-'+(9000+queue.length),type:'RUN',status:'RUNNING',chatId,project:'alpha',cwd:reg.alpha,
    payload:{requestId:instr.split('\n')[0].split(' ')[1],aiTg26:meta,executionTarget:{project:'alpha'}}};
  queue.push(j);return j;
}
const start=Function('bridgeState','enqueueRunInstruction','directProject61','makeDirectKit44','setTimeout','console','saveBridgeState',
  'const allowedUserId="1",stopping=false,projectRegistry={alpha:"/demo/alpha"},saveReportFailure=async()=>{},logRunReport=()=>{};'+code+';return startDirect44')
  (env,enqueue,route,()=>K,()=>({unref(){}}),{log(){},warn(){}},async()=>{writes++});
function packet(target='alpha'){
  const text='/run\n[TEST] mock\n프로젝트: '+target+'\n실행해';
  return {code:'FOUND',b:{room:C.randomUUID(),uid:C.randomUUID(),aid:C.randomUUID(),epoch:C.randomUUID(),stage:'TEST',project:'alpha',hash:C.createHash('sha256').update(text).digest('hex')},data:Buffer.from(text).toString('base64')};
}
async function test(out){
  let ops=[],alerts=[],busy=0;
  const response={bind:'BOUND',link:'LINKED',ready:'WAIT',post:'IN_FLIGHT',receipt:'OBSERVED'};
  const c=await start({out,notify:text=>alerts.push(text),call:async({op})=>{
    assert.equal(++busy,1);await new Promise(setImmediate);busy--;ops.push(op);return{code:response[op]||'EMPTY'};
  }});
  await Promise.all([c.tick(),c.rooms({}),c.rooms({})]);
  const bad=packet('missing');await c.submit(bad);await c.submit(bad);assert.equal(alerts.length,1);assert.equal(queue.length,0);
  const tagged=model=>{
    const a=packet();
    const raw='/run\n[TEST] instruction\nCODEX_MODEL: '+model+'\nCODEX_SPEED: medium\n프로젝트: alpha\n실행해';
    a.data=Buffer.from(raw).toString('base64');a.b.hash=C.createHash('sha256').update(raw).digest('hex');
    assert(!K.parse(raw).prompt.includes('CODEX_'));
    assert.equal(K.parse(raw.replace('실행해','REQUEST_ID: xyz\n실행해')),null);
    assert.equal(K.parse(raw.replace('실행해','CODEX_SPEED: high\n실행해')),null);
    return a;
  };
  await c.submit(tagged('other'));assert.equal(queue.length,0);assert.equal(c.status61(),'SETTINGS_MISMATCH');
  const a=tagged('demo');await c.submit(a);await c.submit(a);assert.equal(queue.length,1);
  let j=queue[0];assert(j.payload.aiTg26.linked);await c.capture(j,'가'.repeat(30000));j.status='DONE';
  await c.update(j);const saved=writes;await c.update(j);assert.equal(writes,saved);assert(!ops.includes('post'));
  response.ready='READY';await c.update(j);assert.equal(j.payload.aiTg26.phase,'RESERVED');
  await c.update(j);await c.update(j);assert.equal(j.payload.aiTg26.phase,'OBSERVED');assert.equal(ops.filter(x=>x==='post').length,1);
  await c.submit(packet());j=queue[1];await c.capture(j,'sample');j.status='DONE';response.receipt='HOLD';
  await c.update(j);await c.update(j);assert.equal(j.payload.aiTg26.phase,'RESULT_HOLD');await c.update(j);assert.equal(ops.filter(x=>x==='post').length,2);
  console.log('090 routing, queue, notices, persistence and delivery passed');
}
const out=fs.mkdtempSync(path.join(os.tmpdir(),'direct090-'));
test(out).finally(()=>fs.rmSync(out,{recursive:true,force:true}));
