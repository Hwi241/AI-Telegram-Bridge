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
  section(' const fast73=', ' // Inspection only.'),
  section(' function source(info={})', ' const clean=()=>')
].join('\n');

const run = Function('opts', code + `
  let now = 1, reloads = 0;
  const Date = {now: () => now}, sessionStorage = {setItem(){}};
  const location = {reload(){ reloads++; }};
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
  const idle=()=>true, room=()=>1, installing=false, legacyBusy49=()=>false;
  const clean = () => !opts.draft;
  activity72();
  if (opts.cadence) {
    const scan = () => idleRefresh72({room:1,until:now+4500},{});
    now += 3600000;
    scan();
    const afterHour = due73-now;
    activity72();
    return [afterHour,due73-now];
  }
  let info, found;
  for (; now < 480000; now += 3000) {
    info = {};
    found = source(info);
    if (found) activity72();
    else idleRefresh72({room:1,until:now+4500},info);
    if (reloads || found) break;
  }
  return [info.reason, reloads, Boolean(found), now-1];
`);
const text='/run\n프로젝트: demo\nCODEX_MODEL: demo\nCODEX_SPEED: medium\n[TEST] 작업\n실행해';
const answer='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
assert.deepEqual(run({text}), ['ALREADY_HANDLED',1,false,180000]);
assert.deepEqual(run({text:text.replace(/^CODEX_.*\n/gm,'')}), ['ALREADY_HANDLED',1,false,180000]);
assert.deepEqual(run({text,draft:true}), ['ALREADY_HANDLED',0,false,480000]);
assert.deepEqual(run({text,answer}), ['OLD_HEADER',0,false,480000]);
assert.deepEqual(run({text,answer:''}), ['NO_ANSWER_ID',0,false,480000]);
assert.deepEqual(run({text,answer,fresh:true}), [undefined,0,true,0]);
assert.deepEqual(run({cadence:true}), [3600000,180000]);
console.log('7 idle refresh scenarios passed');

// Exercise the real scan path with a missing page and a per-tab session store.
const blank=Function('o','store',code+'\n'+section(' async function scan(m,info){',' // After registration')+`
  let now=1000, reloads=0;
  const Date={now:()=>now},location={reload:()=>reloads++};
  const sessionStorage={getItem:k=>store.get(k),setItem:(k,v)=>{
    if(o.storageError)throw Error('blocked');store.set(k,v);
  }};
  const state={job:o.job,claim:o.claim,pending:o.pending},K=makeDirectKit44();
  const current=()=>true,chatgpt_isStreaming=()=>!!o.streaming;
  const idle=()=>!o.streaming,room=()=>o.room||'room',url=()=>'',follow68=()=>false;
  const installing=false,legacyBusy49=()=>false,navigator={onLine:!o.offline};
  const latest=()=>({entries:o.turn?[{id:'a'}]:[]}),A={idOf:e=>e?.id};
  const ctbReadAutoReturnInputState=()=>({state:o.input||'missing'});
  const CHATGPT_ATTACHMENT_REMOVE_SELECTOR='remove',CHATGPT_ATTACHMENT_TILE_SELECTOR='attachment';
  const chatgpt_isVisible=()=>true, clean=()=>false;
  const document={readyState:o.loading?'loading':'complete',querySelectorAll(q){
    if(q.startsWith('[role="dialog"]')&&o.modal)return [{}];
    if(q.startsWith('textarea')&&o.draft)return [{value:'draft'}];
    if(q==='input[type=file]'&&o.file)return [{files:[1]}];
    return [];
  }};
  return async (at,op='scan')=>{
    now=at+1000;
    await scan({op,room:room(),until:now+4500},{});
    return reloads;
  };
`);
(async()=>{
  const store=new Map(), check=blank({},store);
  assert.equal(await check(0),0);
  assert.equal(await check(30000),0);
  assert.equal(await check(60000),1);
  const again=blank({},store);
  for(const t of [65000,95000,125000])assert.equal(await again(t),0);
  for(const t of [900000,930000,960000])await again(t);
  assert.equal(await again(961000),1);
  for(const flag of ['turn','job','pending','claim','file','draft','streaming','modal','offline','loading','storageError','input']){
    const test=blank({[flag]:true},new Map());
    for(const t of [0,30000,60000])assert.equal(await test(t),0,flag);
  }
  const opts={}, interrupted=blank(opts,new Map());
  await interrupted(0);await interrupted(30000);opts.turn=true;
  await interrupted(45000);opts.turn=false;
  assert.equal(await interrupted(60000),0);
  const probe=blank({},new Map());
  for(const t of [0,30000,60000])assert.equal(await probe(t,'inspect60'),0);
  console.log('Blank-tab recovery, cooldown and safety checks passed');
})();
