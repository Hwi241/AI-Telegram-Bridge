const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(process.argv[2],'utf8');
const extract = name => src.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n}'))[0];
const route = Function('path','DEFAULT_WORKDIR',extract('isPathInsideRoot')+'\nreturn '+extract('directProject61'))(require('node:path'),'/demo/beta');
const registry = Object.fromEntries(['beta','alpha','delta','epsilon','gamma'].map(k=>[k,'/demo/'+k]));
const header = '/demo/alpha/bridge.mjs\n';
const section = '■ 7. 다른 프로젝트 영향 조사\n등록된 프로젝트 5개의 현재 설정과 재시작 이전 설정을 비교한다.\n\n';
const list = '- beta\n- gamma';
const run = s=>route(s,'unassigned',registry);
assert.equal(run(header+section+list).project,'alpha');
for (const s of [header+list,section+list,header+section+'프로젝트: gamma',header+section+'cd ~/gamma',header+section+list+'\n■ 8. 수정\n- gamma',header+section+'다음 대상 수정\n'+list]) assert.equal(run(s).code,'PROJECT_CONFLICT',s);
assert.equal(run(header+section+'프로젝트: unknown').code,'PROJECT_UNKNOWN');
console.log('8 tests passed');
const top = '프로젝트: alpha\n';
const choose = text => route(text,'beta',registry);
for(const body of [
 '프로젝트: alpha',
 '다음 형식을 지원한다.\n\n프로젝트: <등록명>\n프로젝트: gamma',
 '## 참고\n프로젝트: gamma\n\ncd ~/gamma',
 '예시:\n프로젝트: gamma\ncd ~/gamma',
 '■ 1. 비교 목록\n- gamma\n- beta',
 '작업 내용\n/demo/gamma/a.js',
 '> 프로젝트: gamma',
 '코드 예시\n```js\n프로젝트: gamma\n```',
 '■ 1. 테스트\n```bash\ncd ~/gamma\n```',
 '이전 보고서:\n프로젝트: gamma'
]) assert.equal(choose(top+body).project,'alpha',body);
for (const body of ['프로젝트: gamma','cd ~/gamma','작업 내용\n작업 프로젝트: gamma','## 예시\n프로젝트: beta\n## 실행 대상\n프로젝트: gamma','비교 대상:\n- gamma\n\n프로젝트: gamma','프로젝트 gamma']) assert.equal(choose(top+body).code,'PROJECT_CONFLICT',body);
for (const msg of ['프로젝트:','프로젝트: unknown','프로젝트: <등록명>']) assert.equal(choose(msg).code,'PROJECT_UNKNOWN');
assert.equal(choose('기존 작업 진행').project,'beta');
assert.equal(run('기존 작업 진행').code,'PROJECT_NEEDED');
assert.equal(choose('프로젝트 gamma').project,'gamma');
assert.equal(choose('프로젝트：\r\ngamma').project,'gamma');
console.log('23 additional tests passed');
