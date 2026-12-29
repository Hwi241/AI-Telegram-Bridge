const assert=require('node:assert/strict');
const src=require('node:fs').readFileSync(process.argv[2]||__dirname+'/bridge.mjs','utf8');
const route=Function('return '+src.match(/function directProject61\([\s\S]*?\n}/)[0])();
const registry={'challenge-app':'/demo/dash',copybridge:'/demo/copybridge'};
const run=(text,prev='unassigned')=>route(text,prev,registry);
for(const line of ['대상: owner/challenge-app','[CHALLENGE-APP] 제목','challenge-app을 수정','./challenge-app/src','참고: challenge-app','challenge-app challenge-app','더푸시','/demo/dash/src','The Push','https://github.com/x/challenge-app.git'])
  assert.equal(run(line,'copybridge').project,'challenge-app',line);
for(const line of ['challenge-app 참고: copybridge','copybridge\n예시: challenge-app','challenge-app /demo/copybridge'])
  assert.equal(run(line,'copybridge').code,'PROJECT_CONFLICT',line);
assert.equal(run('계속','copybridge').project,'copybridge');
assert.equal(run('계속').code,'PROJECT_NEEDED');
assert.equal(run('계속','removed').code,'PROJECT_NEEDED');
assert.equal(run('더푸시 참고, copybridge').project,'copybridge');
console.log('17 routing checks passed');
