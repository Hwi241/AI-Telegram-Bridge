// Run only extracted page checks in an isolated fake conversation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const file = process.argv[2] || require('node:path').join(__dirname,'../content.js');
const src = fs.readFileSync(file,'utf8');
function section(start,end){
  const a=src.indexOf(start), b=src.indexOf(end,a);
  assert(a>=0 && b>a);
  return src.slice(a,b);
}
const test = Function('o',`
  let now=0;
  const Date={now:()=>now}, sleep=async ms=>{now+=ms};
  const trace={},K={validId:id=>!!id};
  const entry={id:2,message:{isConnected:true,pos:2}}, expected='report';
  const document={hidden:true,querySelectorAll:selector=>selector.includes(o.selector)?
    [{textContent:'answer',pos:o.before?1:3}]:[]};
  const A={after:(a,b)=>a.pos<b.pos,visible:()=>true,idOf:e=>e.id};
  const state={epoch:1,job:'job',claim:'checksum'}, b={uid:1,epoch:1,room:'origin'};
  const current=()=>true, orig='url',url=()=>orig,room=()=>o.switched?'other':'origin';
  const m={until:190000,job:state.job,digest:state.claim};
  const old={id:1},prev={last:old,entries:o.repeat?[entry,old]:[old]};
  const x={source:{prev}}, latest=()=>({last:o.virtual?entry:null}),ctbFindNewGptUserTurn=()=>o.missing||o.virtual||now<(o.delay||0)?null:entry;
  const ctbGptPostedInlineMatches=(e,t)=>e===entry&&t===expected&&!o.mismatch;
  const chatgpt_isStreaming=()=>!!o.streaming;
  ${section(' const assistantSelector90=', ' // Never return text,')}
  return (async()=>{${section('     // One click only.', '   }finally{')}})();
`);
(async()=>{
  for(const selector of ['data-turn=', 'data-message-author-role=', 'data-conversation-role=', 'data-chatgpt-search-unit-key']){
    assert.equal((await test({selector})).code,'OBSERVED');
  }
  for(const [opts,code] of [
    [{virtual:true,streaming:true},'OBSERVED'],[{virtual:true,repeat:true,streaming:true},'NO_NEW_TURN'],
    [{virtual:true,mismatch:true,streaming:true},'NO_NEW_TURN'],[{delay:55000,streaming:true},'OBSERVED'],
    [{switched:true},'CHANGED'],[{missing:true},'NO_NEW_TURN'],
    [{mismatch:true,streaming:true},'BODY_UNCONFIRMED'],
    [{selector:'data-turn=',before:true},'ANSWER_NOT_STARTED'],
    [{},'ANSWER_NOT_STARTED'],[{streaming:true},'OBSERVED']
  ]) assert.equal((await test(opts)).code,code);
  console.log('14 receipt scenarios passed');
})();

// Inline formatting must preserve all non-formatting characters.
const matches=Function('ctbGptPostedInlineMatches','chatgpt_getComparableText','chatgpt_readCodeNodeText',
  section(' function inlineSource90(', ' // Never return text,')+'return matchesReport90;'
)(()=>false,s=>s.trim().replace(/\s+/g,' '),n=>n.textContent);
function rendered(pre=false){
  const body={isConnected:true,querySelector:q=>q==='code'?{}:null,
    cloneNode(){
      const values=['a.js','b.js','c.js'];
      return {get textContent(){return 'Result '+values.join(' ')+' done'},
        querySelectorAll:()=>values.map((textContent,i)=>({textContent,
          closest:()=>pre,replaceWith:s=>{values[i]=s}}))};
    }};
  return {message:body};
}
const report='Result \x60a.js\x60 \x60b.js\x60 \x60c.js\x60 done';
assert(matches(rendered(),report));
assert(!matches(rendered(true),report));
assert(!matches(rendered(),report.replace('b.js','d.js')));
assert(!matches(rendered(),report.replace(' done','')));
assert(!matches(rendered(),report.replaceAll('\x60','')));
console.log('5 inline code scenarios passed');

const send=Function('chatgpt_pasteAutoReturnOnce','ctbAutoReturnText','chatgpt_findSendButton',
  'chatgpt_getComposerForm','setTimeout','return '+section('async function chatgpt_sendDirect63(', 'async function chatgpt_pasteInput('));
(async()=>{
  for(const [failures,edit,expectedClicks,expectedChecks] of [[0,false,1,1],[2,false,1,3],[6,false,0,5],[1,true,0,1]]){
    let clicks=0,checks=0,pastes=0;
    const run=send(()=>++pastes,()=>edit&&checks?'changed':'body',()=>({click(){clicks++}}),()=>null,
      (fn,ms)=>{if(ms<3500)queueMicrotask(fn)});
    const res=await run({},'body',{guard44:()=>true,notice63:()=>false,until63:Date.now()+60000,
      pasted63(){},verifyTab44:async()=>++checks<=failures?'VERIFY_TAB':'OK'});
    assert.equal(clicks,expectedClicks);assert.equal(checks,expectedChecks);
    assert.equal(pastes,1);assert.equal(res.sent,!!expectedClicks);
  }
  console.log('4 pre-click verification scenarios passed');
})();
const fenceTest=Function('chatgpt_extractCodeText',section(' function fenced90(', ' function matchesReport90(')+'return fenced90;')(()=> 'one\ntwo\n');
const block={querySelector:()=>null,querySelectorAll:()=>[]};
assert(fenceTest({querySelectorAll:()=>[block]}).includes('\x60\x60\x60text\none\ntwo\n\x60\x60\x60'));
assert.deepEqual(fenceTest({querySelectorAll:()=>[block,block]}),[]);
assert.deepEqual(fenceTest({querySelectorAll:()=>[{querySelector:()=>true}]}),[]);

// A long preview may authorize one expansion, never an acknowledgement.
const compare=Function('ctbGptPostedInlineMatches','chatgpt_getComparableText',
  section(' function postedBody90(', ' // Never return text,')+'return matchesReport90;')(
    (entry,text)=>entry.message.innerText===text,s=>s.replace(/\s+/g,' ').trim());
const longReport='[stage] '+('report line\n'.repeat(900))+'final result';
function preview(label,expected=longReport){
  const button={innerText:label,closest:()=>null,click(){this.clicked=(this.clicked||0)+1}};
  const message={isConnected:true,innerText:expected.slice(0,10000),querySelector:()=>null,
    querySelectorAll:()=>[button]};
  return {message,button};
}
const folded=preview('더 보기');
assert(!compare(folded,longReport));
assert(!compare(folded,longReport));
assert.equal(folded.button.clicked,1);
folded.message.innerText=longReport.slice(0,-1);
assert(!compare(folded,longReport));
folded.message.innerText=longReport;
assert(compare(folded,longReport));
for(const other of [preview('Send'),preview('Show more','different '+longReport)]){
  assert(!compare(other,longReport));
  assert(!other.button.clicked);
}
