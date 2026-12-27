// Run with a trusted, patched CodexP bridge.mjs. Do not start the bot.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const extract = name => src.match(new RegExp('function ' + name + '\\([\\s\\S]*?\\n}'))[0];
const route = Function('path', 'DEFAULT_WORKDIR',
  extract('isPathInsideRoot') + '\nreturn ' + extract('directProject61')
)(require('node:path').posix, '/demo/alpha');

const registry = { alpha: '/demo/alpha', beta: '/demo/beta', gamma: '/demo/gamma' };
const run = prompt => route(prompt, 'unassigned', registry);
const header = '/demo/alpha/bridge.mjs\n';
const section = '■ 2. 다른 프로젝트 영향 조사\n등록된 프로젝트의 설정을 비교한다.\n\n';
const list = '- beta\n- gamma';

assert.equal(run(header + section + list).project, 'alpha');
for (const prompt of [
  header + list,
  section + list,
  header + section + '프로젝트: beta',
  header + section + 'cd ~/beta',
  header + section + list + '\n■ 3. 수정\n- beta',
  header + section + '다음 대상 수정\n' + list,
]) {
  assert.equal(run(prompt).code, 'PROJECT_CONFLICT', prompt);
}
assert.equal(run(header + section + '프로젝트: unknown').code, 'PROJECT_UNKNOWN');
console.log('8 tests passed');
