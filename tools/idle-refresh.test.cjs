// Exercise the packaged functions without a live tab, clock or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(process.argv[2] || path.join(__dirname, '../content.js'), 'utf8');
function section(start, end) {
  const i = src.indexOf(start), j = src.indexOf(end, i);
  assert(i >= 0 && j > i);
  return src.slice(i, j);
}
const code = [
  section('function makeDirectKit44()', 'function makeTurnCheck44('),
  section(' const assistantSelector90=', ' // Never return text,'),
  section(' function source(info={})', ' const clean=()=>')
].join('\n');

const run = Function('opts', code + `
  const K = makeDirectKit44();
  const state = {seen:'old', base:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'};
  const entries = [{id:'old',message:1}, {id:'new',message:3}];
  const latest = () => ({entries});
  const A = {idOf:e=>e?.id, after:(m,n)=>m<n.pos, visible:()=>true};
  const root = {pos:opts.fresh?4:2, closest:s=>s.includes('assistant')?root:null,
    querySelector:()=>null, querySelectorAll:()=>[]};
  const document = {querySelectorAll:()=>[root],querySelector:()=>null};
  const chatgpt_extractCodeText = () => opts.text;
  const answer46 = () => opts.answer ?? state.base;
  const info={};
  return source(info)?'FOUND':info.reason;
`);
const text='/run\n프로젝트: demo\nCODEX_MODEL: demo\nCODEX_SPEED: medium\n[TEST] 작업\n실행해';
const answer='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
assert.equal(run({text}),'ALREADY_HANDLED');
assert.equal(run({text,answer}),'OLD_HEADER');
assert.equal(run({text,answer:''}),'NO_ANSWER_ID');
assert.equal(run({text,answer,fresh:true}),'FOUND');

const worker=fs.readFileSync(path.join(path.dirname(process.argv[2]||path.join(__dirname,'../content.js')),'ai-tg-local-worker.js'),'utf8');
const start=worker.indexOf('    let logTail17='),end=worker.indexOf('    const alarm17=',start);
assert(start>0&&end>start);
const harness=Function('o',`
 const state={on:true,epoch:1}, tab={id:17,url:'test',status:'complete'};
 const locking22=false,lock23=false,healthy=true,reloading=false,sending=false,chat=()=>1,K={key:()=>1};
 const data={},Date={now:()=>o.time},read=async k=>k===1?state:data[k];
 const local={set:async v=>Object.assign(data,v)},session={...local,get:async()=>data};
 const chrome={tabs:{get:async()=>tab,reload:async()=>o.reloads++},
   scripting:{executeScript:async()=>[{result:o.fallback}]}};
 const busy=async()=>false,serial=fn=>fn();
 const tabCall=async()=>({code:o.replies?.shift()||o.page});
 ${worker.slice(start,end)}
 return {state,step:async(time,page)=>{
   o.time=time;o.page=page;await monitor17(tab);await logTail17;
   return data['ctb.events17'];
 },event17};
`);
(async()=>{
 for(const status of ['CLEAR','NO_INPUT','NO_USER_TURN','HOLD']){
   const o={reloads:0,fallback:'SAFE'},h=harness(o);
   const deadline=status==='CLEAR'?180000:60000;
   for(let t=0;t<deadline;t+=30000)await h.step(t,status);
   assert.equal(o.reloads,0);
   await h.step(deadline,status);assert.equal(o.reloads,1);
   const log=await h.step(deadline+30000,'CLEAR');
   assert(log.some(e=>e.code==='RESTORED'));
   assert.equal(o.reloads,1);
 }
 for(const code of ['DRAFT','OFFLINE','BUSY','STREAMING','ATTACHMENT','LOADING','MODAL','RECENT_ACTIVITY']){
   const o={reloads:0},h=harness(o);
   await h.step(0,'CLEAR');await h.step(200000,code);assert.equal(o.reloads,0);
 }
 const o={reloads:0,fallback:'DRAFT'},h=harness(o);
 await h.step(0,'HOLD');await h.step(60000,'HOLD');assert.equal(o.reloads,0);
 o.replies=['CLEAR','DRAFT'];await h.step(180000,'CLEAR');assert.equal(o.reloads,0);
 h.state.job='job';await h.step(210000,'CLEAR');assert.equal(o.reloads,0);
 h.event17(17,'SCAN','private text');
 const log=await h.step(240000,'CLEAR');
 assert(log.some(e=>e.code==='UNKNOWN'));
 assert(!JSON.stringify(log).includes('private text'));
 assert(!section(' async function scan(m,info){',' // After registration').includes('reload('));
 console.log('RUN detection, independent worker refresh, event logging and safety checks passed');
})();

const guard=Function('o',`
  let now=0;
  const Date={now:()=>now},room=()=>1,state={epoch:1,job:o.job},idle=()=>true;
  const legacyBusy49=()=>false,installing=false,chatgpt_isStreaming=()=>o.streaming;
  const url=()=>'',navigator={onLine:true},clean=()=>!o.draft;
  const document={readyState:'complete',querySelector:()=>null,querySelectorAll:q=>
    q.startsWith('textarea')&&o.hiddenDraft?[{value:'draft'}]:[]};
  const CHATGPT_ATTACHMENT_REMOVE_SELECTOR='remove',CHATGPT_ATTACHMENT_TILE_SELECTOR='tile';
  const chatgpt_isVisible=()=>false,ctbReadAutoReturnInputState=()=>({state:o.input||'ready'});
  const latest=()=>({entries:o.empty?[]:[{}]});
  ${section(' let active73=', ' // ChatGPT uses different turn wrappers')}
  now=30000;
  return refreshGuard17({room:1,epoch:1});
`);
for(const [o,expected] of [
  [{},'CLEAR'],[{input:'missing'},'NO_INPUT'],[{empty:true},'NO_USER_TURN'],
  [{input:'missing',hiddenDraft:true},'DRAFT'],[{draft:true},'DRAFT'],
  [{streaming:true},'STREAMING'],[{job:'job'},'BUSY'],[{input:'attachment'},'ATTACHMENT']
])assert.equal(guard(o),expected);
