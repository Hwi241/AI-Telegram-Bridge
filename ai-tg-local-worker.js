// Local laptop adapter. The approved bridge stays in background.js.
;(() => {
  'use strict';
  const ids = chrome.runtime.getManifest().externally_connectable?.ids;
  const controller = Array.isArray(ids) && ids.length === 1 && /^[a-p]{32}$/.test(ids[0]) ? ids[0] : null;
  const release='4dcea2bf5355258d230cf8fd10ccac1d1ef0aefe92ff12aba13a8da181dde05b', boot=crypto.randomUUID();
  const active = new Set(['sending','awaiting_job','awaiting_result','collecting_result',
    'delivering','awaiting_gpt','chain_dispatching']);
  let healthy=false, reloading=false;
  function trusted(s) {
    return !!controller && !!s && s.id===controller && !s.tab &&
      (!s.url || s.url==='chrome-extension://'+controller+'/background.js');
  }
  async function busy(room) {
    const rows = typeof ctbReadReturnRoutes==='function' ? await ctbReadReturnRoutes()
      : (await chrome.storage.local.get('bridge_auto_return_routes')).bridge_auto_return_routes || [];
    if (!Array.isArray(rows)) return true;
    return rows.some(r=>{
      if(!active.has(r?.status))return false;
      if(!room)return true;
      const other=makeDirectKit44().room(String(r.sourceConversationUrl||'').split(/[?#]/)[0]);
      return !other||other===room;
    });
  }
  async function snapshot() {
    const list=(await chrome.tabs.query({url:['https://chatgpt.com/*','https://chat.openai.com/*','https://web.telegram.org/*']}))
      .filter(t=>!t.incognito && Number.isInteger(t.id));
    const tabs=await Promise.all(list.slice(0,16).map(async t=>{
      const site=t.url?.startsWith('https://web.telegram.org/')?'telegram':'chatgpt';
      const info={id:t.id,site,discarded:!!t.discarded,build:null};
      if (t.discarded || t.pendingUrl) return info;
      try {
        const r=await Promise.race([chrome.tabs.sendMessage(t.id,{action:'ctbGetErrorReport'},{frameId:0}),
          new Promise(res=>setTimeout(()=>res(null),1800))]);
        if (r?.site===site && typeof r.build==='string' && /^[0-9]{2,5}(?:-[0-9]{1,5}){1,3}(?:-test)?$/.test(r.build)) {
          info.build=r.build;
          info.streaming=r.streaming===true;
          info.sending=r.chain?.sending===true;
          if(['NEW_ON','NEW_OFF','OUTSIDE','LOADING','INITIALIZING','OFF','HOLD','IN_PROGRESS','ON'].includes(r.direct49))info.direct49=r.direct49;
        }
      } catch {}
      return info;
    }));
    return {release,boot,healthy,tabCount:list.length,tabs,
      busy:reloading || routes44.busy() || await busy() || tabs.some(t=>t.streaming||t.sending) || list.length>16};
  }
// AI-TG 011-44. Shared by the isolated content script, worker and VM controller.
function makeDirectKit44(){
  const id=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
  const validId=s=>typeof s==='string'&&id.test(s);
  const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
  const job=s=>typeof s==='string'&&/^J-[0-9]{4,12}$/.test(s);
  const project=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(s);
  function room(href){
    const s=String(href||'').match(/^https:\/\/chatgpt\.com\/(?:g\/[^/?#]+\/)?c\/([a-f0-9-]+)\/?$/);
    return s&&validId(s[1])?s[1]:'';
  }
  const size=s=>new TextEncoder().encode(s).length;
  // The title is user text. Only the private transport needs a short token.
  function parse(s){
    if(typeof s!=='string'||!s.isWellFormed()||size(s)>120000)return null;
    const lines=s.replace(/\r\n?/g,'\n').trim().split('\n');
    if(lines.shift()?.trim()!=='/run'||lines.at(-1)?.trim()!=='실행해')return null;
    // Header settings are assertions only. Never pass them as job overrides.
    const expected={};
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      if(/^\s*(?:\/(?:run2?|auto2?|fullauto2?)(?:\s|$)|REQUEST_ID\s*:)/i.test(line))return null;
      if(!/^\s*CODEX_(MODEL|SPEED)\s*:/i.test(line))continue;
      const m=/^\s*CODEX_(MODEL|SPEED)\s*:\s*(\S+)\s*$/.exec(line);
      if(!m||i>4||expected[m[1]]||
          !(m[1]==='MODEL'?/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/:/^(low|medium|high)$/).test(m[2]))return null;
      expected[m[1]]=m[2];
      lines[i]='';
    }
    if(!lines.slice(0,-1).some(x=>x.trim()))return null;
    // Only the header can supply the stage, never an example in the body.
    const header=lines.find(line=>line.trim() &&
      !/^\s*(?:프로젝트|project)\s*[:：=]\s*[\w.-]+\s*$/i.test(line));
    const label=/^\s*\[([^\]\n]+)\]/.exec(header||'')?.[1]?.trim();
    const stage=/^[a-zA-Z0-9-]{1,40}$/.test(label||'')?label:'RUN';
    return {stage,prompt:lines.join('\n'),expected};
  }
  function normalizeReply(s){
    return typeof s==='string'?s.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ')
      .replace(/\u200b/g,'').replace(/[ \t]+\n/g,'\n').replace(/\n+$/g,''):s;
  }
  function report(s){
    return typeof s==='string'&&s.isWellFormed()&&!!s.trim()&&size(s)<=120000&&!s.includes('\0');
  }

  const binding=b=>b&&validId(b.room)&&validId(b.aid)&&validId(b.uid)&&b.uid!==b.aid&&
    validId(b.epoch)&&hex(b.hash)&&project(b.project)&&typeof b.stage==='string'&&
    /^[A-Za-z0-9-]{1,40}$/.test(b.stage);
  const fields=['room','uid','aid','epoch','hash','stage','project'];
  const equal=(a,b)=>!!binding(a)&&!!binding(b)&&fields.every(k=>a[k]===b[k]);
  const route=b=>Object.fromEntries(fields.map(k=>[k,b[k]]));
  const eligible=(s,b)=>s?.on===true&&binding(b)&&s.epoch===b.epoch&&s.room===b.room&&
    (validId(s.base)?s.base!==b.aid:s.seen!==b.uid)&&
    (!s.pending||equal(s.pending,b))&&!s.hold;
  const key=room=>'ctb.direct44.'+room;
  return {validId,hex,room,job,project,size,normalizeReply,report,parse,binding,equal,route,eligible,key};
}
// 011-50. Tokens refer to one document or to a validated sidebar link.
// Only this worker holds the URLs. No user-supplied URLs or tab IDs.
function makeRooms50({chrome,K,locked,record=()=>{},uuid=()=>crypto.randomUUID(),now=Date.now}){
  const tabs=chrome.tabs,session=chrome.storage.session,store='ctb.rooms52.session';
  const result=code=>({code});
  const title=s=>String(s||'').replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,160);
  function parse(raw){
    try{
      const u=new URL(raw);
      if(u.origin!=='https://chatgpt.com'||u.username||u.password||u.searchParams.has('temporary-chat')||raw.length>2048)return null;
      const url=u.origin+u.pathname,room=K.room(url);
      if(room&&!/^\/(?:g\/[a-zA-Z0-9_%.-]+\/)?c\/[a-f0-9-]{36}\/?$/.test(u.pathname))return null;
      if(!room&&!/^\/(?:g\/[^/?#]+\/?)?$/.test(u.pathname))return null;
      return {room,url};
    }catch{return null}
  }
  const supported=t=>!!(t&&!t.incognito&&Number.isSafeInteger(t.id)&&t.id>0&&parse(t.url));
  const stable=t=>supported(t)&&!t.discarded&&!t.pendingUrl&&t.status==='complete';
  const same=(t,r)=>supported(t)&&t.id===r.tab&&t.windowId===r.win&&t.url===r.url&&!t.pendingUrl;
  const readTabs=async()=> (await tabs.query({})).filter(t=>!t.incognito);
  const matches=(rows,r)=>rows.filter(t=>[t.url,t.pendingUrl].some(url=>parse(url)?.room===r));
  async function page(t,m,ms){
    if(!stable(t))return result('CHANGED');
    let timer;
    try{return await Promise.race([
      tabs.sendMessage(t.id,{action:'rooms50',url:t.url,...m,until:now()+ms},{frameId:0}),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(result('BUSY')),ms+50)})
    ])||result('CHANGED')}catch{return result('CHANGED')}finally{clearTimeout(timer)}
  }
  const keyRecord=(t,page)=>({tab:t.id,win:t.windowId,url:t.url,page});
  const focus=async t=>{
    if(!t||!same(await tabs.get(t.id),keyRecord(t)))return result('CHANGED');
    await tabs.update(t.id,{active:true});
    await chrome.windows.update(t.windowId,{focused:true});
    return result('FOCUSED');
  };
  const suspended=async t=>{
    const {room}=parse(t.url);
    if(!room)return false;
    const key=K.key(room),s=(await chrome.storage.local.get(key))[key];
    return !s||s.room!==room||!!(s.pending||s.job||s.hold||s.claim||s.unset);
  };
  // The browser stores short-lived tab fingerprints. No URLs leave it in tab menus.
  const normal52=t=>!!t&&!t.incognito&&Number.isSafeInteger(t.id)&&t.id>0&&Number.isInteger(t.windowId);
  const gpt52=t=>{
    try{const host=new URL(t.url).hostname.toLowerCase().replace(/\.$/,'');
      return host==='chatgpt.com'||host.endsWith('.chatgpt.com')||host==='chat.openai.com'
    }catch{return false}
  };
  const settled52=t=>normal52(t)&&typeof t.url==='string'&&!!t.url&&!t.pendingUrl&&(t.status==='complete'||t.discarded===true);
  const hash52=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))),b=>b.toString(16).padStart(2,'0')).join('');
  const label52=t=>{
    let u;try{u=new URL(t.url)}catch{return '제목 없는 탭'}
    if(u.protocol==='file:')return '로컬 파일';
    if(['data:','blob:','javascript:','view-source:'].includes(u.protocol))return '브라우저 문서';
    if(u.protocol==='chrome-extension:')return '확장 프로그램';
    if(u.href==='chrome://newtab/'||u.href==='about:blank')return '새 탭';
    const s=title(t.title).replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi,'').trim();
    return title((gpt52(t)?s.replace(/^ChatGPT\s*[-–—]\s*/,'').replace(/\s*[|–—-]\s*ChatGPT$/,''):s)||u.hostname||'제목 없는 탭');
  };
  const signature52=t=>hash52(JSON.stringify([t.id,t.windowId,t.url,t.pendingUrl||'',!!t.pinned,!!t.discarded,t.status||'']));
  const valid52=async(t,r)=>normal52(t)&&!t.pendingUrl&&r.tab===t.id&&r.win===t.windowId&&r.sig===await signature52(t);
  const order52=(a,b)=>Number(gpt52(b))-Number(gpt52(a))||a.windowId-b.windowId||(a.index||0)-(b.index||0)||a.id-b.id;
  const regular52=arr=>arr.filter(normal52).sort(order52);
  async function inventory52(list){
    const all=regular52(list);
    return Promise.all(all.map(async(t,i)=>{
      const g=gpt52(t),pageTag=g&&stable(t)?await page(t,{act:'stamp'},1000):null;
      const ref=pageTag?.code==='OK'&&K.validId(pageTag.page)?pageTag.page:'';
      const canClose=!!(all.length>1&&!t.pinned&&settled52(t)&&(!g||ref));
      return {tab:t.id,win:t.windowId,sig:await signature52(t),page:ref,group:g?'tab':'other',
        title:(i+1)+'. '+label52(t).slice(0,115),canClose,token:uuid()};
    }));
  }
  // Compare complete addresses locally, including query and fragment.
  function candidates52(rows,list,kind){
    const byId=new Map(rows.map(r=>[r.tab,r]));
    const groups=new Map(),out=[];
    const order=(a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||Number(!!b.active)-Number(!!a.active)||
      Number(b.lastAccessed||0)-Number(a.lastAccessed||0)||a.id-b.id;
    for(const t of regular52(list)){
      const r=byId.get(t.id);
      if(!r||!settled52(t))continue;
      if(kind==='others'){
        if(!gpt52(t)&&r.group==='other'&&r.canClose&&!t.pinned)out.push(t);
      }else{
        if(!groups.has(t.url))groups.set(t.url,[]);
        groups.get(t.url).push(t);
      }
    }
    if(kind==='duplicates'){
      for(const g of groups.values()){
        g.sort(order);
        for(const t of g.slice(1))if(!t.pinned&&byId.get(t.id).canClose)out.push(t);
      }
    }
    if(out.length&&out.length===list.length)out.sort(order).shift();
    const ids=new Set(out.map(t=>t.id));
    return rows.filter(r=>ids.has(r.tab));
  }
  const sameSet52=(a,b)=>a.length===b.length&&a.every((r,i)=>r.tab===b[i].tab&&r.sig===b[i].sig);
  async function unchanged52(all,list){
    const current=regular52(list);
    if(current.length!==all.length)return false;
    const sigs=await Promise.all(current.map(signature52));
    return all.every((r,i)=>r.sig===sigs[i]);
  }
  async function pack52(obj){
    const offset=obj.pos;
    obj.forward=offset+8<obj.rows.length?uuid():null;
    obj.back=offset>0?uuid():null;
    await session.set({[store]:obj});
    return {code:'TABS52',kind:obj.kind,total:obj.rows.length,gpt:obj.rows.filter(r=>r.group==='tab').length,
      offset,forward:obj.forward,back:obj.back,token:obj.ticket,others:obj.others,duplicates:obj.duplicates,
      rows:obj.rows.slice(offset,offset+8).map(({title,group,canClose,token})=>({title,group,canClose,token}))};
  }
  async function reload64(m,obj,list){
    if(obj?.kind!=='tabs'||!K.validId(m.token))return result('STALE');
    const batch=m.act==='reloadGPT';
    if(batch&&obj.ticket!==m.token)return result('STALE');
    const rows=obj.rows.filter(r=>batch?r.group==='tab':r.token===m.token);
    if(!rows.length)return result('STALE');
    if(await locked())return result('BUSY');
    await session.remove(store);
    const run=async r=>{
      try{
        const t=list.find(t=>t.id===r.tab);
        if(!t||!settled52(t)||!await valid52(t,r)||gpt52(t)!==(r.group==='tab'))return 0;
        if(r.group==='tab'){
          const rid=K.room(t.url.split(/[?#]/)[0]);
          if(rid){
            const key=K.key(rid),s=(await chrome.storage.local.get(key))[key];
            if(s?.pending||s?.claim||s?.job)return 0;
          }
          if(!t.discarded){
            if(r.page&&stable(t)){
              const a=await page(t,{act:'refreshGuard64',page:r.page},1400);
              if(a.code!=='SAFE'||a.page!==r.page)return 0;
            }else{
              // A stalled content script may not answer. Check the editor without focusing it.
              const [v]=await chrome.scripting.executeScript({target:{tabId:t.id,frameIds:[0]},world:'ISOLATED',args:[t.url],func:url=>
                location.href===url&&!document.querySelector('[data-testid="stop-button"],form [role="progressbar"],form [data-testid*="attachment"]')&&
                !Array.from(document.querySelectorAll('textarea,[contenteditable="true"],input[type=file]')).some(n=>
                  n.files?.length||n.value?.trim()||n.innerText?.trim()||n.querySelector('img,[data-mention]'))});
              if(v?.result!==true)return 0;
            }
          }
        }
        if(!await valid52(await tabs.get(t.id),r))return 0;
        if(r.group==='tab')record(t.id,'REFRESH',batch?'MANUAL_ALL':'MANUAL_ONE');
        await tabs.reload(t.id);
        return 1;
      }catch{return 0}
    };
    const count=(await Promise.all(rows.map(run))).reduce((a,b)=>a+b,0);
    return {code:'REFRESH64',count,skipped:rows.length-count};
  }

  async function manager52(m,obj,list){
    if(m.act==='tabs'||m.act==='stats52'){
      const rows=await inventory52(list);
      const others=candidates52(rows,list,'others').length,duplicates=candidates52(rows,list,'duplicates').length;
      if(m.act==='stats52')return {code:'COUNTS52',total:rows.length,gpt:rows.filter(r=>r.group==='tab').length,others,duplicates};
      return pack52({kind:'tabs',rows,others,duplicates,ticket:uuid(),pos:0,until:now()+600000});
    }
    if(!obj||!K.validId(m.token))return result('STALE');
    if(m.act==='page52'){
      if(m.token===obj.forward)obj.pos+=8;
      else if(m.token===obj.back)obj.pos-=8;
      else return result('STALE');
      return pack52(obj);
    }
    if(m.token!==obj.ticket)return result('STALE');
    if(m.act==='others'||m.act==='duplicates'){
      if(obj.kind!=='tabs')return result('STALE');
      if(!await unchanged52(obj.rows,list))return result('CHANGED');
      const rows=candidates52(obj.rows,list,m.act);
      if(!rows.length)return result('NOTHING52');
      return pack52({kind:m.act,rows,all:obj.rows,pos:0,until:now()+45000,ticket:uuid(),others:0,duplicates:0});
    }
    if(m.act!=='apply52'||!['others','duplicates'].includes(obj.kind)||!obj.rows.length)return result('STALE');
    await session.remove(store);
    return close52(obj.rows,list,obj);
  }
  async function close52(rows,list,plan){
    if(!rows.length||!rows.every(r=>r.canClose))return result('BLOCKED');
    const verify=async current=>{
      if(current.length<=rows.length)return 'LAST';
      if(plan&&(!await unchanged52(plan.all,current)||!sameSet52(rows,candidates52(plan.all,current,plan.kind))))return 'CHANGED';
      const byId=new Map(current.map(t=>[t.id,t]));
      const guards=await Promise.all(rows.map(async r=>{
        const t=byId.get(r.tab);
        if(!settled52(t)||t.pinned||!await valid52(t,r)||gpt52(t)!==(r.group==='tab'))return 'CHANGED';
        if(gpt52(t)&&(!stable(t)||!r.page||await suspended(t)))return 'BLOCKED';
        return '';
      }));
      return guards.find(Boolean)||'';
    };
    const first=await verify(list);
    if(first)return result(first);
    if(await locked())return result('BUSY');
    const safe=await Promise.all(rows.filter(r=>r.group==='tab').map(async r=>{
      const t=list.find(t=>t.id===r.tab),a=await page(t,{act:'guard',page:r.page},1150);
      return a.code==='SAFE'&&a.page===r.page
    }));
    if(!safe.every(Boolean)||await locked())return result('BLOCKED');
    const final=await readTabs(),changed=await verify(final);
    if(changed)return result(changed);
    if(plan&&now()>=plan.until)return result('STALE');
    const ids=rows.map(r=>r.tab);
    if(new Set(ids).size!==ids.length)return result('CHANGED');
    try{
      await tabs.remove(ids.length===1?ids[0]:ids);
      const remaining=await readTabs();
      if(remaining.some(t=>ids.includes(t.id)))return result('CLOSE_UNKNOWN');
      return plan?{code:'CLOSED52',count:ids.length}:result('CLOSED');
    }catch{return result('CLOSE_UNKNOWN')}
  }
  async function manageOne52(m,r,list){
    const t=list.find(t=>t.id===r.tab);
    if(!await valid52(t,r))return result('CHANGED');
    if(m.act==='close')return close52([r],list,null);
    if(m.act!=='open'||!await valid52(await tabs.get(t.id),r))return result('CHANGED');
    await tabs.update(t.id,{active:true});
    await chrome.windows.update(t.windowId,{focused:true});
    return result('FOCUSED');
  }

  async function perform(m,r,all){
    if(r.group==='tab'||r.group==='other')return manageOne52(m,r,all);
    if(m.act!=='open'||!['pin','recent','hit'].includes(r.group))return result('STALE');
    const ref=parse(r.url);
    if(!ref?.room||ref.url!==r.url)return result('CHANGED');
    const found=matches(all,ref.room);
    if(found.length>1)return result('DUPLICATE');
    if(found.length)return focus(found[0]);
    if(await locked())return result('BUSY');
    const latest=matches(await readTabs(),ref.room);
    if(latest.length)return result('CHANGED');
    await tabs.create({url:ref.url,active:true});
    return result('OPENED');
  }
  async function handle(m){
    if(m?.op!=='rooms50'||!['home','tabs','find','open','close','more','deeper','start','probe','stats52','others','duplicates','apply52','page52','reloadOne','reloadGPT'].includes(m.act))return result('STALE');
    const storeObj=(await session.get(store))[store];
    const active=storeObj&&storeObj.until>now()?storeObj:null;
    const list=await readTabs(),gpt=list.filter(supported);
    if(['reloadOne','reloadGPT'].includes(m.act))return reload64(m,active,list);
    if(['tabs','stats52','others','duplicates','apply52','page52'].includes(m.act))return manager52(m,active,list);
    if(m.act==='open'||m.act==='close'){
      if(!active||['others','duplicates'].includes(active.kind))return result('STALE');
      const row=active?.rows?.find(x=>x.token===m.token);
      if(!row||!K.validId(m.token))return result('STALE');
      await session.remove(store);
      return perform(m,row,list);
    }
    if(m.act==='start'){
      if(gpt.length||await locked())return result('CHANGED');
      await tabs.create({url:'https://chatgpt.com/',active:true});
      return result('OPENED');
    }
    const pack=async obj=>{
      const kind=obj.kind,size=kind==='home'?24:8,start=obj.pos;
      const rows=obj.rows.slice(start,start+size).map(({token,title,group,open,canClose})=>({token,title,group,open:!!open,canClose:!!canClose}));
      obj.more=start+size<obj.rows.length?uuid():null;
      obj.deeper=obj.continue&&!obj.more?uuid():null;
      await session.set({[store]:obj});
      return {code:'MENU50',kind,rows,partial:!!obj.partial,more:obj.more,deeper:obj.deeper};
    };
    if(m.act==='more'){
      if(!active||!K.validId(m.token)||active.more!==m.token)return result('STALE');
      active.pos+=active.kind==='home'?24:8;
      return pack(active);
    }
    const data={until:now()+600000,rows:[],pos:0,kind:m.act};
    if(!gpt.length)return result('NO_TAB');
    if(m.act==='deeper'&&(!active||!K.validId(m.token)||active.deeper!==m.token))return result('STALE');
    const q=m.act==='deeper'?active.q:m.q;
    if(['find','deeper'].includes(m.act)&&(typeof q!=='string'||q!==title(q)||!q||q.length>96))return result('STALE');
    if(q)data.q=q;
    const eligible=gpt.filter(stable).sort((a,b)=>Number(b.active)-Number(a.active));
    let reply,source;
    const act=m.act==='probe'?'home':m.act;
    for(const t of eligible.slice(0,4)){
      if(act==='deeper'&&t.id!==active.source)continue;
      reply=await page(t,{act,q},act==='home'?900:2900);
      if(reply.code==='OK'&&Array.isArray(reply.items)){source=t;break}
      if(reply.code==='BUSY')break;
    }
    if(!source)return result(reply?.code==='BUSY'?'BUSY':'NO_SIDE');
    if(!same(await tabs.get(source.id),keyRecord(source)))return result('CHANGED');
    data.source=source.id;data.kind=act==='home'?'home':'find';
    data.partial=reply.partial===true;data.continue=reply.deeper===true;
    const seen=new Set();
    let recent=0,pins=0;
    const norm=s=>s.normalize('NFC').toLowerCase().replace(/\s/g,'');
    for(const item of reply.items.slice(0,300)){
      const ref=parse(item.url),text=title(item.title);
      if(!ref?.room||ref.url!==item.url||!text||seen.has(ref.room))continue;
      if(q&&!norm(text).includes(norm(q)))continue;
      seen.add(ref.room);
      if(!q&&item.pin)pins++;
      if(!q&&!item.pin&&++recent>5)continue;
      data.rows.push({token:uuid(),title:text,url:ref.url,group:q?'hit':item.pin?'pin':'recent',open:!!matches(list,ref.room).length});
    }
    if(m.act==='probe')return {code:'SHAPE50',pins,recent:Math.min(recent,5),tabs:gpt.length};
    return pack(data);
  }
  return handle;
}

// Trusted controller transport only. No network ports or browser-wide injection.
  const routes44=(()=>{
    const K=makeDirectKit44(), local=chrome.storage.local, session=chrome.storage.session;
    let tail=Promise.resolve(),sending=false,cursor=0;
    const serial=fn=>{const p=tail.then(fn,fn);tail=p.catch(()=>{});return p};
    const hold=()=>({code:'HOLD'});
    const chat=t=>K.room((t.url||'').split(/[?#]/)[0]);
    const read=async k=>(await local.get(k))[k];
    const write=(room,s)=>local.set({[K.key(room)]:s});
    const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
    const decode=s=>new TextDecoder('utf-8',{fatal:true}).decode(bytes(s));
    const encode=s=>{
      const b=new TextEncoder().encode(s);let a='';
      for(let i=0;i<b.length;i+=8192)a+=String.fromCharCode(...b.subarray(i,i+8192));
      return btoa(a);
    };
    // Prefer a responding tab, then keep that binding until it fails or navigates.
    const unavailable82=new Map();
    const reinjected82=new Map();
    const all=async()=>{
      const one=new Map(),live=new Set();
      for(const t of await chrome.tabs.query({})){
        const room=chat(t);
        if(!room||t.incognito||t.status!=='complete'||t.discarded||t.pendingUrl)continue;
        live.add(t.id);
        const old=one.get(room);
        const rank=tab=>unavailable82.get(tab.id)===room?1:0;
        if(!old||rank(t)<rank(old)||(rank(t)===rank(old)&&t.id<old.id))one.set(room,t);
      }
      for(const map of [unavailable82,reinjected82]){
        for(const id of map.keys())if(!live.has(id))map.delete(id);
      }
      return [...one.values()];
    };
    const find=async room=>(await all()).find(t=>chat(t)===room);
    async function recover82(t,s){
      if(reloading||sending||Date.now()-(reinjected82.get(t.id)||0)<60000)return;
      reinjected82.set(t.id,Date.now());
      try{
        const now=await chrome.tabs.get(t.id);
        if(now.incognito||now.discarded||now.pendingUrl||now.status!=='complete'||chat(now)!==s.room)return;
        // Never reload a page or duplicate a listener in a busy content script.
        const [probe]=await chrome.scripting.executeScript({target:{tabId:t.id,frameIds:[0]},
          func:()=>!window.__AI_TELEGRAM_BRIDGE_CONTENT_LOADED__});
        if(!probe?.documentId||probe.result!==true||reloading||sending)return;
        await chrome.scripting.executeScript({target:{tabId:t.id,documentIds:[probe.documentId]},files:['content.js']});
      }catch{ /* The VM reports persistent outages. */ }
    }
    async function tabCall(t,op,s,extra={}){
      let timer;
      try{
        const response=await Promise.race([
          chrome.tabs.sendMessage(t.id,{action:'directTab44',op,epoch:s.epoch,room:s.room,
            until:Date.now()+(op==='post'?195000:4500),...extra},{frameId:0}).catch(()=>null),
          new Promise(resolve=>{timer=setTimeout(()=>resolve(null),op==='post'?215000:2100)})
        ]);
        if(op==='scan'||op==='check'){
          if(response?.code)unavailable82.delete(t.id);
          else{
            unavailable82.set(t.id,s.room);
            await recover82(t,s);
          }
        }
        return response||hold();
      }finally{clearTimeout(timer)}
    }
    chrome.runtime.onMessage.addListener((m,s,reply)=>{
      if(m?.action==='directFinal44'){
        if(s.id!==chrome.runtime.id||s.frameId!==0||!s.tab||s.tab.incognito||!K.binding(m.b)||
            !K.job(m.job)||!K.hex(m.digest)||chat(s.tab)!==m.b.room)return;
        (async()=>{
          const st=await read(K.key(m.b.room)),once=await read('ctb.once44.'+m.job);
          const ok=!!(healthy&&!reloading&&sending&&st?.on&&!st.hold&&K.equal(st.pending,m.b)&&
            st.epoch===m.b.epoch&&st.job===m.job&&st.claim===m.digest&&once?.code==='IN_FLIGHT'&&
            once.digest===m.digest&&K.equal(once.b,m.b)&&(await find(m.b.room))?.id===s.tab.id);
          return ok?{ok}:{ok,reason:!healthy||reloading||!sending?'VERIFY_WORKER':
            !st?.on||st.hold||!K.equal(st.pending,m.b)||st.job!==m.job||st.claim!==m.digest?'VERIFY_STATE':
            once?.code!=='IN_FLIGHT'||once.digest!==m.digest||!K.equal(once.b,m.b)?'VERIFY_CLAIM':'VERIFY_TAB'};
        })().then(reply,()=>reply({ok:false,reason:'VERIFY_ERROR'}));return true;
      }
      if(m?.action==='directDefault49'){
        if(s.id!==chrome.runtime.id||s.frameId!==0||!s.tab||s.tab.incognito||
           !K.validId(m.room)||!K.validId(m.uid)||chat(s.tab)!==m.room||
           (s.url&&K.room(s.url.split(/[?#]/)[0])!==m.room)||
           typeof m.on!=='boolean'||typeof m.first!=='boolean'||(m.first&&!m.on))return;
        serial(async()=>{
          if(await read(K.key(m.room))!==undefined)return {ok:false,existing:true};
          if(!healthy||reloading||sending||await busy(m.room)||(await find(m.room))?.id!==s.tab.id)return {ok:false};
          const rec={on:m.on,room:m.room,epoch:crypto.randomUUID(),seen:m.first?'':m.uid,status:'대기'};
          if(m.first)rec.firstUid=m.uid;
          await write(m.room,rec);
          return {ok:true};
        }).then(reply,()=>reply({ok:false}));return true;
      }

      if(m?.action!=='directToggle44'||s.id!==chrome.runtime.id||s.frameId!==0||!s.tab||
          s.tab.incognito||!K.validId(m.room)||chat(s.tab)!==m.room||typeof m.on!=='boolean')return;
      serial(async()=>{
        const current=await read(K.key(m.room));
        if(m.epoch!==current?.epoch)return {ok:false};
        if(m.on&&(!healthy||reloading||!K.validId(m.uid)||(await find(m.room))?.id!==s.tab.id||await busy(m.room)))return {ok:false};
        await write(m.room,{on:m.on,room:m.room,epoch:crypto.randomUUID(),project:current?.project,seen:m.uid||'',status:'대기'});
        return {ok:true};
      }).then(reply,()=>reply({ok:false}));return true;
    });
    function waiting57(b,status){
      return {on:true,epoch:b.epoch,room:b.room,project:b.project,
        seen:b.uid,base:b.aid,status:status+' · 새 요청 대기'};
    }
    async function complete(m,result){
      const k='ctb.once44.'+m.job,rec=await read(k);
      if(rec?.code!=='IN_FLIGHT'||rec.digest!==m.digest||!K.equal(rec.b,m.b))return;
      const success=result?.code==='OBSERVED';
      // A busy job must not leave an overdue refresh poised to wipe a late reply.
      const tab=await find(m.b.room).catch(()=>null);
      if(tab){
        const now=Date.now();
        await session.set({['ctb.clock17.'+tab.id]:{epoch:m.b.epoch,since:now,attempt:now}}).catch(()=>{});
        event17(tab.id,'RECEIPT',result?.code||'NO_REPLY');
      }
      const reason=/^[A-Z_]{2,32}$/.test(result?.code)?result.code:'NO_REPLY';
      // HOLD is this job's wire receipt in VM52. It must never pause the room.
      const receipt={...rec,code:success?'OBSERVED':'HOLD',reason};
      const s=await read(K.key(m.b.room)),changes={[k]:receipt};
      if(s?.on&&s.epoch===m.b.epoch&&s.job===m.job&&s.claim===m.digest&&K.equal(s.pending,m.b)){
        changes[K.key(m.b.room)]=waiting57(m.b,
          m.job+(success?' 회신 확인':' '+({
            PASTE_BLOCKED:'입력 중단',PASTE_EMPTY:'붙여넣기 실패',BUTTON_NOT_READY:'보내기 버튼 대기 만료',
            TAB_CHANGED:'탭 확인 실패',USER_EDIT:'직접 입력 감지',CLICK_ERROR:'버튼 클릭 오류',
            ANSWER_NOT_STARTED:'본문 일치·답변 시작 미확인',BODY_UNCONFIRMED:'전송 본문 미확인',
            NO_NEW_TURN:'전송 후 확인 불가',GUARD_HOLD:'전송 전 상태 변경'
          }[reason]||'회신 미확인')));
      }
      await local.set(changes);
    }

    async function preferences64(op){
      const names=['bridge_gpt_auto_refresh_v1','bridge_initial_auto_run_v1'];
      const backup='ctb.before64.preferences';
      const values=await local.get([...names,backup]);
      if(op==='disable64'){
        const update={};
        if(!values[backup])update[backup]=Object.fromEntries(names.filter(k=>Object.hasOwn(values,k)).map(k=>[k,values[k]]));
        for(const k of names)update[k]={...values[k],enabled:false};
        await local.set(update);
      }else if(op==='restore64'){
        if(values[backup]){
          await local.set(values[backup]);
          await local.remove(names.filter(k=>!Object.hasOwn(values[backup],k)));
          await local.remove(backup);
        }
        return {code:'RESTORED'};
      }
      const now=await local.get(names);
      return {code:names.every(k=>now[k]?.enabled===false)?'BOTH_OFF':'CHECK_PREFS'};
    }

    async function check60({op,room,tab}){
      if(tab!==undefined){
        const target=(await all()).find(t=>t.id===tab);
        if(!target||room!==undefined&&room!==chat(target))return hold();
        room=chat(target);
      }else if(room===undefined){
        const tabs=await all();
        if(tabs.length!==1)return hold();
        room=chat(tabs[0]);
      }
      if(!K.validId(room))return hold();
      const t=await find(room),s=await read(K.key(room));
      if(!t||(tab!==undefined&&t.id!==tab)||!s?.on||s.hold||s.room!==room)return hold();
      if(sending||s.claim||s.pending||s.job)return {code:'IN_PROGRESS'};
      if(op==='inspect60'){
        const r=await tabCall(t,op,s);
        return {code:r?.code||'WAIT'};
      }
        const [probe]=await chrome.scripting.executeScript({
          target:{tabId:t.id,frameIds:[0]},world:'ISOLATED',args:[t.url],
          func:expected=>{
            // A ProseMirror hint can have visible text while being excluded from editing.
// A single text node outside the marked, non-editable hint keeps the draft intact.
function ctbOnlyHints54(input) {
  if (!input?.matches?.('.ProseMirror[contenteditable="true"]') || input.value ||
      input.querySelector('img:not(.ProseMirror-separator),video,audio,iframe,canvas,[data-mention],[contenteditable="true"]')) return false;
  const walker = input.ownerDocument.createTreeWalker(input, 4);
  let found = false;
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.data) continue;
    const inside = selector => input.contains(text.parentElement.closest(selector));
    if (!inside('[contenteditable="false"]') || !inside('[aria-hidden="true"]') ||
        !inside('[data-placeholder],[data-lexical-placeholder],.placeholder,.ProseMirror-placeholder,[data-testid*="placeholder"]') ||
        !inside('.ProseMirror-widget,[data-slate-zero-width],[data-decoration],[data-suggestion],[data-autocomplete]')) return false;
    found = true;
  }
  return found;
}

function chatgpt_isVisible(el) {
 if (!el) return false;

 const style = window.getComputedStyle(el);

 if (
 style.display === 'none' ||
 style.visibility === 'hidden' ||
 Number(style.opacity) === 0
 ) {
 return false;
 }

 const rect = el.getBoundingClientRect();
 return rect.width > 0 && rect.height > 0;
}

// ChatGPT generation is signalled by its visible stop control. Reply text,
// search history, upload progress and the AI-TG panel are not generation state.
function chatgpt_isStreaming() {
  const buttons = document.querySelectorAll(
    'button[data-testid="stop-button"], button[data-testid="stop-generating-button"], ' +
    'button#composer-submit-button, button[aria-label*="stop" i], button[aria-label*="중지"]'
  );
  for (const button of buttons) {
    if (!chatgpt_isVisible(button) || button.closest(
      '[hidden],[aria-hidden="true"],[inert],nav,aside,[role="navigation"],' +
      'article,[data-testid^="conversation-turn-"],[data-message-author-role],[data-turn],pre,code'
    )) continue;
    if (button.matches('[data-testid="stop-button"],[data-testid="stop-generating-button"]')) return true;
    const label = (button.getAttribute('aria-label') || '').trim();
    if (!/^(?:stop(?: generating(?: response)?| response| responding| streaming)?|(?:(?:응답|답변)(?:\s*생성)?|생성|작성|출력)?\s*중지)(?:하기)?$/i.test(label)) continue;
    if (button.id === 'composer-submit-button') return true;
    const composer = chatgpt_getComposerForm(chatgpt_getInputEl());
    if (composer?.contains(button)) return true;
  }
  return false;
}

function chatgpt_getInputEl() {
  const selectors = [
    '#prompt-textarea',
    'div[contenteditable="true"][data-lexical-editor]',
    'form div[contenteditable="true"]'
  ];

  for (const selector of selectors) {
    const inputs = Array.from(
      document.querySelectorAll(selector)
    ).filter(input =>
      input.isConnected &&
      input.isContentEditable &&
      !input.closest(
        '[hidden],[aria-hidden="true"],[inert]'
      ) &&
      chatgpt_isVisible(input)
    );

    if (inputs.length === 1) return inputs[0];
    if (inputs.length > 1) return null;
  }

  return null;
}

function chatgpt_getComposerForm(input) {
  if (input && input.isConnected) {
    return (
      input.closest('form') ||
      input.closest(
        '[data-type="unified-composer"]'
      ) ||
      input.closest(
        '[data-testid*="composer"]'
      ) ||
      input.parentElement ||
      null
    );
  }

  return (
    document.querySelector(
      'form[data-type="unified-composer"]'
    ) ||
    null
  );
}

            if(location.href!==expected)return 'MOVED';
            if(chatgpt_isStreaming())return 'GENERATING';
            const input=chatgpt_getInputEl();
            if(!input)return 'NO_INPUT';
            if(input.value||input.textContent&&!ctbOnlyHints54(input))return 'DRAFT';
            const form=chatgpt_getComposerForm(input);
            if(input.querySelector('img:not(.ProseMirror-separator),[data-mention],video,audio')||
               form?.querySelector('input[type=file]:not(:disabled)[data-uploading],[data-testid*="attachment"]')||
               Array.from(document.querySelectorAll('input[type=file]')).some(f=>f.files?.length)||
               Array.from(form?.querySelectorAll('[role="progressbar"],progress,[aria-busy="true"]')||[]).some(chatgpt_isVisible))return 'ATTACHMENT';
            return 'CLEAR';

          }
        });
        return {code:['CLEAR','GENERATING','DRAFT','ATTACHMENT','NO_INPUT','MOVED'].includes(probe?.result)?probe.result:'UNKNOWN'};
    }
    // Per-tab events contain only time, numeric tab id and internal status codes.
    let logTail17=Promise.resolve();
    function event17(tab,kind,code){
      const at=Date.now();
      if(typeof code!=='string'||!/^[A-Z0-9_]{1,40}$/.test(code))code='UNKNOWN';
      logTail17=logTail17.then(async()=>{
        const key='ctb.events17',rows=(await read(key))||[];
        const prev=rows.findLast(r=>r.tab===tab&&r.kind===kind);
        if(prev?.code===code&&at-prev.at<300000)return;
        rows.push({at,tab,kind,code});
        await local.set({[key]:rows.slice(-500)});
      }).catch(()=>{});
    }
    // One independent clock per tab. A failed scan never postpones this clock.
    function schedule17(clock,code,now){
      if(clock.since==null||now<clock.since)clock.since=now;
      const missing=['NO_INPUT','NO_USER_TURN','NO_RESPONSE'].includes(code);
      if(!missing||now-clock.last>75000)delete clock.bad;
      clock.last=now;
      if(missing)clock.bad??=now;
      if(!missing&&code!=='CLEAR')return code;
      if(now-clock.attempt<60000)return 'COOLDOWN';
      if(missing)return now-clock.bad>=60000?'RECOVER':'WAIT_RECOVERY';
      return now-clock.since>=180000?'REFRESH':'WAIT_INTERVAL';
    }
    // Isolated fallback for a nonresponding listener. Never assume timeout means safe.
    function fallback17(expected){
      if(location.href!==expected||document.readyState!=='complete'||!navigator.onLine)return 'MOVED';
      if(document.querySelector('dialog[open],[role="dialog"],[role="menu"],[data-testid*="stop"],[aria-label*="Stop"],[aria-label*="중지"],[data-uploading],form [role="progressbar"],[data-testid*="attachment"],[class*="file-tile"]'))return 'BUSY';
      const inputs=document.querySelectorAll('input[type=file],textarea,#prompt-textarea,[contenteditable=true],[role=textbox],input[type=text],input[type=search]');
      if(Array.from(inputs).some(n=>n===document.activeElement||n.files?.length||n.value||n.textContent?.trim()||n.querySelector('img:not(.ProseMirror-separator),video,audio,[data-mention]')))return 'DRAFT';
      return 'SAFE';
    }
    async function monitor17(t){
      const id=t.id,room=chat(t),key='ctb.clock17.'+id;
      const note=code=>event17(id,'PAGE',code);
      const st=await read(K.key(room));
      const blocked=s=>!healthy||reloading||sending||!s?.on||s.hold||s.pending||s.job||s.claim;
      if(blocked(st)||await busy(room))return note(!st?.on?'OFF':'BUSY');
      if(!t.discarded&&(t.pendingUrl||t.status!=='complete'))return note('LOADING');
      const probe=async()=>{const r=await tabCall(t,'refresh17',st);return r?.code==='HOLD'?'NO_RESPONSE':r?.code||'NO_RESPONSE'};
      const code=t.discarded?'NO_RESPONSE':await probe();
      note(code);
      const saved=(await session.get(key))[key];
      const clock=saved?.epoch===st.epoch?saved:{epoch:st.epoch};
      if(clock.awaiting&&['CLEAR','NO_INPUT','NO_USER_TURN','NO_RESPONSE'].includes(code)){
        event17(id,'RESULT',code==='CLEAR'?'RESTORED':code);
        if(code==='CLEAR')delete clock.awaiting;
      }
      const decision=schedule17(clock,code,Date.now());
      await session.set({[key]:clock});
      const log=result=>event17(id,'REFRESH',result);
      if(!['REFRESH','RECOVER'].includes(decision))return log(decision);
      const same=tab=>tab&&!tab.incognito&&!tab.pendingUrl&&tab.url===t.url&&tab.discarded===t.discarded&&
        (tab.discarded||tab.status==='complete');
      if(!same(await chrome.tabs.get(id)))return log('MOVED');
      if(!t.discarded){
        const final=await probe();
        if(final!==code)return log('STATE_CHANGED');
        if(final==='NO_RESPONSE'){
          const [check]=await chrome.scripting.executeScript({target:{tabId:id,frameIds:[0]},world:'ISOLATED',func:fallback17,args:[t.url]});
          if(check?.result!=='SAFE')return log(check?.result||'UNVERIFIED');
        }
      }
      const verifiedAt=Date.now();
      await serial(async()=>{
        const s=await read(K.key(room));
        if(blocked(s)||s.epoch!==st.epoch||await busy(room)||!same(await chrome.tabs.get(id)))return log('STATE_CHANGED');
        if(Date.now()-verifiedAt>750)return log('CHECK_EXPIRED');
        clock.attempt=clock.since=Date.now();clock.awaiting=true;delete clock.bad;
        await session.set({[key]:clock});
        log(decision);
        await chrome.tabs.reload(id);
      });
    }
    const alarm17='ctb.refresh17';
    const watching17=new Set();
    async function sweep17(){
      if(!healthy||reloading)return;
      const tabs=await chrome.tabs.query({url:['https://chatgpt.com/*','https://chat.openai.com/*']});
      await Promise.all(tabs.filter(t=>!t.incognito&&chat(t)).map(async t=>{
        if(watching17.has(t.id))return;
        watching17.add(t.id);
        try{await monitor17(t)}catch{event17(t.id,'REFRESH','ERROR')}
        finally{watching17.delete(t.id)}
      }));
    }
    chrome.tabs.onUpdated.addListener((id,change,t)=>{
      if(t.incognito||!chat(t))return;
      if(change.status==='loading'||change.status==='complete')
        event17(id,'NAV',change.status.toUpperCase());
      if(change.discarded===true)event17(id,'NAV','DISCARDED');
    });
    chrome.tabs.onRemoved.addListener(id=>session.remove('ctb.clock17.'+id).catch(()=>{}));
    chrome.alarms.onAlarm.addListener(a=>{
      if(a.name===alarm17)sweep17().catch(()=>event17(0,'REFRESH','SWEEP_ERROR'));
    });
    chrome.alarms.get(alarm17).then(a=>{
      if(!a)return chrome.alarms.create(alarm17,{periodInMinutes:0.5});
    }).catch(()=>event17(0,'REFRESH','ALARM_ERROR'));
    const rooms=makeRooms50({chrome,K,record:event17,locked:async()=>!healthy||reloading||sending||await busy()});
    async function run(m){
      if(!healthy||reloading||!m||typeof m.op!=='string')return hold();
      if(['disable64','restore64','prefs64'].includes(m.op))return preferences64(m.op);
      if(m.op==='events17'){
        const rows=(await read('ctb.events17'))||[];
        return {code:'EVENTS',rows:rows.filter(r=>(!m.tab||m.tab===r.tab)&&(!m.before||r.at<m.before)).slice(-60)};
      }
      if(['input60','inspect60'].includes(m.op))return check60(m);
      if(m.op==='rooms50')return rooms(m);
      if(m.op==='ping')return {code:'READY44',release,sending};
      if(m.op==='part'){
        if(!K.job(m.job)||!K.hex(m.digest)||!Number.isInteger(m.i)||m.i<0||m.i>=90||
           typeof m.data!=='string'||!/^[A-Za-z0-9+/=]{1,2048}$/.test(m.data))return hold();
        const k='d44parts.'+m.job;
        const obj=m.i===0?{digest:m.digest,parts:[],t:Date.now()}:(await session.get(k))[k];
        if(!obj||obj.digest!==m.digest||obj.parts.length!==m.i||Date.now()-obj.t>90000)return hold();
        obj.parts.push(m.data);await session.set({[k]:obj});
        return {code:'PART'};
      }
      if(m.op==='trace75'&&K.job(m.job)){
        const rec=await read('ctb.once44.'+m.job),data=await read('ctb.trace75.'+m.job);
        const tag=v=>typeof v==='string'&&/^[A-Z_]{1,36}$/.test(v)?v:'NONE';
        const trace={};
        if(data)for(const k of 'at stage last result waitReason ms bytes length lines hidden focus modal streaming dispatched prevented inputs immediate peak chars firstTextMs files uploading filesSeen button readySeen turns newTurn streamSeen pageError offline clicks verify checks verifyReason sameRoom sameEditor jobMatch fallback inputMs buttonMs sampleError'.split(' ')){
          const v=data[k];
          if(Number.isSafeInteger(v)||['stage','last','result','waitReason','verifyReason','button'].includes(k)&&tag(v)!=='NONE')trace[k]=v;
        }
        if(K.binding(rec?.b)&&K.hex(rec.digest)){
          const t=await find(rec.b.room);
          if(t){
            const result=await tabCall(t,'checkPosted90',rec.b,{digest:rec.digest});
            trace.posted=tag(result?.code);
            if(Array.isArray(result?.shape)&&result.shape.every(Number.isSafeInteger))trace.shape=result.shape.slice(0,8);
            trace.active=+t.active;
          }
        }
        return {code:'TRACE75',receipt:tag(rec?.code),reason:tag(rec?.reason),trace};
      }
      if(m.op==='receipt'){
        if(!K.job(m.job))return hold();
        const rec=await read('ctb.once44.'+m.job);
        if(!rec||rec.digest!==m.digest||!K.equal(rec.b,m.b))return {code:'UNKNOWN'};
        return {code:rec.code};
      }
      if(sending)return {code:'WAIT'};
      if(m.op==='next'){
        const tabs=await all();
        if(!tabs.length)return {code:'EMPTY'};
        const states=await local.get(tabs.map(t=>K.key(chat(t))));
        for(let i=0;i<tabs.length;i++){
          const t=tabs[cursor++%tabs.length],s=states[K.key(chat(t))];
          if(!s?.on||s.hold||s.claim||s.job||await busy(s.room)){
            event17(t.id,'SCAN',!s?.on?'OFF':s.hold?'HOLD':'JOB_BUSY');continue;
          }
          const a=await tabCall(t,'scan',s);
          event17(t.id,'SCAN',unavailable82.has(t.id)?'NO_RESPONSE':a?.reason||a?.code||'EMPTY');
          if(unavailable82.has(t.id))continue;
          if(a?.code!=='FOUND')continue;
          if(!K.eligible(s,a.b)||typeof a.raw!=='string'){event17(t.id,'SCAN','INELIGIBLE');continue}
          if((await find(s.room))?.id!==t.id)return hold();
          return {code:'FOUND',b:K.route(a.b),data:encode(a.raw)};
        }
        return {code:'EMPTY'};
      }
      const b=m.b;
      if(!K.binding(b))return hold();
      const s=await read(K.key(b.room));
      if(!s?.on||s.epoch!==b.epoch)return {code:'OFF'};
      // VM52 notifies us again after an unconfirmed receipt. A late notification
      // must not replace the state of a newer job. Keep execution failures separate.
      if(m.op==='stop'&&K.job(m.job)&&K.hex(m.digest)){
        const rec=await read('ctb.once44.'+m.job);
        if(rec?.digest===m.digest&&K.equal(rec.b,b)){
          if(rec.code==='IN_FLIGHT'&&!sending)await complete(m,{code:'INTERRUPTED'});
          if(!sending||rec.code!=='IN_FLIGHT')return {code:'LINKED'};
          return {code:'WAIT'};
        }
        if(!rec&&s.job===m.job&&K.equal(s.pending,b)&&!s.hold&&!s.claim){
          // The VM reserved its one attempt, but the post RPC never arrived.
          await local.set({['ctb.once44.'+m.job]:{b:K.route(b),digest:m.digest,code:'HOLD',reason:'NO_RECEIPT'},
            [K.key(b.room)]:waiting57(b,m.job+' 회신 미확인')});
          return {code:'LINKED'};
        }
      }

      if(m.op==='stop'&&s.job===m.job&&K.job(m.job)&&K.equal(s.pending,b)){
        await write(b.room,waiting57(b,m.job+' 중단'));
        return {code:'LINKED'};
      }
      // Explicit operator recovery only. Never retry a click on a timer.
      const missing=m.op==='resumeMissing';
      const recover=(missing||m.op==='resumeUnclicked')&&K.job(m.job)&&K.hex(m.digest);
      let afterFailure=0;
      if(recover){
        const rec=await read('ctb.once44.'+m.job),d=await read('ctb.trace75.'+m.job);
        if(rec?.code!=='HOLD'||rec.recovered||rec.digest!==m.digest||!K.equal(rec.b,b)||
           d?.stage!=='END'||d.result!==rec.reason||d.chars!==0||
           s.job||s.hold||s.pending||s.base!==b.aid||s.seen!==b.uid)return hold();
        if(missing){
          afterFailure=d.at+d.ms;
          if(rec.reason!=='NO_NEW_TURN'||d.last!=='CLICKED'||d.clicks!==1||d.verify!==1||
             d.streamSeen||d.newTurn||!Number.isSafeInteger(afterFailure)||
             Date.now()-afterFailure<120000)return hold();
        }else if(rec.reason!=='TAB_CHANGED'||d.last!=='VERIFY'||d.clicks!==0||d.verify!==0)return hold();
      }else if(!K.eligible(s,b))return hold();
      if(s.claim)return hold();
      if(m.op==='link'){
        if(!K.equal(s.pending,b)||!K.job(m.job)||s.job&&s.job!==m.job)return hold();
        await write(b.room,{...s,job:m.job,status:m.job+' 진행 중'});
        return {code:'LINKED'};
      }
      const t=await find(b.room);if(!t)return {code:'WAIT'};
      if(await busy(b.room))return {code:'WAIT'};
      const checked=await tabCall(t,recover?'recoverCheck':'check',s,{b,recover,afterFailure,digest:m.digest});
      if(checked?.code!=='READY'||(!recover&&!K.equal(checked.b,b))||(await find(b.room))?.id!==t.id)return {code:'WAIT'};
      if(m.op==='bind'){
        if(s.job)return hold();
        await write(b.room,{...s,pending:K.route(b),project:b.project,status:'등록 확인 중'});
        return {code:'BOUND'};
      }
      if(!K.job(m.job)||(!recover&&(s.job!==m.job||!K.equal(b,s.pending)))||!K.hex(m.digest))return hold();
      const k='ctb.once44.'+m.job;
      if(!recover&&await read(k))return {code:'CLAIMED'};
      if(m.op==='ready')return {code:'READY'};
      if(!recover&&m.op!=='post')return hold();
      const temp='d44parts.'+m.job;
      const item=(await session.get(temp))[temp];await session.remove(temp);
      if(!item||item.parts.length!==m.count||item.digest!==m.digest||Date.now()-item.t>90000)return hold();
      const text=decode(item.parts.join(''));
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
      if(!K.report(text)||hash!==m.digest||(await find(b.room))?.id!==t.id)return hold();
      const rec={b:K.route(b),digest:m.digest,code:'IN_FLIGHT',recovered:recover};
      await local.set({[k]:rec,[K.key(b.room)]:{...s,pending:rec.b,job:m.job,claim:m.digest,status:m.job+' 회신 확인 중'}});
      sending=true;
      tabCall(t,'post',s,{b,job:m.job,digest:m.digest,text,recover,afterFailure})
        .then(r=>serial(()=>complete(m,r)),()=>serial(()=>complete(m,null)))
        .catch(()=>{}).finally(()=>{sending=false});
      return {code:'IN_FLIGHT'};
    }
    return {busy:()=>sending,handle:data=>serial(()=>run(JSON.parse(decode(data))))};
  })();

  chrome.runtime.onMessageExternal.addListener((m,s,reply)=>{
    if (!trusted(s) || m?.action!=='aiTgAdmin011') return;
    if(m.op==='direct44'){
      routes44.handle(m.data).then(reply,()=>reply({code:'HOLD'}));return true;
    }
    if(m.op==='status'){
      snapshot().then(reply,()=>reply({error:'STATUS_FAILED'}));
      return true;
    }
    if(m.op!=='reload' || m.boot!==boot || m.release!==release) return;
    snapshot().then(status=>{
      if(status.busy || reloading){reply({error:'BUSY'});return;}
      reloading=true;
      reply({accepted:boot});
      setTimeout(()=>{try {chrome.runtime.reload();} finally {reloading=false;}},350);
    },()=>reply({error:'STATUS_FAILED'}));
    return true;
  });
  try {importScripts('background.js');healthy=true;} catch (_) {console.error('AI_TG_BACKGROUND_IMPORT_FAILED');}
})();


// AI-TG laptop diagnostics 011-2. Only a single numeric job may be queried.
;(() => {
  const ids = chrome.runtime.getManifest().externally_connectable?.ids;
  const controller = Array.isArray(ids) && ids.length === 1 && /^[a-p]{32}$/.test(ids[0]) ? ids[0] : null;
  const known = new Set((
    'idle sending awaiting_job awaiting_result delivering awaiting_gpt ambiguous delivery_failed ' +
    'waiting_job waiting_report ready_detected recovery_waiting cancelled timeout completed ' +
    'chain_dispatching chain_dispatch_failed chain_stopped waiting_begin_or_ready ' +
    'latest_run_replaced telegram_send_unconfirmed telegram_send_waiting_job telegram_watch_failed ' +
    'telegram_watch_ok telegram_watch_unconfirmed telegram_tab_unavailable telegram_probe_not_armed ' +
    'telegram_dom_unavailable telegram_chat_mismatch telegram_recovery_incomplete ' +
    'telegram_recovery_route_invalid telegram_recovery_probe_conflict report_merge_failed ' +
    'gpt_input_failed gpt_target_connecting gpt_target_failed gpt_send_failed gpt_send_success ' +
    'gpt_send_unconfirmed waiting_gpt_response cancelled_by_telegram cancelled_by_user ' +
    'panel_error_acknowledged gpt_response_not_instruction gpt_response_timeout ' +
    'gpt_conversation_changed gpt_user_message_intervened different_job_overlap multiple_report_owners ' +
    'ready_owner_mismatch begin_ready_job_mismatch duplicate_control_signal foreign_report_overlap ' +
    'foreign_during_report begin_job_mismatch begin_sequence_mismatch ready_job_mismatch sequence_mismatch ' +
    'job_registration_failed send_proof_missing telegram_chat_changed report_recovery_failed report_limit ' +
    'job_seen job_match job_registration_result probe_stop report_signal probe_signal telegram_watch_restored ' +
    'job_link_request job_link_decision route_transition telegram_watch_health watch_error ' +
    'confirmed failed unmatched multiple ignored duplicate_job stage_mismatch missing_stage other'
  ).split(' '));
  const tag = v => known.has(v) ? v : v ? 'other' : undefined;
  const arr = v => Array.isArray(v) ? v : [];
  const flag = v => typeof v === 'boolean' ? v : undefined;
  const time = t => Number.isSafeInteger(t) && t > 1e12 && t < 5e12
    ? new Date(t+32400000).toISOString().slice(0,19).replace('T',' ') : undefined;
  const build = s => typeof s === 'string' && /^(?:[0-9]{1,3}(?:\.[0-9]{1,3}){1,3} \()?[0-9]{2,5}-[0-9]{1,4}(?:-[0-9]{1,4})?(?:-test)?\)?$/.test(s) ? s : 'unknown';
  function ctbReportErrorCategory(error) {
  const text = String(error || '');

  if (!text) return '';

  const rules = [
    [/\uc785\ub825\ucc3d \uc5c6\uc74c/,'composer_missing'],
    [/\uc791\uc131 \uc911\uc778 ChatGPT \uc785\ub825 \ub0b4\uc6a9/,'composer_draft'],
    [/\ud604\uc7ac \ub2f5\ubcc0 \uc911/,'composer_streaming'],
    [/\ucca8\ubd80\ud30c\uc77c \ub610\ub294 \uc5c5\ub85c\ub4dc/,'composer_attachment'],
    [/\uae30\uc874 \uc804\uc1a1 \uc9c4\ud589 \uc911/,'composer_busy'],
    [/\uc911\ubcf5|\uc774\ubbf8 \uc804\uc1a1/,'duplicate'],
    [/\ucf54\ub4dc\ubc15\uc2a4|\ubcf5\uc0ac|clipboard/i,'copy'],
    [/\uc6d0\ubb38|\uc2e4\ud589 \uc9c0\uce68 \ud615\uc2dd/,'instruction'],
    [/Job|\ubcf4\uace0\uc11c|\uc644\ub8cc\ubcf4\uace0/,'job_report'],
    [/\uc785\ub825\ucc3d|\ucca8\ubd80|\ub2f5\ubcc0 \uc911/,'composer'],
    [/\ub300\ud654|\uc6d0\ubcf8|\ud0ed/,'target'],
    [/\ubd88\uba85\ud655|\ubbf8\ud655\uc778|\ud655\uc778 \uc2e4\ud328/,'unconfirmed'],
    [/Telegram/,'telegram']
  ];

  return rules.find(rule =>
    rule[0].test(text)
  )?.[1] || 'other';
}
  async function collect(job) {
    const match = id => typeof id === 'string' && (id === job ||
      (/^J[0-9]{4,12}-[0-9]{6}-[0-9]{2,8}$/.test(id) && id.split('-')[0] === 'J'+job.slice(2)));
    const route = r => ({
      job:r.jobId, status:tag(r.status), phase:tag(r.phase),
      stage:typeof r.runStage==='string' && /^[0-9]{1,6}(-[0-9]{1,6}){1,2}$/.test(r.runStage) ? r.runStage : undefined,
      diagnostic:tag(r.diagnostic), errorCategory:ctbReportErrorCategory(r.error)||undefined,
      uncertain:!!r.uncertainSendAt, updated:time(r.updatedAt), lastHealthy:time(r.lastHealthyAt),
      completed:time(r.completedAt)
    });
    const probe = p => ({status:tag(p.status),active:flag(p.active),
      confirmed:flag(p.confirmed),begin:flag(p.begin),ready:flag(p.ready)});
    function trace(e) {
      if (!e || !known.has(e.event)) return null;
      const m = x => match(x?.jobId);
      const p = m(e.probe) ? e.probe : arr(e.probes).find(m);
      const r = m(e.current) ? e.current : m(e.previous) ? e.previous : null;
      if (!(p || r || m(e) || m(e.begin) || m(e.ready))) return null;
      if (!m(e) && !m(e.probe) && !m(e.begin) && !m(e.ready) && !r && p)
        return {at:time(e.at),event:'probe_snapshot',probe:probe(p)};
      return {at:time(e.at), event:tag(e.event), reason:tag(e.reason), status:tag(r?.status || e.status),
        phase:tag(r?.phase || e.phase), probe:p?probe(p):undefined,
        beginSignal:m(e.begin)||undefined, readySignal:m(e.ready)||undefined,
        ok:flag(e.ok), root:flag(e.rootConnected), observer:flag(e.observerConnected),
        discarded:flag(e.tabDiscarded),hidden:flag(e.hidden)};
    }
    function history(list) {
      const a=arr(list).slice(-120);
      const matches=a.map(trace).filter(Boolean);
      return {firstKST:time(a[0]?.at),lastKST:time(a.at(-1)?.at),matchCount:matches.length,
        matches:matches.slice(-24)};
    }
    const data = await chrome.storage.local.get(['bridge_auto_return_routes','ctb_background_trace_v2']);
    const tabs = (await chrome.tabs.query({url:['https://chatgpt.com/*','https://chat.openai.com/*','https://web.telegram.org/*']}))
      .filter(t => !t.incognito && Number.isInteger(t.id));
    const snapshots = await Promise.all(tabs.slice(0,12).map(async t => {
      const base={site:t.url?.startsWith('https://web.telegram.org/')?'telegram':'chatgpt',
        discarded:!!t.discarded,active:!!t.active};
      if (base.discarded) return base;
      try {
        const q=await Promise.race([chrome.tabs.sendMessage(t.id,{action:'ctbGetErrorReport'},{frameId:0}),
          new Promise(resolve=>setTimeout(()=>resolve(null),1800))]);
        if (!q || q.site!==base.site) return {...base, response:false};
        return {...base, response:true,build:build(q.build),hidden:flag(q.hidden),
          autoReturn:flag(q.autoReturn),autoSend:flag(q.autoSend),streaming:flag(q.streaming),
          probes:arr(q.probes).filter(p=>match(p?.jobId)).slice(-6).map(probe),
          trace:history(q.trace?.events),lastFailure:trace(q.trace?.lastFailure)};
      } catch { return {...base,response:false}; }
    }));
    const mf=chrome.runtime.getManifest();
    return {diagVersion:1,job,kst:time(Date.now()),version:build(mf.version_name || mf.version),
      routes:arr(data.bridge_auto_return_routes).filter(r=>match(r?.jobId)).slice(-10).map(route),
      background:history(data.ctb_background_trace_v2), tabCount:tabs.length,tabs:snapshots};
  }
  chrome.runtime.onMessageExternal.addListener((request,sender,reply)=>{
    if (!controller || sender.id !== controller || sender.tab || (sender.url && sender.url !== 'chrome-extension://'+controller+'/background.js')
        || request?.action !== 'ctbDiag011' || typeof request.job !== 'string'
        || !/^J-[0-9]{4,12}$/.test(request.job)) return;
    collect(request.job).then(reply,()=>reply({diagVersion:0}));
    return true;
  });
})();
