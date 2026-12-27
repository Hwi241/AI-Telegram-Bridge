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
