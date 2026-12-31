'use strict';
{
const $=i=>document.getElementById(i);
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
const pref={get(k,d){try{return localStorage.getItem('score-'+k)??d}catch{return d}},set(k,v){try{localStorage.setItem('score-'+k,v)}catch{}}};
/* 图标都放在 index.html 开头；按钮里有图标时，文字放在 .lb 里，改文字不会把图标冲掉 */
const ic=n=>{const N='http://www.w3.org/2000/svg',s=document.createElementNS(N,'svg'),u=document.createElementNS(N,'use');s.setAttribute('class','ic');s.setAttribute('aria-hidden','true');u.setAttribute('href','#i-'+n);s.append(u);return s};
const lab=(b,t)=>{(b.querySelector('.lb')||b).textContent=t};
const lb=t=>el('span',{className:'lb',textContent:t});
let toastT;
/* 录音时下面不跳小字，免得挡住谱子；must 是一定要让人知道的 */
const toast=(m,must)=>{if(R&&!must)return;$('toast').textContent=m;$('toast').hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$('toast').hidden=true,3200)};
const ask=(text,yes,no='取消')=>new Promise(r=>{$('askText').textContent=text;$('askYes').textContent=yes;$('askNo').textContent=no;const d=$('ask');
  $('askYes').onclick=()=>{d.close();r(true)};$('askNo').onclick=()=>{r(0);d.close()};d.onclose=()=>r(false);d.showModal()});
const isFull=e=>/quota/i.test(e?.name||'');
const why=e=>isFull(e)?'存储空间满了，请先清理 iPad 空间或删掉一些旧谱':e?.code==='missing'?'找不到这页图片，请从备份恢复':'没有成功，请再试一次';
const standalone=matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true;
const touch=navigator.maxTouchPoints>1;

/* ---------- 储存：全部放在这台设备的 IndexedDB ---------- */
const APP='1.25';
/* 这一版更新了什么：更新后会弹出来给用户看。只写这一版，不留以前的 */
const NEWS=['换了一个办法去掉最上面的模糊：最上面留一条干净的纯色，谱子和按钮都放在它下面','录音的时候，下面不再跳出小字，右下角的页数也藏起来，不会挡住谱子'];
let scores=[],groups=[],store=null;
const reqP=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
let dbP=null;
const openDb=()=>dbP||=(async()=>{const r=indexedDB.open('my-scores',3);
  r.onupgradeneeded=e=>{const d=r.result;if(e.oldVersion<1){d.createObjectStore('scores',{keyPath:'id'});d.createObjectStore('blobs')}if(e.oldVersion<2)d.createObjectStore('groups',{keyPath:'id'});if(e.oldVersion<3)d.createObjectStore('notes',{keyPath:'id'})};
  const d=await reqP(r);d.onclose=()=>dbP=null;d.onversionchange=()=>{d.close();dbP=null};return d})().catch(e=>{dbP=null;throw e});
/* iPad 从后台回来时连接可能已断，断了就重开再试一次 */
async function tx(names,mode,fn,again=true){
  try{const t=(await openDb()).transaction(names,mode),done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||new DOMException('aborted','AbortError'));t.onerror=()=>{}});
    done.catch(()=>{});const v=await fn(t);await done;return v}
  catch(e){if(again&&/InvalidState|Unknown|Abort/.test(e?.name||'')){dbP=null;return tx(names,mode,fn,false)}throw e}}
const urls=new Map();
const makeStore=()=>({
  newId:()=>crypto.randomUUID(),
  bytes:async i=>{const r=await tx('blobs','readonly',t=>reqP(t.objectStore('blobs').get(i)));if(!r)throw{code:'missing'};return new Blob([r.b],{type:r.t})},
  put:async(b,id=crypto.randomUUID())=>{const r={t:b.type||'image/jpeg',b:await b.arrayBuffer()};await tx('blobs','readwrite',t=>reqP(t.objectStore('blobs').put(r,id)));return id},
  drop:async i=>{await tx(['blobs','notes'],'readwrite',t=>{t.objectStore('notes').delete(i);return reqP(t.objectStore('blobs').delete(i))});if(urls.has(i)){URL.revokeObjectURL(await urls.get(i).catch(()=>''));urls.delete(i)}},
  save:async(id,d,saved=Date.now())=>{const r={...d,id,saved};await tx('scores','readwrite',t=>reqP(t.objectStore('scores').put(r)));scores=[...scores.filter(s=>s.id!==id),r];draw()},
  /* 点音符：页面图片、封面和音符一起存，要么全成功，要么全不变。页面编号不变，所以手写笔记还在 */
  saveMusic:async(s,page,cover)=>{const r={...s,saved:Date.now()},[a,b]=await Promise.all([page.arrayBuffer(),cover?.arrayBuffer()]);
    await tx(['blobs','scores'],'readwrite',t=>{const B=t.objectStore('blobs');B.put({t:'image/jpeg',b:a},s.music.page);if(b)B.put({t:'image/jpeg',b},s.cover);return reqP(t.objectStore('scores').put(r))});scores=[...scores.filter(x=>x.id!==s.id),r];draw()},
  /* 恢复时换成备份里较新的版本：图片、资料、笔记一起存，要么全成功，要么全不变 */
  replace:async(r,blobs,ink)=>{await tx(['blobs','scores','notes'],'readwrite',t=>{for(const[i,b]of blobs)t.objectStore('blobs').put({t:'image/jpeg',b},i);for(const[id,strokes]of ink)t.objectStore('notes').put({id,strokes});return reqP(t.objectStore('scores').put(r))});
    for(const[i]of blobs)if(urls.has(i)){URL.revokeObjectURL(await urls.get(i).catch(()=>''));urls.delete(i)}scores=[...scores.filter(s=>s.id!==r.id),r];draw()},
  del:async id=>{await tx('scores','readwrite',t=>reqP(t.objectStore('scores').delete(id)));scores=scores.filter(s=>s.id!==id);draw()},
  /* 笔记按页存，和原图分开；写了笔记的曲目要重新备份，所以更新它的时间 */
  note:async i=>(await tx('notes','readonly',t=>reqP(t.objectStore('notes').get(i))))?.strokes||null,
  notes:()=>tx('notes','readonly',t=>reqP(t.objectStore('notes').getAll())),
  saveNote:async(i,strokes,sid,saved=Date.now())=>{const s=saved&&scores.find(x=>x.id===sid);if(s)s.saved=saved;
    await tx(['notes','scores'],'readwrite',t=>{if(s)t.objectStore('scores').put(s);return reqP(t.objectStore('notes').put({id:i,strokes}))})},
  saveGroup:async(g,saved=Date.now())=>{const r={...g,saved};await tx('groups','readwrite',t=>reqP(t.objectStore('groups').put(r)));groups=[...groups.filter(x=>x.id!==r.id),r];draw()},
  delGroup:async id=>{await tx('groups','readwrite',t=>reqP(t.objectStore('groups').delete(id)));groups=groups.filter(x=>x.id!==id);draw()},
  /* 封面网址留着重复用；内页用完由调用者释放 */
  cover:i=>{if(!urls.has(i))urls.set(i,store.bytes(i).then(b=>URL.createObjectURL(b)));return urls.get(i)}});
const tell=m=>{$('note').textContent=m;$('note').hidden=!m};
async function boot(){
  if(!standalone){$('install').hidden=false;$('install').textContent=touch?'请先加到主屏幕，再放谱子：点 Safari 的分享按钮 → View More → Add to Home Screen，打开 Open as Web App，然后从桌面图标进来。Safari 里和桌面图标里的谱子是分开存的，不会互通。':'在这里加的谱子只存在这个浏览器里，不会出现在 iPad 上。要搬过去，请用“备份”。'}
  try{const all=await tx('scores','readonly',t=>reqP(t.objectStore('scores').getAll()));const gs=await tx('groups','readonly',t=>reqP(t.objectStore('groups').getAll()));store=makeStore();scores=all;groups=gs;draw()}
  catch(e){$('count').textContent='';tell('打不开谱库。请关掉重新打开；如果是无痕浏览，请换成普通窗口。');return}
  navigator.storage?.persist?.().catch(()=>{});
  news();loadScript('vendor/pinyin-pro/pinyin-pro.js').then(()=>$('q').value&&draw(),()=>{});
  autoUpdate()}
/* ---------- 版本号与更新 ---------- */
$('ver').textContent='版本 v'+APP;lab($('verText'),'版本 v'+APP);
/* 小绿点：刚检查过，没有发现新版本 */
const dot=on=>$('verDot').hidden=!on;
/* 更新后第一次打开，弹出版本号和这一版的内容；新装的不弹 */
function news(){if(pref.get('seen','')===APP)return;pref.set('seen',APP);if(!scores.length)return;
  $('newsVer').textContent='现在是 v'+APP;$('newsList').replaceChildren(...NEWS.map(textContent=>el('li',{textContent})));$('news').showModal()}
$('newsOk').onclick=()=>$('news').close();
/* 网页 App 不能真的关掉自己，重新载入的效果一样 */
function update(){if(bulking||packing||reading)return toast('正在处理谱子，请等做完再更新');if(R||count)return toast('正在录音，请先停下来',true);$('updating').hidden=false;setTimeout(()=>location.reload(),900)}
/* 自动检查：打开时、回到 App 时、连上网络时、开着时每 30 分钟。had：这个画面是不是由已存好的 App 打开的（第一次安装不算更新） */
let had=false,fresh=false,asked=false,checking=null,lastCheck=0;
const within=(p,ms)=>Promise.race([p,new Promise((_,j)=>setTimeout(j,ms))]);
const found=()=>{fresh=true;$('fresh').hidden=false;dot(false)};
const activated=w=>new Promise((r,j)=>{const f=()=>{if(w.state==='activated')r();if(w.state==='redundant')j()};w.addEventListener('statechange',f);f()});
const check=()=>checking||=(async()=>{lastCheck=Date.now();
  try{const reg=await navigator.serviceWorker.getRegistration();if(!reg)throw 0;await within(reg.update(),2e4);const w=reg.installing||reg.waiting;
    if(w&&had){$('pullMsg').textContent='正在下载新版本…';await within(activated(w),18e4);found()}
    dot(!fresh);return true}
  catch{dot(false);return false}
  finally{checking=null}})();
/* 只在首页、没有在忙的时候问；点了“以后再说”，这次打开就不再问，首页仍留着更新按钮 */
const idle=()=>!document.hidden&&!$('lib').inert&&!bulking&&!packing&&!reading&&!document.querySelector('dialog[open]')&&!/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
async function offer(){asked=true;if(await ask('有新版本，已经下载好了。谱子、歌单和笔记都不会变。','现在更新','以后再说'))update()}
async function autoUpdate(){
  if(!('serviceWorker'in navigator))return;had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had)found();had=true});
  if(!await navigator.serviceWorker.register('sw.js').catch(()=>null))return;$('verCheck').hidden=false;check();
  const again=ms=>{if(!document.hidden&&Date.now()-lastCheck>ms)check()};
  document.addEventListener('visibilitychange',()=>again(6e4));addEventListener('online',()=>again(0));
  setInterval(()=>{again(18e5);if(fresh&&!asked&&idle())offer()},1500)}
$('verCheck').onclick=async()=>{
  const say=t=>$('verMsg').textContent=t;$('verCheck').disabled=true;say('正在检查，请不要关掉…');const ok=await check();$('verCheck').disabled=false;
  if(fresh){say('');if($('more').open){$('more').close();offer()}}else say(ok?'刚刚检查过，没有发现新版本。':'没有检查成功，请连上网络再试一次。')};
$('freshGo').onclick=update;

/* ---------- 首页往下拉：刷新内容，并检查更新 ---------- */
const FAR=80;let pull=null,turning=false;
const gear=(d,free)=>{const p=$('pull');p.classList.toggle('free',!!free);p.style.transform=`translate(-50%,${d}px)`;p.style.visibility=d>0?'visible':'hidden';$('gear').style.transform=`rotate(${d*3}deg)`};
async function refresh(){
  turning=true;$('pull').classList.add('spin');$('pullMsg').textContent='正在刷新…';gear(FAR,true);
  let ok=false,read=true;
  try{const all=t=>tx(t,'readonly',x=>reqP(x.objectStore(t).getAll())),[s,g]=await Promise.all([all('scores'),all('groups')]);if(idle()){scores=s;groups=g;draw()}}catch{read=false}
  [ok]=await Promise.all([check(),new Promise(r=>setTimeout(r,700))]);
  turning=false;$('pull').classList.remove('spin');gear(0,true);
  if(!read)return toast('没有刷新成功，请关掉 App 重新打开');
  if(fresh){if(idle())offer();return}
  toast(ok?'已刷新，没有发现新版本':'内容已刷新。没有检查到更新，请连上网络再试')}
$('lib').addEventListener('touchstart',e=>{pull=e.touches.length===1&&!turning&&scrollY<=0&&store&&idle()?{x:e.touches[0].clientX,y:e.touches[0].clientY,d:0,on:false}:null},{passive:true});
$('lib').addEventListener('touchmove',e=>{
  if(!pull)return;const t=e.touches[0],x=t.clientX-pull.x,y=t.clientY-pull.y;
  if(e.touches.length>1||!pull.on&&(y<-4||Math.abs(x)>Math.max(10,y)||scrollY>0)){pull=null;return gear(0,true)}
  if(!pull.on&&y<10)return;pull.on=true;if(e.cancelable)e.preventDefault();
  pull.d=Math.max(0,Math.min(FAR+30,(y-10)*.55));gear(pull.d);$('pullMsg').textContent=pull.d>=FAR?'松手就刷新':'往下拉刷新'},{passive:false});
for(const n of['touchend','touchcancel'])$('lib').addEventListener(n,()=>{const p=pull;pull=null;if(!p?.on)return;if(n==='touchend'&&p.d>=FAR)refresh();else gear(0,true)});

/* ---------- 谱库 ---------- */
const TON=['C','Db','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const SHOW=['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const pc=k=>{const m=/^\s*([A-Ga-g])\s*([#♯b♭]?)/.exec(k||'');if(!m)return -1;
  return({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()]+(/[#♯]/.test(m[2])?1:m[2]?-1:0)+12)%12};
const normKey=k=>{const p=pc(k);return p<0?'':TON[p]+(/^\s*[A-Ga-g]\s*[#♯b♭]?\s*(m(?!aj)|小)/.test(k)?'m':'')};
const nice=k=>{const p=pc(k);return p<0?'':SHOW[p]+(/m$/.test(k)?' 小调':' 大调')};
$('fKey').append(el('option',{value:'',textContent:'未填'}),...TON.map((k,i)=>el('option',{value:k,textContent:SHOW[i]+' 大调'})),...TON.map((k,i)=>el('option',{value:k+'m',textContent:SHOW[i]+' 小调'})));
let keyOn=-1;
const whites=[0,2,4,5,7,9,11],blacks=[[1,1],[3,2],[6,4],[8,5],[10,6]];
const keyBtns=[];
const mk=(p,c)=>{const b=el('button',{className:c},SHOW[p],el('small'));b.onclick=()=>{keyOn=keyOn===p?-1:p;draw()};keyBtns[p]=b;$('keys').append(b);return b};
$('keyAll').onclick=()=>{keyOn=-1;draw()};
whites.forEach(p=>mk(p,'w'));blacks.forEach(([p,x])=>mk(p,'b').style.left=x/7*100+'%');
$('sort').value=pref.get('sort','new');
$('sort').onchange=()=>{pref.set('sort',$('sort').value);draw()};
$('q').oninput=()=>draw();
const zh=new Intl.Collator('zh-CN-u-co-pinyin',{numeric:true});
/* ---------- 搜索：不管标点和空格；没有一样的字，就找读音相同的（语音输入常听成同音字） ---------- */
const words=t=>String(t||'').toLowerCase().replace(/♯/g,'#').replace(/♭/g,'b').split(/[^\p{L}\p{N}#]+/u).filter(Boolean);
const facts=s=>[s.title,s.composer,s.line,s.tags,nice(s.key)].map(t=>words(t).join(''));
const sounds=new Map();
/* 每个字一个无声调拼音，前后留空格，免得只对上半个音 */
const sound=t=>{if(!sounds.has(t))sounds.set(t,' '+window.pinyinPro.pinyin(t,{toneType:'none',type:'array',v:true}).join(' ')+' ');return sounds.get(t)};
function find(all,text){
  const q=words(text),hit=all.filter(s=>{const f=facts(s);return q.every(w=>f.some(t=>t.includes(w)))});
  if(hit.length||!q.length||!window.pinyinPro)return{list:hit,alike:false};
  const like=(t,w)=>t.includes(w)||(/^\p{Script=Han}{2,}$/u.test(w)?sound(t).includes(sound(w)):/^[a-z]{4,}$/.test(w)&&sound(t).replace(/ /g,'').includes(w));
  const list=all.filter(s=>{const f=facts(s);return q.every(w=>f.some(t=>like(t,w)))});return{list,alike:!!list.length}}
/* 置顶：曲目上的 pin 记下置顶的时间，先置顶的排前面；没有 pin 就是没置顶 */
const pinned=()=>scores.filter(s=>s.pin).sort((a,b)=>a.pin-b.pin);
async function togglePin(id){
  const cur=scores.find(s=>s.id===id);if(!cur)return;const{pin,...rest}=cur;
  try{await store.save(id,pin?rest:{...rest,pin:Date.now()});toast(pin?`《${cur.title}》已取消置顶`:`《${cur.title}》已置顶，编歌单时可以一键加入`)}catch(e){toast(why(e))}}
const coverImg=i=>{const m=el('img',{alt:''});store.cover(i).then(u=>m.src=u,()=>{});return m};
function draw(){
  due();drawSets();
  aiBtn();
  keyBtns.forEach((b,p)=>{const n=scores.filter(s=>pc(s.key)===p).length;b.lastChild.textContent=n?n+' 首':'';b.setAttribute('aria-pressed',keyOn===p)});
  $('keyAll').textContent=`全部 · ${scores.length} 首`;$('keyAll').setAttribute('aria-pressed',keyOn<0);
  const{list,alike}=find(scores.filter(s=>keyOn<0||pc(s.key)===keyOn),$('q').value);
  list.sort($('sort').value==='title'?(a,b)=>zh.compare(a.title||'',b.title||''):(a,b)=>(b.created||0)-(a.created||0));
  list.sort((a,b)=>(a.pin||Infinity)===(b.pin||Infinity)?0:(a.pin||Infinity)-(b.pin||Infinity));
  if(scores.length&&list.length===scores.length)$('count').replaceChildren('全部琴谱 · ',el('b',{textContent:scores.length}),' 首');
  else $('count').textContent=!scores.length?'谱库是空的':list.length?(alike?`没有完全一样的，找到 ${list.length} 首读音相同的`:`找到 ${list.length} 首`):'没有符合的谱子，换个词或再点一下琴键取消筛选';
  $('empty').hidden=scores.length>0;
  $('grid').replaceChildren(...list.map(s=>{
    const open=el('button',{className:'open'},
      s.cover?coverImg(s.cover):el('span',{className:'none'}),
      el('h3',{textContent:s.title||'未命名'}),
      el('p',{textContent:[nice(s.key),`${s.pages?.length||0} 页`,s.composer].filter(Boolean).join('，')}));
    open.onclick=()=>play([s]);
    const e=el('button',{textContent:'编辑'}),p=el('button',{textContent:'PDF'}),t=el('button',{className:'pin',textContent:'置顶',onclick:()=>togglePin(s.id)});
    t.setAttribute('aria-pressed',!!s.pin);t.setAttribute('aria-label','置顶：'+s.title);
    e.onclick=()=>openEdit(s);p.onclick=()=>pdf(s,p);p.setAttribute('aria-label','下载 PDF：'+s.title);
    return el('article',{className:'card'},open,el('div',{className:'row'},t,e,p))}));
}

/* ---------- 图像处理 ---------- */
const newCanvas=(w,h)=>el('canvas',{width:Math.max(1,Math.round(w)),height:Math.max(1,Math.round(h))});
const blobOf=(c,q=.86)=>new Promise((r,j)=>c.toBlob(b=>b?r(b):j({code:'encode'}),'image/jpeg',q));
async function loadCanvas(file,rot=0,max=2600){
  const u=URL.createObjectURL(file),i=new Image();
  try{i.src=u;await i.decode()}finally{setTimeout(()=>URL.revokeObjectURL(u),0)}
  const k=Math.min(1,max/Math.max(i.naturalWidth,i.naturalHeight)),w=i.naturalWidth*k,h=i.naturalHeight*k;
  const c=rot%2?newCanvas(h,w):newCanvas(w,h),x=c.getContext('2d');
  x.translate(c.width/2,c.height/2);x.rotate(rot*Math.PI/2);x.drawImage(i,-w/2,-h/2,w,h);return c}
const FULL=()=>[[0,0],[1,0],[1,1],[0,1]];
/* 找出画面里最大的一块亮区（纸），返回四角，坐标 0..1 */
function findPaper(c){
  const k=200/Math.max(c.width,c.height),s=newCanvas(c.width*k,c.height*k),w=s.width,h=s.height,x=s.getContext('2d');
  x.imageSmoothingQuality='high';x.drawImage(c,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data,g=new Uint8Array(w*h),hist=new Float64Array(256);
  for(let i=0;i<g.length;i++){g[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;hist[g[i]]++}
  let sum=0;hist.forEach((n,i)=>sum+=n*i);
  let sb=0,nb=0,best=0,th=128;
  for(let t=0;t<256;t++){nb+=hist[t];sb+=t*hist[t];const nf=g.length-nb;if(!nb||!nf)continue;const v=nb*nf*(sb/nb-(sum-sb)/nf)**2;if(v>best){best=v;th=t}}
  const seen=new Uint8Array(w*h);let top=[];
  for(let i=0;i<g.length;i++){if(seen[i]||g[i]<=th)continue;const q=[i];seen[i]=1;
    for(let n=0;n<q.length;n++){const p=q[n],px=p%w;for(const[o,ok]of[[p-1,px>0],[p+1,px<w-1],[p-w,p>=w],[p+w,p<w*(h-1)]])if(ok&&!seen[o]&&g[o]>th){seen[o]=1;q.push(o)}}
    if(q.length>top.length)top=q}
  if(!top.length)return FULL();
  const pick=f=>{let b=-1e9,r=0;for(const p of top){const v=f(p%w,p/w|0);if(v>b){b=v;r=p}}return[r%w,r/w|0]};
  const q=[pick((a,b)=>-a-b),pick((a,b)=>a-b),pick((a,b)=>a+b),pick((a,b)=>b-a)];
  let A=0;q.forEach((p,i)=>{const n=q[(i+1)%4];A+=p[0]*n[1]-n[0]*p[1]});A=Math.abs(A/2);
  if(A<w*h*.25||A>w*h*.93||top.length<A*.7)return FULL();
  const cx=q.reduce((a,p)=>a+p[0],0)/4,cy=q.reduce((a,p)=>a+p[1],0)/4;
  return q.map(([a,b])=>[(a+(a<cx?1:0))/w,(b+(b<cy?1:0))/h]);
}
function homography(q,W,H){
  const s=[[0,0],[W,0],[W,H],[0,H]],m=[];
  s.forEach(([x,y],i)=>{const[u,v]=q[i];m.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v])});
  for(let i=0;i<8;i++){let p=i;for(let r=i;r<8;r++)if(Math.abs(m[r][i])>Math.abs(m[p][i]))p=r;[m[i],m[p]]=[m[p],m[i]];
    for(let r=0;r<8;r++)if(r!==i){const f=m[r][i]/m[i][i];for(let c=i;c<9;c++)m[r][c]-=f*m[i][c]}}
  return m.map((r,i)=>r[8]/r[i])}
function flatten(c,quad,white){
  const sw=c.width,sh=c.height,q=quad.map(([a,b])=>[a*(sw-1),b*(sh-1)]),L=(a,b)=>Math.hypot(q[a][0]-q[b][0],q[a][1]-q[b][1]);
  let W=Math.max(L(0,1),L(3,2)),H=Math.max(L(0,3),L(1,2));const k=Math.min(1,2300/Math.max(W,H));
  const o=newCanvas(W*k,H*k);W=o.width;H=o.height;const x=o.getContext('2d');
  if(quad.every((p,i)=>p.every((v,j)=>v===FULL()[i][j])))x.drawImage(c,0,0,W,H);
  else{const m=homography(q,W,H),S=c.getContext('2d').getImageData(0,0,sw,sh).data,I=x.createImageData(W,H),D=I.data;
    for(let y=0,n=0;y<H;y++)for(let i=0;i<W;i++,n+=4){
      const z=m[6]*i+m[7]*y+1,u=Math.min(sw-1.001,Math.max(0,(m[0]*i+m[1]*y+m[2])/z)),v=Math.min(sh-1.001,Math.max(0,(m[3]*i+m[4]*y+m[5])/z));
      const a=u|0,b=v|0,fx=u-a,fy=v-b,p=(b*sw+a)*4,r=p+sw*4;
      for(let j=0;j<3;j++)D[n+j]=(S[p+j]*(1-fx)+S[p+4+j]*fx)*(1-fy)+(S[r+j]*(1-fx)+S[r+4+j]*fx)*fy;D[n+3]=255}
    x.putImageData(I,0,0)}
  if(white)whiten(o);return o}
/* 估计每一小块的纸色，再相除：阴影消失，彩色笔记保留 */
function whiten(o){
  const W=o.width,H=o.height,x=o.getContext('2d'),s=newCanvas(W/6,H/6),sx=s.getContext('2d');
  sx.imageSmoothingQuality='high';sx.drawImage(o,0,0,s.width,s.height);
  const d=sx.getImageData(0,0,s.width,s.height).data,B=14,gw=Math.ceil(s.width/B),gh=Math.ceil(s.height/B);let g=new Float32Array(gw*gh*3);
  for(let y=0;y<gh;y++)for(let i=0;i<gw;i++)for(let j=0;j<3;j++){const a=[];
    for(let v=y*B;v<Math.min(s.height,y*B+B);v++)for(let u=i*B;u<Math.min(s.width,i*B+B);u++)a.push(d[(v*s.width+u)*4+j]);
    a.sort((p,q)=>p-q);g[(y*gw+i)*3+j]=a[a.length*.85|0]}
  const near=(src,f)=>{const r=new Float32Array(src.length);for(let y=0;y<gh;y++)for(let i=0;i<gw;i++)for(let j=0;j<3;j++){const a=[];
    for(let v=Math.max(0,y-1);v<=Math.min(gh-1,y+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(gw-1,i+1);u++)a.push(src[(v*gw+u)*3+j]);r[(y*gw+i)*3+j]=f(a)}return r};
  g=near(near(g,a=>Math.max(...a)),a=>a.reduce((p,q)=>p+q)/a.length);
  const bc=newCanvas(gw,gh),bx=bc.getContext('2d'),bi=bx.createImageData(gw,gh);
  for(let i=0;i<gw*gh;i++){for(let j=0;j<3;j++)bi.data[i*4+j]=Math.max(50,g[i*3+j]);bi.data[i*4+3]=255}bx.putImageData(bi,0,0);
  const up=newCanvas(W,H),ux=up.getContext('2d');ux.imageSmoothingQuality='high';ux.drawImage(bc,0,0,W,H);
  const P=ux.getImageData(0,0,W,H).data,I=x.getImageData(0,0,W,H),D=I.data;
  for(let i=0;i<D.length;i+=4)for(let j=0;j<3;j++)D[i+j]=255*Math.min(1,Math.max(0,(D[i+j]/P[i+j]-.3)/.58));
  x.putImageData(I,0,0)}

/* ---------- 添加与编辑 ---------- */
let dr=null; // {id,old,pages:[{id?,file?,rot,quad,white,out?,url}],busy}
const lock=b=>{dr.busy=b;$('eSave').disabled=$('files').disabled=$('ai').disabled=$('eDel').disabled=$('eCancel').disabled=b;$('pages').inert=b};
function openEdit(s){
  dr={id:s?.id,old:s,removed:[],pages:(s?.pages||[]).map(p=>({id:p.id,w:p.w,h:p.h,url:''}))};const D=dr;
  for(const p of D.pages)store.bytes(p.id).then(b=>{if(dr===D&&!p.out){p.url=URL.createObjectURL(b);p.own=true;drawPages()}},()=>{});
  $('eHead').textContent=s?'编辑琴谱':'添加琴谱';$('eDel').hidden=!s;$('eMsg').textContent=s?'':'按页码顺序选，可以一次选多张。';
  $('fTitle').value=s?.title||'';$('fComposer').value=s?.composer||'';$('fKey').value=normKey(s?.key);$('fLine').value=s?.line||'';$('fTags').value=s?.tags||'';
  lock(false);drawPages();$('edit').hidden=false;$('edit').scrollTop=0;$('lib').inert=true}
const closeEdit=()=>{$('edit').hidden=true;$('lib').inert=false;dr.pages.forEach(p=>(p.out||p.own)&&URL.revokeObjectURL(p.url));dr=null};
$('add').onclick=$('add2').onclick=()=>store?openEdit():toast('谱库还在打开，请稍等');
$('eCancel').onclick=async()=>{if(dr.pages.some(p=>p.out)&&!await ask('刚才的照片还没有保存，要放弃吗？','放弃'))return;closeEdit()};
function drawPages(){
  $('pages').replaceChildren(...dr.pages.map((p,i)=>{
    const b=el('button',{},p.url?el('img',{src:p.url,alt:`第 ${i+1} 页`}):'处理中…');b.setAttribute('aria-label',`调整第 ${i+1} 页`);b.onclick=()=>p.url&&openCrop(p);
    const m=(t,l,f,off)=>{const x=el('button',{disabled:!!off,onclick:f},ic(t));x.setAttribute('aria-label',l);return x};
    const mv=n=>()=>{const a=dr.pages;[a[i],a[i+n]]=[a[i+n],a[i]];drawPages()};
    return el('figure',{},b,el('figcaption',{},m('left','往前移',mv(-1),!i),`第 ${i+1} 页`,m('right','往后移',mv(1),i===dr.pages.length-1),
      m('x','删除此页',()=>{if(p.id)dr.removed.push(p.id);dr.pages.splice(i,1);drawPages()})))}))}
async function render(p,c){
  c=c||await loadCanvas(p.file,p.rot);if(!p.quad)p.quad=findPaper(c);
  const o=flatten(c,p.quad,p.white),b=await blobOf(o);
  if(p.out)URL.revokeObjectURL(p.url);
  if(p.id){dr?.removed.push(p.id);p.id=null}
  Object.assign(p,{out:b,w:o.width,h:o.height,url:URL.createObjectURL(b)})}
/* PDF 每页转成一张图片；pdf.js 用到时才载入 */
const isPdf=f=>f.type==='application/pdf'||/\.pdf$/i.test(f.name);
let pdfLib;
const loadPdfLib=()=>pdfLib||=new Promise((r,j)=>{const base='vendor/pdfjs/';
  document.head.append(el('script',{src:base+'pdf.min.js',onload(){window.pdfjsLib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.js';r(window.pdfjsLib)},onerror(){pdfLib=null;j({code:'lib'})}}))});
async function pdfPages(file,onPage){
  const lib=await loadPdfLib(),d=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,cMapUrl:'vendor/pdfjs/cmaps/',cMapPacked:true}).promise,out=[];
  try{for(let n=1;n<=d.numPages;n++){onPage?.(n,d.numPages);
    const g=await d.getPage(n),v1=g.getViewport({scale:1}),v=g.getViewport({scale:2300/Math.max(v1.width,v1.height)}),c=newCanvas(v.width,v.height);
    await g.render({canvasContext:c.getContext('2d'),viewport:v,background:'#fff'}).promise;
    const b=await blobOf(c,.88);out.push({file:b,out:b,rot:0,white:false,quad:FULL(),w:c.width,h:c.height,url:URL.createObjectURL(b)});c.width=c.height=0;g.cleanup()}}
  finally{d.destroy()}return out}
const badFile=e=>e?.name==='PasswordException'?'有密码':e?.code==='lib'?'PDF 功能没有载入，请连上网络再试一次':'打不开';
async function addFiles(fs){
  if(!fs.length||dr.busy)return;const D=dr,bad=[];lock(true);
  for(const[i,f]of fs.entries()){$('eMsg').textContent=`正在处理第 ${i+1} / ${fs.length} 个文件…`;
    if(isPdf(f)){try{D.pages.push(...await pdfPages(f,(n,t)=>$('eMsg').textContent=`正在处理 ${f.name}：第 ${n} / ${t} 页…`))}catch(e){bad.push(f.name+'（'+badFile(e)+'）')}}
    else{const p={file:f,rot:0,white:true};D.pages.push(p);drawPages();await new Promise(r=>setTimeout(r,30));
      try{await render(p)}catch{bad.push(f.name+'（打不开）');D.pages.splice(D.pages.indexOf(p),1)}}
    drawPages()}
  if(!$('fTitle').value.trim()&&fs.length===1&&isPdf(fs[0])&&!bad.length)$('fTitle').value=groupName(fs[0]);
  $('eMsg').textContent=(bad.length?'已跳过：'+bad.join('、')+'。':'')+'点一页可以调整裁切；用箭头换顺序。';lock(false);
  if(!$('fTitle').value.trim()&&D.pages.length&&dr===D)$('ai').click()}
$('files').onchange=()=>{const fs=[...$('files').files];$('files').value='';addFiles(fs)};

/* 批量上传：一个 PDF 一首；图片按文件名归组，“歌名 1.jpg、歌名 2.jpg”是同一首 */
const baseName=f=>f.name.replace(/\.[^.]+$/,'').trim();
const groupName=f=>{const b=baseName(f);if(isPdf(f))return b;
  return b.replace(/\s*(?:[-_ ]\s*(?:p|page)?\s*\d{1,2}|[(（]\d{1,2}[)）]|第\s*\d{1,2}\s*页)$/i,'').trim()||b};
let bulking=false;
async function bulk(files){
  if(!store||bulking)return;
  const ok=files.filter(f=>isPdf(f)||f.type.startsWith('image/')),odd=files.length-ok.length;
  if(!ok.length)return toast('只能上传 PDF 和图片');
  ok.sort((a,b)=>zh.compare(baseName(a),baseName(b)));
  const m=new Map();for(const f of ok){const n=groupName(f),k=(isPdf(f)?'p:':'i:')+n;if(!m.has(k))m.set(k,{n,fs:[]});m.get(k).fs.push(f)}
  const have=new Set(scores.map(s=>s.title)),all=[...m.values()],todo=all.filter(g=>!have.has(g.n)),dup=all.length-todo.length;
  if(!todo.length)return toast('这些谱子都已经在谱库里了');
  const names=todo.slice(0,8).map(g=>'《'+g.n+'》'+(g.fs.length>1?`（${g.fs.length} 张图）`:'')).join('、');
  if(!await ask(`会存成 ${todo.length} 首：${names}${todo.length>8?' 等':''}。${dup?`另有 ${dup} 首曲名已经在谱库里，会跳过。`:''}${odd?`${odd} 个文件格式不支持，会跳过。`:''}`,'开始上传'))return;
  bulking=true;$('bulk').disabled=true;const bad=[];let done=0,full='';
  for(const[i,g]of todo.entries()){
    const say=x=>tell(`正在上传第 ${i+1} / ${todo.length} 首《${g.n}》${x||''}，请不要关掉页面。`);say();
    const D={pages:[],removed:[]};
    try{for(const f of g.fs){if(isPdf(f))D.pages.push(...await pdfPages(f,(n,t)=>say(`，第 ${n} / ${t} 页`)));
        else{const p={file:f,rot:0,white:true};await render(p);D.pages.push(p)}}
      try{await saveScore(D,{title:g.n,composer:'',key:'',line:'',tags:''},()=>say());done++}
      catch(e){for(const p of D.pages)if(p.id)store.drop(p.id).catch(()=>{});bad.push(`《${g.n}》`);if(isFull(e)){full=why(e);break}}
    }catch(e){bad.push(`《${g.n}》（${badFile(e)}）`)}
    D.pages.forEach(p=>URL.revokeObjectURL(p.url))}
  bulking=false;$('bulk').disabled=false;
  tell(`已上传 ${done} 首。`+(full?full+'。':'')+(bad.length?`没有成功：${bad.join('、')}。再选一次同样的文件，已上传的会自动跳过。`:'作者和调可以之后点“编辑”补上。'))}
$('bulk').onchange=()=>{const fs=[...$('bulk').files];$('bulk').value='';bulk(fs)};
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();const fs=[...e.dataTransfer.files];if(!fs.length||pl||cr||gr||mu||$('ask').open)return;dr?addFiles(fs):bulk(fs)});
/* 先上传图片，再写资料；失败后可以接着再存 */
async function saveScore(D,meta,say){
  for(const[i,p]of D.pages.entries())if(!p.id){say?.(i+1,D.pages.length);p.id=await store.put(p.out)}
  const f=D.pages[0];let cover=D.old?.cover;
  if(!cover||D.old.coverOf!==f.id){const c=await loadCanvas(f.out||await store.bytes(f.id),0,1600),k=420/c.width,t=newCanvas(420,c.height*k),x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,t.width,t.height);
    cover=await store.put(await blobOf(t,.8));if(D.old?.cover)D.removed.push(D.old.cover)}
  D.id=D.id||store.newId();const old=scores.find(s=>s.id===D.id)||D.old;
  await store.save(D.id,{...meta,...(old?.read?{read:true}:{}),...(old?.pin?{pin:old.pin}:{}),...(D.music?{music:{...D.music,page:f.id}}:old?.music&&D.pages.some(p=>p.id===old.music.page)?{music:old.music}:{}),cover,coverOf:f.id,created:D.old?.created||Date.now(),pages:D.pages.map(({id,w,h})=>({id,w,h}))});
  for(const i of D.removed)store.drop(i).catch(()=>{})}
/* ---------- 认曲名：文字识别在本机进行，图片不会传出去 ---------- */
let ocrP=null,ocrT;
const loadScript=src=>new Promise((r,j)=>document.head.append(el('script',{src,onload:r,onerror:()=>j({code:'lib'})})));
const ocr=()=>ocrP||=(async()=>{if(!window.Tesseract)await loadScript('vendor/tesseract/tesseract.min.js');
  const at=p=>new URL('vendor/tesseract/'+p,location.href).href;
  const w=await window.Tesseract.createWorker('chi_sim',1,{workerPath:at('worker.min.js'),corePath:at('tesseract-core-simd-lstm.wasm.js'),langPath:at('').replace(/\/$/,''),workerBlobURL:false,cacheMethod:'none'});
  await w.setParameters({tessedit_pageseg_mode:'11'});return w})().catch(e=>{ocrP=null;throw e});
/* 用完一分钟后放掉，免得一直占内存 */
const ocrIdle=()=>{clearTimeout(ocrT);ocrT=setTimeout(async()=>{const p=ocrP;ocrP=null;(await p?.catch(()=>null))?.terminate()},60000)};
const tidy=t=>t.replace(/([\u3400-\u9fff，。、！？])\s+(?=[\u3400-\u9fff，。、！？])/g,'$1').replace(/^[^\p{L}\p{N}《（(]+|[^\p{L}\p{N}》）)！？!?]+$/gu,'').trim();
/* 曲名 = 第一页最上面那一截里，字最大的一行 */
async function readTitle(b){
  clearTimeout(ocrT);const w=await ocr();
  /* 缩到 1200 宽：再大反而容易认错 */
  try{const c=await loadCanvas(b,0,2000),W=1200,t=newCanvas(W,c.height*W/c.width*.16);t.getContext('2d').drawImage(c,0,0,W,c.height*W/c.width);
    const{data}=await w.recognize(t,{},{blocks:true,text:true});
    const lines=(data.lines||[]).filter(l=>l.confidence>45).map(l=>{const s=tidy(l.text);
      return{s,cn:/[\u3400-\u9fff]{2}/.test(s),h:(l.bbox.y1-l.bbox.y0)*(1-Math.abs((l.bbox.x0+l.bbox.x1)/2/W-.5))}}).filter(l=>(l.s.match(/\p{L}/gu)||[]).length>=2&&l.s.length<=40);
    lines.sort((a,b)=>b.cn-a.cn||b.h-a.h);return lines[0]?.s||''}
  finally{ocrIdle()}}
const rough=t=>!t||/^(img|image|dsc|scan|photo|pxl|screenshot|untitled|未命名|截屏|照片|扫描)[\s_\-.()\d]*$/i.test(t)||/^[\d\s_\-.:()]+$/.test(t)||/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(t);
const needs=s=>!!s.pages?.length&&!s.read&&rough(s.title);
let reading=false,stopRead=false;
function aiBtn(){const n=scores.filter(needs).length,b=$('aiAll');b.hidden=!reading&&(!store||!n);lab(b,reading?'停止识别':`识别 ${n} 首的曲名`)}
async function readAll(){
  if(reading){stopRead=true;$('aiAll').disabled=true;return}
  const ids=scores.filter(needs).map(s=>s.id);if(!ids.length)return;
  reading=true;stopRead=false;aiBtn();let done=0,none=0,end='';
  for(const[i,id]of ids.entries()){
    if(stopRead){end='已停止。';break}
    const s=scores.find(x=>x.id===id);if(!s||!needs(s))continue;
    tell(`正在识别第 ${i+1} / ${ids.length} 首，请不要关掉页面。`);
    try{const t=await readTitle(await store.bytes(s.pages[0].id)),cur=scores.find(x=>x.id===id);if(!cur)continue;
      if(t&&rough(cur.title))done++;else none++;
      await store.save(id,{...cur,title:t&&rough(cur.title)?t:cur.title,read:true})
    }catch(e){end=e?.code==='lib'?'文字识别没有载入，请连上网络再试一次。':'识别中断了，可以再点一次接着做。';break}}
  reading=false;$('aiAll').disabled=false;aiBtn();
  tell(`认出 ${done} 首的曲名，请核对一下。`+(none?`有 ${none} 首认不出来，请点“编辑”自己填。`:'')+end)}
$('aiAll').onclick=readAll;
$('ai').onclick=async()=>{
  if(!dr.pages.length)return toast('先放进照片');
  const me=dr;lock(true);lab($('ai'),'正在识别…');
  try{const p=dr.pages[0],t=await readTitle(p.out||await store.bytes(p.id));
    if(dr===me){if(t){$('fTitle').value=t;toast('曲名认好了，请核对一下')}else toast('认不出曲名，请手动填写')}
  }catch(e){toast(e?.code==='lib'?'文字识别没有载入，请连上网络再试一次':'没有认出来，请手动填写')}
  lab($('ai'),'识别曲名');if(dr===me)lock(false)};

$('eSave').onclick=async()=>{
  if(!dr.pages.length)return toast('还没有照片');
  if(!$('fTitle').value.trim()){$('fTitle').focus();return toast('请填曲名')}
  lock(true);const D=dr;
  try{
    await saveScore(D,{title:$('fTitle').value.trim(),composer:$('fComposer').value.trim(),key:$('fKey').value,line:$('fLine').value.trim(),tags:$('fTags').value.trim()},(i,n)=>$('eMsg').textContent=`正在保存第 ${i} / ${n} 页…`);
    closeEdit();toast('已保存');
  }catch(e){lock(false);$('eMsg').textContent='还没有保存好。'+why(e)+'，照片还在这里，可以再按一次保存。'}};
const dropScore=async s=>{await store.del(s.id);recs.ofSong(s.id).then(l=>l.forEach(r=>recs.del(r.id))).catch(()=>{});for(const i of[...s.pages.map(p=>p.id),s.cover])if(i)store.drop(i).catch(()=>{})};
$('eDel').onclick=async()=>{const s=dr.old,n=(await recs.ofSong(s.id).catch(()=>[])).length;if(!await ask(`删除《${s.title}》和它的 ${s.pages.length} 页${n?`、${n} 段录音`:''}？删除后找不回来。`,'删除'))return;
  lock(true);try{await dropScore(s);closeEdit();toast('已删除')}catch(e){lock(false);toast(why(e))}};

/* ---------- 歌单：只记曲目编号和顺序，同一首可以放多次 ---------- */
/* 从歌单名里认出日期，如 1月3日、1/3、2027-01-03；认不出就放图标 */
const dayOf=t=>{const m=/(\d{1,2})\s*月\s*(\d{1,2})/.exec(t)||/(?:^|\D)(?:20\d\d[./-])?(\d{1,2})[./-](\d{1,2})(?!\d)/.exec(t);return m&&+m[1]>0&&+m[1]<13&&+m[2]>0&&+m[2]<32?[+m[1],+m[2]]:null};
const songs=g=>g.items.map(i=>scores.find(s=>s.id===i)).filter(Boolean);
function drawSets(){
  $('sets').hidden=!scores.length&&!groups.length;
  const list=[...groups].sort((a,b)=>b.created-a.created);
  $('setList').replaceChildren(...list.map(g=>{const n=songs(g).length,d=dayOf(g.name||''),go=el('button',{className:'go'},d?el('span',{className:'day',ariaHidden:'true'},el('small',{textContent:d[0]+'月'}),el('b',{textContent:d[1]})):el('span',{className:'day'},ic('list')),el('span',{className:'nm'},el('b',{textContent:g.name}),el('small',{},...(n?[ic('play'),`${n} 首 · 点一下开始弹`]:['还没有歌'])))),ed=el('button',{className:'ed',textContent:'编辑'});
    go.onclick=()=>n?play(songs(g),g.name):openGroup(g);ed.onclick=()=>openGroup(g);ed.setAttribute('aria-label','编辑歌单：'+g.name);return el('div',{className:'set'},go,ed)}));
  if(!list.length)$('setList').append(el('p',{textContent:'把要连着弹的歌放进一个歌单，弹的时候会一首接一首翻下去。'}))}
let gr=null; // {old,items:[曲目编号],was,made:[这次新加的空白五线谱]}
const grNow=()=>JSON.stringify([$('gName').value.trim(),gr.items]);
function openGroup(g){
  if(!store)return;gr={old:g,items:g?songs(g).map(s=>s.id):[],made:[]};
  $('gHead').textContent=g?'编辑歌单':'新建歌单';$('gDel').hidden=!g;$('gName').value=g?.name||'';$('gQ').value='';gr.was=grNow();
  drawItems();drawPick();$('group').hidden=false;$('group').scrollTop=$('gItems').scrollTop=$('gPick').scrollTop=0;$('lib').inert=true}
/* 新加的空白五线谱，最后没有留在歌单里的就删掉，不留在曲库；已经点了音符或写了字的不删 */
const closeGroup=(kept=[])=>{const gone=scores.filter(s=>gr.made.includes(s.id)&&!kept.includes(s.id)&&!s.music?.items.length&&!strokesOf(s.pages[0]?.id).length);gone.forEach(s=>dropScore(s).catch(()=>{}));gr=null;$('group').hidden=true;$('lib').inert=false};
const label=s=>el('span',{className:'t'},el('b',{textContent:s.title||'未命名'}),el('small',{},...(s.key?[el('i',{className:'tag',textContent:nice(s.key)})]:[]),...[`${s.pages.length} 页`,s.composer].filter(Boolean).map(t=>el('span',{textContent:t}))));
const thumb=s=>s.cover?coverImg(s.cover):el('span',{className:'none'});
/* 预览：编歌单时先看整份谱，免得同名的歌选错。能加入时，右上角有“加入歌单” */
let pk=null; // {s,urls}
const seeBtn=(s,add,...k)=>{const b=el('button',{className:'see',onclick:()=>openPeek(s,add)},...k,label(s));b.setAttribute('aria-label','预览：'+(s.title||'未命名'));return b};
async function openPeek(s,add){
  const me=pk={s,urls:[]};$('kTitle').textContent=s.title||'未命名';$('kInfo').textContent=[nice(s.key),`${s.pages.length} 页`,s.composer,s.line].filter(Boolean).join('，');
  $('kAdd').hidden=!add;me.add=add;$('kMusic').hidden=!staffId(s);$('kWrite').hidden=!isPaper(s);$('kName').hidden=!isOwn(s);$('kAdd').textContent=gr.items.includes(s.id)?'再加一次':'加入歌单';
  const im=s.pages.map((p,i)=>{const m=el('img',{alt:`第 ${i+1} 页`});if(p.w&&p.h)m.style.aspectRatio=p.w+'/'+p.h;return m});
  $('kPages').replaceChildren(...im);$('peek').hidden=false;$('peek').scrollTop=0;$('group').inert=true;
  for(const[i,p]of s.pages.entries()){
    try{const b=await inked(p.id);if(pk!==me)return;const u=URL.createObjectURL(b);me.urls.push(u);im[i].src=u}
    catch{if(pk!==me)return;im[i].replaceWith(el('p',{className:'hint',textContent:`第 ${i+1} 页打不开，请从备份恢复`}))}}}
const closePeek=()=>{pk?.urls.forEach(u=>URL.revokeObjectURL(u));pk=null;$('peek').hidden=true;$('kPages').replaceChildren();$('group').inert=false};
$('kBack').onclick=closePeek;$('kMusic').onclick=()=>openMusic(pk.s.id,staffId(pk.s));$('kWrite').onclick=()=>writeOn(pk.s,pk);$('kName').onclick=async()=>{const me=pk,s=await rename(me.s);if(s&&pk===me){me.s=s;$('kTitle').textContent=s.title}};
/* 五线谱和空白纸可以改名字 */
const isOwn=s=>isPaper(s)||!!staffId(s);
const askName=v=>new Promise(r=>{let out=null;$('rnIn').value=v;$('rename').onclose=()=>r(out);$('rnNo').onclick=()=>$('rename').close();
  $('rnForm').onsubmit=e=>{e.preventDefault();const t=$('rnIn').value.trim();if(!t)return $('rnIn').focus();out=t;$('rename').close()};$('rename').showModal();$('rnIn').select()});
async function rename(s){const t=await askName(s.title||'');if(!t||t===s.title)return null;const now=scores.find(x=>x.id===s.id);if(!now)return null;
  try{await store.save(s.id,{...now,title:t});if(gr){drawItems();drawPick()}toast('名字改好了');return scores.find(x=>x.id===s.id)}catch(e){toast(why(e));return null}}
$('kAdd').onclick=()=>{const{s}=pk;closePeek();addItem(s)};
function addItem(s){const n=gr.items.filter(i=>i===s.id).length;gr.items.push(s.id);drawItems();drawPick();toast(n?`《${s.title}》又放了一次，共 ${n+1} 次`:`已加入《${s.title}》`)}
/* 空白五线谱和空白纸都是一首只有一页的普通曲目，所以手写、翻页、备份、PDF 都跟别的谱一样 */
async function staffPage(paper){
  const c=newCanvas(Music.W,Music.H),x=c.getContext('2d');if(paper){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)}else Music.draw(x,Music.blank());
  return{out:await blobOf(c,.92),w:c.width,h:c.height}}
const lockAdd=b=>['gStaff','gPaper','gSave','gCancel'].forEach(i=>$(i).disabled=b);
async function addStaff(at,paper,called){
  const me=gr,own=s=>s?.pages.length===1&&/^(过门|和弦)$/.test(s.tags||''),song=i=>scores.find(s=>s.id===me.items[i]),
    /* 取名用前后真正的歌，跳过中间的五线谱和空白纸 */
    name=(i,d)=>{let j=i;while(own(song(j))&&song(j+d))j+=d;return song(own(song(j))?i:j)?.title||'未命名'},mid=at>0&&at<me.items.length;lockAdd(true);
  try{const D={pages:[await staffPage(paper)],removed:[],music:paper?null:Music.blank(fifths(scores.find(s=>s.id===me.items[at-1])?.key))};await saveScore(D,{title:called||(mid?`${paper?'和弦':'过门'}：${name(at-1,-1)} → ${name(at,1)}`:paper?'空白纸':'空白五线谱'),composer:'',key:'',line:'',tags:paper?'和弦':'过门'});
    me.made.push(D.id);me.items.splice(at,0,D.id);drawItems();drawPick();if(paper)writeOn(scores.find(s=>s.id===D.id));else toast('已放入空白五线谱，点它的名字就能点音符')}
  catch(e){toast(why(e))}
  lockAdd(false)}
const askWhere=paper=>{
  const n=gr.items.length;$('wTitle').textContent=paper?'加空白纸':'加五线谱';$('wName').value='';$('wHint').hidden=n<2;
  const name=i=>`${i+1} ${scores.find(s=>s.id===gr.items[i])?.title||'未命名'}`,go=(t,i)=>el('button',{textContent:t,onclick:()=>{$('where').close();addStaff(i,paper,$('wName').value.trim())}});
  $('wList').replaceChildren(...gr.items.slice(1).map((_,i)=>go(`${name(i)} ↔ ${name(i+1)}`,i+1)),go(n<2?'放进歌单':'放在最后',n));$('where').showModal();$('where').scrollTop=0};
$('gStaff').onclick=()=>askWhere(false);$('gPaper').onclick=()=>askWhere(true);
$('wClose').onclick=()=>$('where').close();
function moveItem(a,b){const[x]=gr.items.splice(a,1);gr.items.splice(b,0,x)}
/* 一键加入置顶的歌：已经在歌单里的不会重复放 */
const pinsLeft=()=>pinned().filter(s=>!gr.items.includes(s.id));
function drawPins(){
  const n=pinned().length,k=pinsLeft().length;$('gPins').hidden=!n;$('gPinHint').hidden=!!n;
  $('gPins').disabled=!k;lab($('gPins'),!k?`置顶的 ${n} 首都已放入`:k<n?`加入其余 ${k} 首置顶的歌`:`加入置顶的 ${n} 首歌`)}
$('gPins').onclick=()=>{const l=pinsLeft();if(!l.length)return;gr.items.push(...l.map(s=>s.id));drawItems();drawPick();toast(`已加入 ${l.length} 首置顶的歌`)};
function drawItems(){
  drawPins();
  $('gCount').textContent=`歌单内容 · ${gr.items.length} 首`;$('gHint').hidden=gr.items.length<2;$('gNone').hidden=!!gr.items.length;
  $('gItems').replaceChildren(...gr.items.map((id,i)=>{const s=scores.find(x=>x.id===id),name=s.title||'未命名';
    const b=(t,l,f,off)=>{const x=el('button',{disabled:!!off,onclick:f},...[].concat(t));x.setAttribute('aria-label',l+'：'+name);return x};
    const grip=el('span',{className:'grip'},ic('grip'));
    const cl=(x,c)=>{x.className=c;return x};
    const li=el('li',{className:isOwn(s)?'own':''},grip,el('span',{className:'no',textContent:i+1}),seeBtn(s,false,thumb(s)),
      ...(isOwn(s)?[el('div',{className:'acts'},cl(isPaper(s)?b([ic('pen'),lb('写字')],'写字',()=>writeOn(s)):b([ic('music'),lb('点音符')],'点音符',()=>openMusic(s.id,staffId(s))),'note8'),cl(b([ic('text'),lb('改名字')],'改名字',()=>rename(s)),'soft'))]:[]),
      b(ic('up'),'往前移',()=>{moveItem(i,i-1);drawItems()},!i),b(ic('down'),'往后移',()=>{moveItem(i,i+1);drawItems()},i===gr.items.length-1),
      cl(b(ic('minus'),'拿掉',()=>{gr.items.splice(i,1);drawItems();drawPick()}),'rm'));
    grip.onpointerdown=e=>{if(!e.isPrimary)return;e.preventDefault();grip.setPointerCapture(e.pointerId);li.classList.add('drag');
      const box=$('gItems'),from=i;let y0=e.clientY;
      grip.onpointermove=m=>{const y=m.clientY,p=li.previousElementSibling,n=li.nextElementSibling,mid=x=>{const r=x.getBoundingClientRect();return r.top+r.height/2};
        /* 移动的是旁边那一行，手指按住的元素不离开页面，拖动才不会中断 */
        const o=li.offsetTop;if(p&&y<mid(p))li.after(p);else if(n&&y>mid(n))li.before(n);y0+=li.offsetTop-o;
        li.style.transform=`translateY(${y-y0}px)`;
        const own=box.scrollHeight>box.clientHeight+1,g=own?box:$('group'),r=g.getBoundingClientRect(),was=g.scrollTop;if(y>r.bottom-(own?40:70))g.scrollTop+=12;else if(y<r.top+(own?40:120))g.scrollTop-=12;y0-=g.scrollTop-was};
      grip.onpointerup=grip.onpointercancel=()=>{grip.onpointermove=grip.onpointerup=grip.onpointercancel=null;const to=[...box.children].indexOf(li);if(!gr)return;moveItem(from,to);drawItems()}};
    return li}))}
function drawPick(){
  const list=find(scores,$('gQ').value).list.sort((a,b)=>zh.compare(a.title||'',b.title||''));
  $('gPick').replaceChildren(...list.map(s=>{const n=gr.items.filter(i=>i===s.id).length,b=el('button',{className:'put',onclick:()=>addItem(s)},...(n>1?[`已放 ${n} 次`]:n?[ic('check'),'已放入']:[ic('plus'),'加入']));b.classList.toggle('in',!!n);
    b.setAttribute('aria-label',`加入歌单：${s.title||'未命名'}${n?`，已放 ${n} 次`:''}`);return el('li',{},seeBtn(s,true,thumb(s)),b)}));
  if(!list.length)$('gPick').append(el('p',{className:'hint',textContent:scores.length?'没有找到，换个词试试':'曲库是空的，先添加琴谱'}))}
$('gQ').oninput=drawPick;$('gAdd').onclick=()=>openGroup();
$('gCancel').onclick=async()=>{if(grNow()!==gr.was&&!await ask('歌单的改动还没有保存，要放弃吗？','放弃'))return;closeGroup()};
$('gSave').onclick=async()=>{
  if(!gr.items.length)return toast('先选几首歌');
  const name=$('gName').value.trim();if(!name){$('gName').focus();return toast('请填歌单名称')}
  $('gSave').disabled=true;
  try{await store.saveGroup({id:gr.old?.id||store.newId(),name,items:gr.items,created:gr.old?.created||Date.now()});closeGroup(gr.items);toast('歌单已保存')}catch(e){toast(why(e))}
  $('gSave').disabled=false};
$('gDel').onclick=async()=>{const g=gr.old;if(!await ask(`删除歌单“${g.name}”？里面的琴谱还会留在曲库里。`,'删除'))return;try{await store.delGroup(g.id);closeGroup();toast('歌单已删除')}catch(e){toast(why(e))}};

/* ---------- 裁切 ---------- */
let cr=null;
async function openCrop(p){
  if(p.id&&(await store.note(p.id).catch(()=>null))?.length&&!await ask('这一页有笔记。重新裁切后，这一页的笔记会被清掉。','继续裁切'))return;
  try{const file=p.file||await store.bytes(p.id);cr={p,file,rot:p.rot||0,quad:p.quad?.map(a=>[...a])||FULL(),white:p.file?p.white:false};
    cr.c=await loadCanvas(file,cr.rot)}catch(e){cr=null;return toast(why(e))}
  $('crop').hidden=false;white();fit()}
const white=()=>{$('cWhite').textContent='底色变白：'+(cr.white?'开':'关');$('cWhite').setAttribute('aria-pressed',cr.white)};
function fit(){
  if(!cr)return;const r=$('stage').getBoundingClientRect(),k=Math.min(r.width/cr.c.width,r.height/cr.c.height),w=cr.c.width*k,h=cr.c.height*k,cv=$('cv'),sv=$('sv');
  cv.width=w*devicePixelRatio;cv.height=h*devicePixelRatio;cv.getContext('2d').drawImage(cr.c,0,0,cv.width,cv.height);
  for(const e of[cv,sv])Object.assign(e.style,{width:w+'px',height:h+'px',left:(r.width-w)/2+'px',top:(r.height-h)/2+'px'});
  cr.w=w;cr.h=h;corners()}
function corners(){const P=cr.quad.map(([a,b])=>[a*cr.w,b*cr.h]);$('sv').innerHTML=`<polygon points="${P.join(' ')}"/>`+P.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="17"/>`).join('')}
let grab=-1;
$('stage').onpointerdown=e=>{const r=$('sv').getBoundingClientRect();let b=70;grab=-1;cr.quad.forEach(([x,y],i)=>{const d=Math.hypot(x*cr.w-e.clientX+r.left,y*cr.h-e.clientY+r.top);if(d<b){b=d;grab=i}});if(grab>=0)$('stage').setPointerCapture(e.pointerId)};
$('stage').onpointermove=e=>{if(grab<0||!cr)return;const r=$('sv').getBoundingClientRect(),c=v=>Math.min(1,Math.max(0,v));cr.quad[grab]=[c((e.clientX-r.left)/cr.w),c((e.clientY-r.top)/cr.h)];corners()};
$('stage').onpointerup=$('stage').onpointercancel=()=>grab=-1;
$('cRot').onclick=async()=>{cr.rot=(cr.rot+1)%4;const q=cr.quad.map(([x,y])=>[1-y,x]);cr.quad=[q[3],q[0],q[1],q[2]];$('cRot').disabled=true;cr.c=await loadCanvas(cr.file,cr.rot);$('cRot').disabled=false;fit()};
$('cFull').onclick=()=>{cr.quad=FULL();corners()};
$('cWhite').onclick=()=>{cr.white=!cr.white;white()};
$('cCancel').onclick=()=>{cr=null;$('crop').hidden=true};
$('cOk').onclick=async()=>{const{p,file,rot,quad,white:w,c}=cr;$('cOk').disabled=true;$('cOk').textContent='处理中…';await new Promise(r=>setTimeout(r,30));
  try{Object.assign(p,{file,rot,quad,white:w});await render(p,c);drawPages();$('crop').hidden=true;cr=null}catch(e){toast(why(e))}
  $('cOk').disabled=false;$('cOk').textContent='完成'};
new ResizeObserver(fit).observe($('stage'));

/* ---------- 演奏 ---------- */
let pl=null,wake=null,hideT;
const two=()=>pref.get('two','1')==='1';
/* list 可以是一首，也可以是整个歌单；歌单里的页面接成一长串，翻完一首直接到下一首 */
function spreads(){
  const P=pl.pages,wide=two()&&innerWidth>innerHeight,out=[];
  /* 双页：同一首的下一页，或只有一页的下一首，才放在右边，免得一首歌被拆到两面 */
  for(let i=0;i<P.length;){const a=P[i],b=P[i+1];out.push(wide&&b&&(b.n===a.n||b.s.pages.length===1)?[i,i+1]:[i]);i+=out[out.length-1].length}
  return out}
function play(list,name){
  list=list.filter(s=>s.pages?.length);if(!list.length)return toast('没有可以弹的页面');
  const pages=list.flatMap((s,n)=>s.pages.map((p,j)=>({s,n,j,id:p.id,img:el('img',{alt:`${s.title} 第 ${j+1} 页`,draggable:false})})));
  const me=pl={list,name,pages,i:0};$('sheets').replaceChildren(...shade,...pages.map(p=>p.img),fold,...inkCv);inkLoad(me);
  pages.forEach(p=>store.bytes(p.id).then(b=>{if(pl===me){p.img.onload=()=>pl===me&&paint();p.img.src=URL.createObjectURL(b)}},()=>pl===me&&toast(`《${p.s.title}》第 ${p.j+1} 页打不开，请从备份恢复`,true)));
  const go=(i,n,t,l)=>el('button',{ariaLabel:l,onclick:()=>{pl.i=i;zoomTo(1);show();tools(true)}},el('span',{className:'n',textContent:n}),...(t?[el('span',{className:'lb',textContent:t})]:[]));
  $('jump').replaceChildren(...(name?list.map((s,n)=>go(pages.findIndex(p=>p.n===n),n+1,s.title||'未命名',`跳到第 ${n+1} 首 ${s.title}`)):pages.map((_,i)=>go(i,i+1,'',`跳到第 ${i+1} 页`))));
  $('jump').hidden=$('jump').children.length<2;$('play').hidden=false;$('lib').inert=true;bar('#1B1918');show();tools(true);recLoad();
  if(!standalone&&pref.get('full','0')==='1')full(true);awake()}
/* 只要 App 开着就不熄屏；有些浏览器要先点一下屏幕才允许，切走再回来要重新申请 */
let waking=false;
const wantLamp=()=>pref.get('lamp','1')==='1';
const lamp=touched=>{const on=!!wake&&!wake.released;$('lamp').setAttribute('aria-pressed',on);lab($('lamp'),!on&&touched&&wantLamp()?'屏幕常亮：这里开不了':'屏幕常亮')};
$('lamp').onclick=()=>{if($('lamp').getAttribute('aria-pressed')==='true'){pref.set('lamp','0');wake?.release().catch(()=>{});wake=null;lamp()}else{pref.set('lamp','1');awake(true)}};
async function awake(touched){
  if(!wantLamp()||document.hidden||waking||(wake&&!wake.released))return;waking=true;
  try{wake=await navigator.wakeLock.request('screen');wake.addEventListener('release',()=>lamp())}catch{wake=null}
  waking=false;lamp(touched===true)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)awake()});
document.addEventListener('click',()=>awake(true),true);
function show(){
  const P=pl.pages,c=spreads().find(x=>x.includes(pl.i)),pair=c.length>1,a=P[c[0]],z=P[c[c.length-1]];pl.i=c[0];
  P.forEach(({img:m},j)=>{const right=pair&&j===c[1],d=j-pl.i;
    m.classList.toggle('on',c.includes(j));m.style.display=Math.abs(d)<=3?'':'none';
    m.style.width=pair?'50%':'100%';m.style.left=right?'50%':'0';m.style.objectPosition=pair?(right?'left':'right'):'center';
    if(m.src&&!c.includes(j)&&d>-3&&d<4)m.decode?.().catch(()=>{})});
  const span=(x,y)=>x===y?x+1:`${x+1}–${y+1}`;
  $('pTitle').replaceChildren(a.s.title,...(a.n===z.n?[]:[el('i',{textContent:' ｜ '}),z.s.title]));
  $('num').textContent=pl.name?`第 ${span(a.n,z.n)} / ${pl.list.length} 首`+(a.n===z.n&&a.s.pages.length>1?`，${span(a.j,z.j)} / ${a.s.pages.length} 页`:''):`${span(c[0],c[c.length-1])} / ${P.length}`;
  [...$('jump').children].forEach((b,j)=>{const on=pl.name?j>=a.n&&j<=z.n:c.includes(j);b.setAttribute('aria-pressed',on);b.classList.toggle('next',j===(pl.name?z.n:c[c.length-1])+1);if(on)b.scrollIntoView({block:'nearest',inline:'nearest'})});
  recBtns();$('pTwo').setAttribute('aria-pressed',two());const st=staffOn();$('pMusic').hidden=$('iMusic').hidden=!st;
  /* 五线谱还没有音符时，画面上一直有个大按钮；有了音符就收进工具栏，不挡着谱 */
  $('staffGo').hidden=!st||ink||!!scores.find(s=>s.id===st.s.id)?.music?.items.length;paint()}
function turn(d){tools(false);const S=spreads(),t=S.findIndex(x=>x.includes(pl.i))+d;
  if(t>=S.length)return toast(pl.name?'歌单弹完了':'已经是最后一页');if(t<0)return toast('已经是第一页');pl.i=S[t][0];zoomTo(1);show()}
/* 谱面一直是最大的：工具栏从上面滑下来盖住一小部分，5 秒没碰就滑上去。只有写笔记时谱面才让到笔记栏下面，不然最上面写不到 */
let toolsOn=false;
function tools(on){clearTimeout(hideT);toolsOn=on;$('tools').classList.toggle('up',!on);$('tools').inert=!on;lay();const hide=()=>{if(cur||pinch||pan)hideT=setTimeout(hide,800);else tools(false)};if(on)hideT=setTimeout(hide,5000)}
function lay(){
  const b=$('sheets'),was=b.offsetTop,t=ink?$('inkbar').offsetHeight:$('edge').offsetHeight;if(t===was)return;
  b.style.top=t+'px';if(zm.z>1)zoomTo(zm.z,zm.x,zm.y+was-t);if(pl)paint()}
/* 在工具栏上往上滑，马上收起来；滑的时候碰到的按钮不算点 */
let slide=null,slidAt=0;
$('tools').addEventListener('pointerdown',e=>{if(!toolsOn||!e.isPrimary)return;tools(true);slide={id:e.pointerId,x:e.clientX,y:e.clientY}});
$('tools').addEventListener('pointermove',e=>{if(slide?.id!==e.pointerId)return;const dx=e.clientX-slide.x,dy=e.clientY-slide.y;if(dy<-18&&-dy>Math.abs(dx)){slide=null;slidAt=Date.now();tools(false)}});
for(const n of['pointerup','pointercancel'])addEventListener(n,()=>slide=null);
$('tools').addEventListener('click',e=>{if(Date.now()-slidAt<500){e.preventDefault();e.stopPropagation()}},true);
/* 最上面那条纯色也算“最上面”，点它一样叫出工具栏 */
if(navigator.standalone===true)document.documentElement.classList.add('cap');
$('edge').onclick=()=>{if(pl&&!ink&&!count)tools(!toolsOn)};
const bar=c=>{document.querySelector('meta[name=theme-color]').content=c;$('edge').style.backgroundColor=c};
const fsEl=()=>document.fullscreenElement||document.webkitFullscreenElement;
async function full(on){const p=document.documentElement;try{await(on?(p.requestFullscreen||p.webkitRequestFullscreen).call(p):(document.exitFullscreen||document.webkitExitFullscreen).call(document));return true}catch{return false}}
function stop(){noCount();if(R)stopRec();stopSound();lastHeard=null;const back=pl?.back;inkMode(false);zoomTo(1);fingers.clear();pinch=pan=null;cur=null;due();pl?.pages.forEach(({img:m})=>m.src&&URL.revokeObjectURL(m.src));pl=null;$('play').hidden=true;bar('#F5F2EE');$('lib').inert=!!gr;$('sheets').replaceChildren();clearTimeout(hideT);if(fsEl())full(false);back?.()}
$('pBack').onclick=$('home').onclick=stop;$('pFull').hidden=standalone;
$('pTwo').onclick=()=>{pref.set('two',two()?'0':'1');show();tools(true)};
$('pFull').onclick=async()=>{const on=!fsEl();if(await full(on))pref.set('full',on?'1':'0');else toast('这里不能全屏');tools(true)};
$('pPdf').onclick=()=>pdf(pl.pages[pl.i].s,$('pPdf'));
/* 放大：整个谱面一起放大和移动，笔记的位置仍按页面宽度算，所以放大时写的字缩回去还在原处 */
let zm={z:1,x:0,y:0},pinch=null,pan=null,penAt=0,zoomT;const fingers=new Map();
function zoomTo(z,x=0,y=0){
  const b=$('sheets'),w=b.offsetWidth,h=b.offsetHeight;z=Math.min(4,z);if(z<1.05)z=1;const was=zm.z;
  zm={z,x:Math.min(0,Math.max(w-w*z,x)),y:Math.min(0,Math.max(h-h*z,y))};b.style.transform=z===1?'':`translate(${zm.x}px,${zm.y}px) scale(${z})`;
  for(const i of['pZoom','iZoom']){lab($(i),z===1?'放大':'还原');$(i).setAttribute('aria-pressed',z>1)}
  /* 停下来以后再把笔记画清楚一点 */
  if(z!==was){clearTimeout(zoomT);zoomT=setTimeout(()=>pl&&paint(),120)}}
/* 以画面上某一点为中心，放大到 z 倍；q 是手势开始时的样子 */
const zoomAt=(z,cx,cy,q=zm,ox=cx,oy=cy)=>{const t=$('sheets').offsetTop;z=Math.min(4,Math.max(1,z));zoomTo(z,cx-(ox-q.x)/q.z*z,cy-t-(oy-t-q.y)/q.z*z)};
const mid=()=>{const[a,b]=[...fingers.values()];return{x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,d:Math.hypot(a[0]-b[0],a[1]-b[1])}};
$('pZoom').onclick=$('iZoom').onclick=()=>{const c=spreads().find(x=>x.includes(pl.i));if(zm.z>1)zoomTo(1);else{zoomTo(2,c.length>1?0:-$('sheets').offsetWidth/2,0);toast(touch?'用两根手指可以放大、缩小和移动':'用滚轮移动，按住 Ctrl 滚动可以缩放')}if(!ink)tools(true)};
$('play').addEventListener('wheel',e=>{if(!pl||e.target.closest('.tools,#inkbar'))return;e.preventDefault();if(e.ctrlKey)zoomAt(zm.z*Math.exp(-e.deltaY/300),e.clientX,e.clientY);else if(zm.z>1)zoomTo(zm.z,zm.x-(e.shiftKey?e.deltaY:e.deltaX),zm.y-(e.shiftKey?0:e.deltaY))},{passive:false});
let down=null;
$('play').addEventListener('pointerdown',e=>{if(e.target.closest('.tools,#home,#inkbar,#staffGo,#paperGo,#recPill')||!pl)return;
  const pen=e.pointerType==='pen',hand=e.pointerType==='touch';
  if(pen){penSeen();fingers.clear();pinch=pan=null;penAt=Date.now()}
  /* 笔正在写或刚写完时碰到的多半是手掌，不当作手势 */
  if(hand&&ink&&(cur?.pen||Date.now()-penAt<400))return;
  if(hand){fingers.set(e.pointerId,[e.clientX,e.clientY]);try{$('play').setPointerCapture(e.pointerId)}catch{}
    if(fingers.size===2){if(cur)inkUp(e,true);down=pan=null;pinch={...mid(),q:{...zm},on:false};return}
    if(fingers.size>2)return}
  if(zm.z>1&&(hand?!(ink&&finger):!ink&&e.pointerType==='mouse'))pan={id:e.pointerId,x:e.clientX,y:e.clientY,q:{...zm},on:false};
  if(cur){if(!pen||e.pointerId===cur.id)return;inkUp(e,true)}
  if((ink?pen||e.pointerType==='mouse'||finger:pen)&&inkDown(e)){e.preventDefault();down=null;if(!ink)down=[e.clientX,e.clientY];return}
  if(ink||!e.isPrimary)return;down=[e.clientX,e.clientY]});
$('play').addEventListener('pointermove',e=>{
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pinch){if(fingers.size!==2||!fingers.has(e.pointerId))return;const m=mid();if(!pinch.on&&Math.abs(m.d-pinch.d)<12&&Math.hypot(m.x-pinch.x,m.y-pinch.y)<12)return;pinch.on=true;return zoomAt(pinch.q.z*m.d/Math.max(1,pinch.d),m.x,m.y,pinch.q,pinch.x,pinch.y)}
  if(pan?.id===e.pointerId){const dx=e.clientX-pan.x,dy=e.clientY-pan.y;if(pan.on||Math.hypot(dx,dy)>10){pan.on=true;down=null;zoomTo(pan.q.z,pan.q.x+dx,pan.q.y+dy)}return}
  inkMove(e)});
/* 手指离开：两指手势里剩下的那根不再算点按 */
const lift=e=>{fingers.delete(e.pointerId);if(e.pointerType==='pen')penAt=Date.now();if(pinch){if(fingers.size<2){pinch=null;fingers.clear()}return true}if(pan?.id===e.pointerId){const on=pan.on;pan=null;return on}return false};
$('play').addEventListener('pointercancel',e=>{down=null;lift(e);if(cur?.id===e.pointerId)inkUp(e,true)});
$('play').addEventListener('pointerup',e=>{if(lift(e)){down=null;return}if(cur){if(cur.id!==e.pointerId)return;if(inkUp(e)){down=null;return}}
  if(!down||!pl||!e.isPrimary)return;const dx=e.clientX-down[0],dy=e.clientY-down[1];down=null;
  if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))return turn(dx<0?1:-1);
  if(Math.hypot(dx,dy)>45)return;
  if(e.clientY<Math.max(innerHeight*.14,toolsOn?$('tools').offsetHeight+60:0))return tools(!toolsOn);
  turn(e.clientX<innerWidth*.3?-1:1)});
addEventListener('keydown',e=>{if(!pl||mu||document.querySelector('dialog[open]'))return;
  const d={ArrowRight:1,ArrowDown:1,PageDown:1,' ':1,Enter:1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[e.key];
  if((e.key===' '||e.key==='Enter')&&e.target.closest?.('button')&&(toolsOn||e.target.id==='recPill'))return;
  if(d){e.preventDefault();if(!e.repeat)turn(d)}else if(e.key==='Escape')ink?inkMode(false):stop()});
addEventListener('resize',()=>{if(!pl)return;zoomTo(1);lay();show()});

/* ---------- 笔记 ----------
   一笔是 {t:笔或荧光笔, c:颜色, w:粗细, p:[x,y,力度,…]}，长度都以页面宽度为 1，所以横竖屏、双页都对得上 */
const shade=[0,1].map(()=>el('i',{className:'shade'})); // 谱页背后的淡阴影
const fold=el('i',{className:'fold'}); // 双页中间的一道淡折痕，只在左页的纸边
const inkCv=[0,1,2].map(()=>el('canvas'));  // 左页、右页、正在写的这一笔
const TOOLS=[['red','红笔','#d3122e'],['blue','蓝笔','#1450d2'],['black','黑笔','#111'],['mark','荧光笔','#ffd60a'],['rub','橡皮','']];
const notes=new Map();let ink=false,cur=null,undo=[],redo=[],spots=[],raf=0,saving=Promise.resolve();
let tool=pref.get('tool','red'),bold=pref.get('bold','0')==='1',finger=pref.get('finger','0')==='1';
const toolBtns=TOOLS.map(([k,name,c])=>{const b=el('button',{onclick:()=>{tool=k;pref.set('tool',k);inkBar()}});b.setAttribute('aria-label',name);
  if(c){const i=el('i');i.style.background=c;if(k==='mark')i.style.borderRadius='4px';b.append(i)}else b.textContent=name;$('iTools').append(b);return b});
const strokesOf=id=>notes.get(id)||[];
async function inkLoad(me){undo=[];redo=[];
  for(const id of new Set(me.pages.map(p=>p.id)))if(!notes.has(id))try{const s=await store.note(id);if(!notes.has(id))notes.set(id,s||[])}catch{if(pl===me)toast('笔记没有载入，请重新打开这首')}
  if(pl===me)paint()}
function drawStroke(x,s,W){
  const p=s.p,n=p.length/3,X=i=>p[i*3]*W,Y=i=>p[i*3+1]*W,wide=i=>s.w*W*(s.t==='mark'?1:.55+.9*p[i*3+2]);
  x.lineCap=x.lineJoin='round';x.strokeStyle=x.fillStyle=s.c;x.globalAlpha=s.t==='mark'?.38:1;
  if(n===1){x.beginPath();x.arc(X(0),Y(0),wide(0)/2,0,7);x.fill()}
  else if(s.t==='mark'){x.lineWidth=wide(0);x.beginPath();x.moveTo(X(0),Y(0));for(let i=1;i<n-1;i++)x.quadraticCurveTo(X(i),Y(i),(X(i)+X(i+1))/2,(Y(i)+Y(i+1))/2);x.lineTo(X(n-1),Y(n-1));x.stroke()}
  else{let a=X(0),b=Y(0);for(let i=1;i<n;i++){const c=i<n-1?(X(i)+X(i+1))/2:X(i),d=i<n-1?(Y(i)+Y(i+1))/2:Y(i);x.lineWidth=wide(i);x.beginPath();x.moveTo(a,b);x.quadraticCurveTo(X(i),Y(i),c,d);x.stroke();a=c;b=d}}
  x.globalAlpha=1}
/* 图片在画面上真正的位置，去掉上下或左右的黑边 */
function place(m){const w=m.offsetWidth,h=m.offsetHeight,k=Math.min(w/m.naturalWidth,h/m.naturalHeight),W=m.naturalWidth*k,H=m.naturalHeight*k,o=m.style.objectPosition;
  return{x:m.offsetLeft+(w-W)*(/^left|^0/.test(o)?0:/^right|^100/.test(o)?1:.5),y:m.offsetTop+(h-H)/2,W,H}}
function fitCv(c,r){const o=devicePixelRatio||1,d=Math.max(o,Math.min(o*zm.z,Math.sqrt(8e6/(r.W*r.H)))),w=Math.round(r.W*d),h=Math.round(r.H*d);if(c.width!==w||c.height!==h){c.width=w;c.height=h}else c.getContext('2d').clearRect(0,0,w,h);
  Object.assign(c.style,{left:r.x+'px',top:r.y+'px',width:r.W+'px',height:r.H+'px',display:'block'})}
function paint(){
  if(!pl)return;const c=spreads().find(x=>x.includes(pl.i));spots=[];[...inkCv,...shade,fold].forEach(x=>x.style.display='none');
  c.forEach((j,k)=>{const p=pl.pages[j];if(!p.img.naturalWidth)return;const r=place(p.img);spots.push({...r,p});fitCv(inkCv[k],r);Object.assign(shade[k].style,{left:r.x+'px',top:r.y+'px',width:r.W+'px',height:r.H+'px',display:'block'});const x=inkCv[k].getContext('2d');for(const s of strokesOf(p.id))drawStroke(x,s,inkCv[k].width)});
  if(spots.length>1){const r=spots[0],w=r.W*.035;Object.assign(fold.style,{left:r.x+r.W-w+'px',top:r.y+'px',width:w+'px',height:r.H+'px',display:'block'})}
  /* 空白纸还没有写字时，画面上一直有个大按钮 */
  const q=c.map(j=>pl.pages[j]).find(p=>isPaper(p.s));$('paperGo').hidden=ink||!q||!notes.has(q.id)||!!strokesOf(q.id).length;$('paperGo').classList.toggle('low',!$('staffGo').hidden);
  if(cur?.s)live();inkBar()}
function live(){raf=0;const c=inkCv[2];if(!cur?.s){c.style.display='none';return}const spot=spots.find(s=>s.p===cur.spot.p);if(!spot)return;fitCv(c,spot);drawStroke(c.getContext('2d'),cur.s,c.width)}
function inkBar(){
  toolBtns.forEach((b,i)=>b.setAttribute('aria-pressed',TOOLS[i][0]===tool));$('iBold').textContent=bold?'粗':'细';
  $('iUndo').disabled=!undo.length;$('iRedo').disabled=!redo.length;$('iFinger').hidden=!touch;$('iFinger').setAttribute('aria-pressed',finger);
  $('iClear').disabled=!spots.some(s=>strokesOf(s.p.id).length)}
function inkMode(on){
  if(ink===on)return;if(!on){zoomTo(1);if(loose)loose=finger=false}ink=on;$('inkbar').hidden=!on;$('play').classList.toggle('ink',on);if(on)tools(false);
  lay();if(pl)show()}
/* 改一页的笔记：旧的整份留着，撤销时放回去 */
function setNote(p,after,log=true){
  const before=strokesOf(p.id);if(log){undo.push([{p,before,after}]);if(undo.length>100)undo.shift();redo=[]}
  notes.set(p.id,after);saving=saving.then(()=>store.saveNote(p.id,after,p.s.id)).catch(e=>toast('笔记没有存好：'+why(e),true))}
const swap=(from,to,k)=>{const a=from.pop();if(!a)return;to.push(a);for(const x of a)setNote(x.p,x[k],false);pl.i=pl.pages.indexOf(a[0].p)<0?pl.i:pl.pages.indexOf(a[0].p);show()};
const at=(e,s)=>{const b=$('sheets').getBoundingClientRect();return[((e.clientX-b.left)/zm.z-s.x)/s.W,((e.clientY-b.top)/zm.z-s.y)/s.W]};
const r4=v=>Math.round(v*1e4)/1e4;
function rub(e){const[x,y]=at(e,cur.spot),near=s=>{const p=s.p,R=.012/zm.z+s.w/2;for(let i=0;i<p.length;i+=3){const a=p[i],b=p[i+1],j=i+3<p.length?i+3:i,c=p[j]-a,d=p[j+1]-b,L=c*c+d*d,t=L?Math.max(0,Math.min(1,((x-a)*c+(y-b)*d)/L)):0;if(Math.hypot(x-a-t*c,y-b-t*d)<R)return true}return false};
  const id=cur.spot.p.id,now=strokesOf(id),left=now.filter(s=>!near(s));if(left.length!==now.length){notes.set(id,left);paint()}}
function inkDown(e){
  const b=$('sheets').getBoundingClientRect(),X=(e.clientX-b.left)/zm.z,Y=(e.clientY-b.top)/zm.z,spot=spots.find(s=>X>=s.x&&X<=s.x+s.W&&Y>=s.y&&Y<=s.y+s.H);if(!spot||!notes.has(spot.p.id))return false;
  cur={id:e.pointerId,pen:e.pointerType==='pen',spot,from:[e.clientX,e.clientY],far:0,before:strokesOf(spot.p.id)};try{$('play').setPointerCapture(e.pointerId)}catch{}
  if(tool==='rub'){if(ink)rub(e);return true}
  const T=TOOLS.find(t=>t[0]===tool)||TOOLS[0],m=T[0]==='mark';cur.s={t:m?'mark':'pen',c:T[2],w:m?(bold?.035:.02):(bold?.006:.003),p:[]};inkAdd(e);return true}
function inkAdd(e){const[x,y]=at(e,cur.spot),p=cur.s.p,n=p.length;if(n&&Math.hypot(x-p[n-3],y-p[n-2])<.0008/zm.z)return;p.push(r4(x),r4(y),r4(e.pointerType==='pen'?e.pressure:.5));raf||=requestAnimationFrame(live)}
function inkMove(e){if(e.pointerId!==cur?.id)return;cur.far=Math.max(cur.far,Math.hypot(e.clientX-cur.from[0],e.clientY-cur.from[1]));
  const all=e.getCoalescedEvents?.();for(const x of all?.length?all:[e])cur.s?inkAdd(x):(ink||cur.far>8)&&rub(x)}
/* 返回 true 表示这一下算写字；没进笔记时，笔轻点一下仍然是翻页 */
function inkUp(e,cancel){
  const c=cur;cur=null;live();if(!pl)return true;const p=c.spot.p;
  if(!ink&&c.far<=8&&!cancel)return false;
  if(cancel){notes.set(p.id,c.before);paint();return true}
  if(c.s)setNote(p,[...strokesOf(p.id),c.s]);else{const a=strokesOf(p.id);if(a!==c.before){notes.set(p.id,c.before);setNote(p,a)}}
  if(!ink)inkMode(true);else paint();return true}
$('pInk').onclick=()=>inkMode(true);$('iDone').onclick=()=>{inkMode(false);if(pl?.back)stop()};
/* 空白纸上写字。这台设备还没有用过笔时，先让手指也能写；笔一碰到屏幕就改回只认笔，免得手掌留下痕迹 */
let loose=false;
const penSeen=()=>{if(pref.get('pen','0')!=='1')pref.set('pen','1');if(loose){loose=finger=false;inkBar()}};
const isPaper=s=>!!s&&!s.music&&s.pages?.length===1&&s.pages[0].w===Music.W&&s.pages[0].h===Music.H&&/和弦/.test(s.tags||'');
function write(){if(touch&&!finger&&pref.get('pen','0')!=='1')loose=finger=true;inkMode(true);toast(finger?'直接在纸上写，用笔或手指都可以。写完点“完成”':'直接在纸上写。写完点“完成”')}
$('paperGo').onclick=write;
/* 从编歌单进来写：写完回到编歌单，原来开着预览就回到预览 */
function writeOn(s,from){const add=from?.add;if(from)closePeek();$('group').inert=true;play([s]);
  pl.back=async()=>{$('group').inert=false;await saving;if(!gr)return;drawItems();if(from)openPeek(scores.find(x=>x.id===s.id)||s,add)};write()}
$('iBold').onclick=()=>{bold=!bold;pref.set('bold',bold?'1':'0');inkBar()};
$('iFinger').onclick=()=>{loose=false;finger=!finger;pref.set('finger',finger?'1':'0');inkBar()};
$('iUndo').onclick=()=>swap(undo,redo,'before');$('iRedo').onclick=()=>swap(redo,undo,'after');
$('iPrev').onclick=()=>turn(-1);$('iNext').onclick=()=>turn(1);
$('iClear').onclick=async()=>{const l=[...new Map(spots.filter(s=>strokesOf(s.p.id).length).map(s=>[s.p.id,s.p])).values()];if(!l.length||!await ask(l.length>1?'清空这两页的笔记？可以用 ↶ 撤销。':'清空这一页的笔记？可以用 ↶ 撤销。','清空')||!pl)return;
  const a=l.map(p=>({p,before:strokesOf(p.id),after:[]}));l.forEach(p=>setNote(p,[],false));undo.push(a);redo=[];paint()};
/* 导出 PDF 时把笔记印上去 */
async function inked(id){const b=await store.bytes(id),s=await store.note(id);if(!s?.length)return b;const c=await loadCanvas(b),x=c.getContext('2d');x.setTransform(1,0,0,1,0,0);for(const k of s)drawStroke(x,k,c.width);return blobOf(c,.92)}

/* ---------- 点音符：在空白五线谱上点出印刷体的谱 ---------- */
let mu=null; // {sid,page,m:谱面,undo,redo,sel,was}
const fifths=k=>{const p=pc(k);if(p<0)return 0;return[0,-5,2,-3,4,-1,6,1,-4,3,-2,5][(p+(/m$/.test(k)?3:0))%12]};
const tonic=v=>['C♭','G♭','D♭','A♭','E♭','B♭','F','C','G','D','A','E','B','F♯','C♯','G♯','D♯','A♯'][v+7];
const KEYS=[0,1,2,3,4,5,6,7,-1,-2,-3,-4,-5,-6,-7].map(v=>[v,tonic(v)+' 大调'+(v?`（${Math.abs(v)}${v>0?'♯':'♭'}）`:'')]);
$('mKey').append(...KEYS.map(([value,textContent])=>el('option',{value,textContent})));$('nKey').append(...KEYS.map(([value,textContent])=>el('option',{value,textContent})));
/* 哪一页能点音符：新加的五线谱有记号；1.6 版加的没有，点进去时再核对图片是不是空白五线谱 */
const staffId=s=>s?.music?s.music.page:s?.pages?.length===1&&s.pages[0].w===Music.W&&s.pages[0].h===Music.H&&/过门/.test(s.tags||'')?s.pages[0].id:null;
const staffOn=()=>pl&&spreads().find(x=>x.includes(pl.i)).map(i=>pl.pages[i]).find(p=>staffId(scores.find(s=>s.id===p.s.id))===p.id);
async function isBlank(id){
  const c=await loadCanvas(await store.bytes(id)),d=newCanvas(Music.W,Music.H);if(c.width!==d.width||c.height!==d.height)return false;Music.draw(d.getContext('2d'),Music.blank(0,1));
  const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data,b=d.getContext('2d').getImageData(0,0,c.width,c.height).data;let bad=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])>120)bad++;return bad<200}
let mode='n',dur=4,mAcc='',mDot=false,wide=pref.get('mzoom','1')==='1',ghost=true;
const DUR=[[1,'全音符'],[2,'二分'],[4,'四分'],[8,'八分'],[16,'十六分']],mBtns=[];
const tool2=(box,t,on,f)=>{const b=el('button',{textContent:t,onclick:()=>{f();muBar()}});mBtns.push([b,on]);$(box).append(b);return b};
DUR.forEach(([d,t])=>tool2('mDur',t,()=>dur===d&&(mode==='n'||mode==='r'),()=>{dur=d;if(mode!=='r')mode='n'}));
tool2('mDur','休止',()=>mode==='r',()=>mode=mode==='r'?'n':'r');tool2('mDur','附点',()=>mDot,()=>mDot=!mDot);
[['#','♯','升'],['b','♭','降'],['n','♮','还原']].forEach(([a,t,l])=>tool2('mDur',t,()=>mAcc===a,()=>{mAcc=mAcc===a?'':a;mode='n'}).setAttribute('aria-label',l));
[['bar','小节线'],['end','终止线'],['key','中途转调'],['txt','和弦／文字'],['lyr','歌词']].forEach(([k,t])=>tool2('mMore',t,()=>mode===k,()=>mode=mode===k?'n':k));
const snap=()=>JSON.stringify(mu.m),draftKey=()=>'music-'+mu.page;
/* 从演奏画面或编歌单的预览都能进来 */
async function openMusic(sid,page){
  const s=scores.find(x=>x.id===sid);if(!s)return;inkMode(false);
  let m=Music.clean(s.music);
  if(!m){try{if(!await isBlank(page))return toast('这一页不是空白五线谱，不能点音符');if(!notes.has(page))notes.set(page,await store.note(page)||[])}catch(e){return toast(why(e))}if(!pl&&!gr)return;m=Music.blank(0,strokesOf(page).length?1:2)}
  else if(!notes.has(page))try{notes.set(page,await store.note(page)||[])}catch{}
  mu={sid,page,m,undo:[],redo:[],sel:null};mu.was=snap();
  let old=null;try{old=Music.clean(JSON.parse(pref.get(draftKey(),'null')))}catch{}
  if(old&&JSON.stringify(old)!==mu.was){mu.m=old;toast('接着上次还没存好的')}
  mode='n';dur=4;mAcc='';mDot=false;$('mTitle').textContent=s.title||'未命名';$('music').hidden=false;$('play').inert=$('peek').inert=$('group').inert=true;tools(false);
  /* 手写的草稿淡淡地垫着，照着点 */
  const g=$('mGhost').getContext('2d');g.clearRect(0,0,Music.W,Music.H);const l=strokesOf(page);l.forEach(k=>drawStroke(g,k,Music.W));$('mDraft').hidden=!l.length;ghost=true;
  muDraw();$('mBox').scrollLeft=0;$('mBox').scrollTop=$('mPaper').offsetWidth*.04}
const closeMusic=()=>{pref.set(draftKey(),'null');mu=null;$('music').hidden=true;$('play').inert=$('peek').inert=false;$('group').inert=!!pk};
/* 细致的样式放大来点，所以画得更密一些才清楚 */
function muDraw(){const c=$('mCv'),k=mu.m.v===2?1.5:1,w=Music.W*k;if(c.width!==w){c.width=w;c.height=Music.H*k}const x=c.getContext('2d');x.setTransform(k,0,0,k,0,0);Music.draw(x,mu.m,{sel:mu.sel,all:true});muBar()}
function muBar(){
  mBtns.forEach(([b,on])=>b.setAttribute('aria-pressed',on()));$('mUndo').disabled=!mu.undo.length;$('mRedo').disabled=!mu.redo.length;
  const k=mu.sel?.k;for(const i of['mUp','mDown'])$(i).disabled=k!=='n';$('mSharp').disabled=$('mTie').disabled=k!=='n';$('mLeft').disabled=$('mRight').disabled=$('mDel').disabled=!k;$('mTie').setAttribute('aria-pressed',!!mu.sel?.t);
  $('mStyle').value=mu.m.style;$('mKey').value=mu.m.key;$('mTime').value=mu.m.time;$('nKey').hidden=mode!=='key';
  $('mWide').textContent=wide?'看整行':'放大';$('mPaper').style.width=wide?Music.W*(mu.m.v===2?1.35:.9)+'px':'100%';$('mNew').hidden=mu.m.v===2;$('mGhost').hidden=!ghost;$('mDraft').setAttribute('aria-pressed',ghost);
  $('mHint').textContent=k?'蓝色的是选中的，可以用下面的键改；点别的位置继续加。':mode==='n'?'点五线谱放一个音；同一格再点别的高低就是和弦。点已有的音会选中它。':mode==='r'?'点一下放休止符。':mode==='key'?'选好要转的调，再点放在哪里。':mode==='txt'?'点一下位置，再输入和弦名或文字。':mode==='lyr'?'点一个音，再打歌词。可以一次打一句，会一个音放一个字。点已有的歌词可以改。':'点一下放在哪里。'}
/* 每次改动前整份记下来，撤销时放回去；还没按完成的也先存在设备里 */
function change(f){const b=snap();f();if(snap()!==b){mu.undo.push(b);if(mu.undo.length>200)mu.undo.shift();mu.redo=[];pref.set(draftKey(),snap())}muDraw()}
const back=(from,to)=>{if(!from.length)return;to.push(snap());mu.m=JSON.parse(from.pop());mu.sel=null;pref.set(draftKey(),snap());muDraw()};
const add=i=>{mu.m.items.push(i);mu.sel=i};
let word=null;$('word').onclose=()=>{word?.(null);word=null};$('wordNo').onclick=()=>$('word').close();$('wordForm').onsubmit=e=>{e.preventDefault();const f=word;word=null;f?.($('wordIn').value.trim());$('word').close()};
const askWord=(v,lyr)=>new Promise(r=>{$('wordMsg').textContent=lyr?'歌词。一次可以打一句，一个音放一个字；_ 是空一个音；英文音节用 - 分开':'和弦名或文字，如 G7、Am、渐慢';$('wordIn').value=v;word=r;$('word').showModal();$('wordIn').focus()});
/* 不用 click：笔尖稍微一滑，iPad 就当成拖动画面，click 不会来。笔一律算点音符，手指滑动才是移动谱面 */
let tapAt=null,tapPen=0;
$('mCv').addEventListener('touchstart',e=>{if([...e.changedTouches].some(t=>t.touchType==='stylus'))e.preventDefault()},{passive:false});
$('mCv').onpointerdown=e=>{const pen=e.pointerType==='pen';if(pen)tapPen=Date.now();
  /* 笔刚用过时碰到的手指多半是手掌 */
  if(!pen&&(tapAt?.pen||e.pointerType==='touch'&&Date.now()-tapPen<500))return;
  if(e.button)return;tapAt=tapAt&&!pen?null:{id:e.pointerId,pen,x:e.clientX,y:e.clientY,t:Date.now(),top:$('mBox').scrollTop,left:$('mBox').scrollLeft}};
const tapEnd=(e,cancel)=>{const d=tapAt;if(d?.id!==e.pointerId)return;tapAt=null;if(d.pen)tapPen=Date.now();
  if(d.pen||!cancel&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<16&&(e.pointerType!=='touch'||Date.now()-d.t<900))
    putAt({clientX:d.x-$('mBox').scrollLeft+d.left,clientY:d.y-$('mBox').scrollTop+d.top})};
$('mCv').onpointerup=e=>tapEnd(e);$('mCv').onpointercancel=e=>tapEnd(e,true);
async function putAt(e){
  if(!mu)return;const me=mu,r=$('mCv').getBoundingClientRect(),h=Music.hit(mu.m,(e.clientX-r.left)/r.width*Music.W,(e.clientY-r.top)/r.height*Music.H),I=mu.m.items,{s,y}=h;let c=h.c;
  if(mode==='n'||mode==='r')c=Math.min(c,Music.N-1);
  const here=k=>I.find(i=>i.k===k&&i.c===c&&(i.s??i.y)===(k==='bar'||k==='key'?y:s)),pick=i=>{mu.sel=i;muDraw()},bar=here('bar'),inCol=I.some(i=>(i.k==='n'||i.k==='r')&&i.c===c&&Math.floor(i.s/(mu.m.style==='piano'?2:1))===y);
  if(mode==='n'||mode==='r'){
    if(bar)return pick(bar);
    const all=I.filter(i=>i.k==='n'&&i.s===s&&i.c===c),same=mode==='n'?all.find(i=>i.p===h.p):here('r')||all[0];if(same)return pick(same);
    return change(()=>{mu.m.items=I.filter(i=>!(i.k==='r'&&i.s===s&&i.c===c));const o=all[0]||{d:dur,dot:mDot};add(mode==='n'?{k:'n',s,c,p:h.p,d:o.d,dot:o.dot,a:mAcc,t:!!all[0]?.t}:{k:'r',s,c,d:dur,dot:mDot});mAcc='';mDot=false})}
  if(mode==='bar'||mode==='end'){if(bar)return pick(bar);if(inCol)return toast('这里已经有音符，请点它旁边');return change(()=>add({k:'bar',y,c,end:mode==='end'}))}
  if(mode==='key')return change(()=>{mu.m.items=I.filter(i=>i!==here('key'));add({k:'key',y,c,v:+$('nKey').value})});
  if(mode==='lyr')return sing(s,c);
  const old=here('txt'),t=await askWord(old?.t||'');if(mu!==me||t===null)return;
  change(()=>{mu.m.items=mu.m.items.filter(i=>i!==old);mu.sel=null;if(t)add({k:'txt',s,c,t:t.slice(0,60)})})}
/* 歌词跟着音走：从点的那个音开始，一个音一份；连音线后面同样高低的音不占字 */
async function sing(s,c){
  const me=mu,ns=[...new Set(me.m.items.filter(i=>i.k==='n'&&i.s===s).map(i=>i.c))].sort((a,b)=>a-b),near=ns.reduce((a,b)=>Math.abs(b-c)<Math.abs(a-c)?b:a,99);if(Math.abs(near-c)>1)return toast('请点在音符上，或音符的下面');
  const old=me.m.items.find(i=>i.k==='lyr'&&i.s===s&&i.c===near),t=await askWord(old?.t||'',true);if(mu!==me||t===null)return;
  const rows=[],P=me.m.style==='piano'?2:1;for(let r=s;r<8;r+=P){const at=c=>me.m.items.filter(i=>i.k==='n'&&i.s===r&&i.c===c),cs=[...new Set(me.m.items.filter(i=>i.k==='n'&&i.s===r).map(i=>i.c))].sort((a,b)=>a-b);
    cs.forEach((k,j)=>{if(r===s&&k<near)return;const held=j&&!(r===s&&k===near)&&at(cs[j-1]).some(a=>a.t&&at(k).some(b=>b.p===a.p));if(!held)rows.push([r,k])})}
  const w=Music.syllables(t),put=w.length?w.slice(0,rows.length):[''];
  change(()=>{mu.sel=null;put.forEach((t,j)=>{const[r,k]=rows[j];mu.m.items=mu.m.items.filter(i=>!(i.k==='lyr'&&i.s===r&&i.c===k));if(t&&t!=='_')mu.m.items.push({k:'lyr',s:r,c:k,t:t.slice(0,40)})})});
  if(w.length>rows.length)toast(`音不够，后面 ${w.length-rows.length} 个字没有放进去`)}
const column=i=>i.k==='n'?mu.m.items.filter(x=>x.k==='n'&&x.s===i.s&&x.c===i.c):[i];
const pitch=d=>()=>change(()=>{const i=mu.sel,o=column(i).map(x=>x.p);let p=i.p+d;while(o.includes(p))p+=d;if(p>=-9&&p<=17)i.p=p});
const shift=d=>()=>change(()=>{const i=mu.sel,g=column(i),c=i.c+d,note=i.k==='n'||i.k==='r',P=mu.m.style==='piano'?2:1,Y=x=>x.y??Math.floor(x.s/P);
  if(c<0||c>Music.N-(note?1:0)||mu.m.items.some(x=>!g.includes(x)&&x.c===c&&(note?(x.k==='n'||x.k==='r')&&x.s===i.s||x.k==='bar'&&x.y===Y(i):i.k==='bar'?x.k!=='txt'&&x.k!=='key'&&Y(x)===i.y:x.k===i.k&&(x.s??x.y)===(i.s??i.y))))return toast('那边没有空位');if(i.k==='n')g.push(...mu.m.items.filter(x=>x.k==='lyr'&&x.s===i.s&&x.c===i.c));g.forEach(x=>x.c=c)});
$('mUp').onclick=pitch(-1);$('mDown').onclick=pitch(1);$('mLeft').onclick=shift(-1);$('mRight').onclick=shift(1);
$('mSharp').onclick=()=>change(()=>{const a=['','#','b','n'];mu.sel.a=a[(a.indexOf(mu.sel.a)+1)%4]});
$('mTie').onclick=()=>change(()=>{const v=!mu.sel.t;column(mu.sel).forEach(x=>x.t=v)});
$('mDel').onclick=()=>change(()=>{const d=mu.sel;mu.m.items=mu.m.items.filter(i=>i!==d);if(d.k==='n'&&!mu.m.items.some(i=>i.k==='n'&&i.s===d.s&&i.c===d.c))mu.m.items=mu.m.items.filter(i=>!(i.k==='lyr'&&i.s===d.s&&i.c===d.c));mu.sel=null});
$('mUndo').onclick=()=>back(mu.undo,mu.redo);$('mRedo').onclick=()=>back(mu.redo,mu.undo);
/* 已经有音符或和弦时，先问是整首转还是只改调号；关掉窗口就不改 */
$('mKey').onchange=async()=>{const me=mu,v=+$('mKey').value;if(v===me.m.key)return;if(!me.m.items.some(i=>i.k==='n'||i.k==='txt'))return change(()=>mu.m.key=v);
  const a=await ask(`要把整首转到 ${tonic(v)} 大调吗？音符和和弦会一起变。“只改调号”不会动音符和和弦。`,'整首一起转','只改调号');if(mu!==me)return;if(a===false)return muBar();
  if(!a)return change(()=>mu.m.key=v);const m=Music.transpose(me.m,v);if(!m){muBar();return toast('有的音会太高或太低，不能转到这个调')}
  change(()=>{mu.m=m;mu.sel=null});toast(`已转到 ${tonic(v)} 大调，点“完成”就保存`)};
$('mTime').onchange=()=>change(()=>mu.m.time=$('mTime').value);
/* 单行和大谱表之间换：小节线和转调跟着换到对应的行 */
$('mStyle').onchange=()=>change(()=>{const v=$('mStyle').value,a=mu.m.style==='piano',b=v==='piano';mu.m.style=v;if(a===b)return;mu.sel=null;const seen=new Set();
  mu.m.items=mu.m.items.flatMap(i=>i.y===undefined?[i]:b?[{...i,y:i.y>>1}]:[{...i,y:i.y*2},{...i,y:i.y*2+1}]).filter(i=>{if(i.y===undefined)return true;const k=[i.k,i.y,i.c].join();return!seen.has(k)&&seen.add(k)})});
$('mNew').onclick=async()=>{const me=mu;if(strokesOf(me.page).length&&!await ask('换新样式后，谱线会变窄，这一页手写的笔记可能对不准。要换吗？','换新样式'))return;if(mu===me)change(()=>{mu.m.v=2;mu.m.g=1})};
/* 整首转调 */
$('mShift').onclick=()=>{if(!mu.m.items.some(i=>i.k==='n'||i.k==='txt'))return toast('还没有音符。空白谱直接选调号就可以');
  $('tNow').textContent=`现在是 ${tonic(mu.m.key)} 大调（或 ${tonic(mu.m.key+3)} 小调）。要转到哪个调？`;$('tDir').value='0';
  $('tList').replaceChildren(...[0,-5,2,-3,4,-1,6,1,-4,3,-2,5].map(v=>el('button',{disabled:v===mu.m.key,onclick:()=>{const m=Music.transpose(mu.m,v,+$('tDir').value);if(!m)return toast('有的音会太高或太低，请换“音往哪边移”');
    $('shift').close();change(()=>{mu.m=m;mu.sel=null});toast(`已转到 ${tonic(v)} 大调，点“完成”就保存`)}},el('b',{textContent:tonic(v)}),el('small',{textContent:tonic(v+3)+'m'}))));$('shift').showModal()};
$('tNo').onclick=()=>$('shift').close();
$('mWide').onclick=()=>{wide=!wide;pref.set('mzoom',wide?'1':'0');muBar()};$('mDraft').onclick=()=>{ghost=!ghost;muBar()};
$('mBack').onclick=async()=>{if(snap()!==mu.was&&!await ask('音符还没有保存，要放弃这次的改动吗？','放弃'))return;closeMusic()};
$('mOk').onclick=async()=>{
  const me=mu,s=scores.find(x=>x.id===me.sid);if(!s)return;$('mOk').disabled=true;
  try{const c=newCanvas(Music.W,Music.H);Music.draw(c.getContext('2d'),me.m);const page=await blobOf(c,.92);let cover=null,rec={...s,music:{...me.m,page:me.page}};
    /* 曲目资料里的调跟着变，曲库按调筛选才找得到 */
    const was=JSON.parse(me.was).key,minor=/m$/.test(normKey(s.key));if(was!==me.m.key&&normKey(s.key)&&fifths(normKey(s.key))===was)rec.key=normKey(tonic(me.m.key+(minor?3:0))+(minor?'m':''));
    if(s.pages[0].id===me.page){const t=newCanvas(420,420*Music.H/Music.W),x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(c,0,0,t.width,t.height);cover=await blobOf(t,.8);rec={...rec,cover:crypto.randomUUID(),coverOf:me.page}}
    await store.saveMusic(rec,page,cover);if(cover&&s.cover)store.drop(s.cover).catch(()=>{});
    if(pl)for(const p of pl.pages)if(p.id===me.page){const u=p.img.src;p.img.src=URL.createObjectURL(page);if(u)URL.revokeObjectURL(u)}
    closeMusic();if(pl)show();if(gr){drawItems();drawPick()}if(pk){const a=pk.add;closePeek();openPeek(scores.find(x=>x.id===me.sid),a)}toast('已保存');
    if(strokesOf(me.page).length&&await ask('印刷体的谱做好了。这一页的手写草稿要清掉吗？','清掉','留着')){setNote(pl?.pages.find(x=>x.id===me.page)||{id:me.page,s:{id:me.sid}},[]);if(pl)paint();if(pk){const a=pk.add;await saving;closePeek();openPeek(scores.find(x=>x.id===me.sid),a)}}
  }catch(e){toast('还没有保存好：'+why(e))}finally{$('mOk').disabled=false}};
$('staffGo').onclick=$('pMusic').onclick=$('iMusic').onclick=()=>{const p=staffOn();if(p)openMusic(p.s.id,p.id)};

/* ---------- PDF：每页一张 A4，直接嵌入 JPEG ---------- */
function jpegInfo(b){for(let i=2;i<b.length;){if(b[i]!==255){i++;continue}const t=b[i+1];if(t===255){i++;continue}
  if(t>=0xC0&&t<=0xCF&&![0xC4,0xC8,0xCC].includes(t))return{h:b[i+5]<<8|b[i+6],w:b[i+7]<<8|b[i+8],n:b[i+9]};i+=2+(b[i+2]<<8|b[i+3])}throw{code:'jpeg'}}
function makePdf(list){
  const enc=new TextEncoder(),out=[],off=[];let len=0;const w=x=>{const b=typeof x==='string'?enc.encode(x):x;out.push(b);len+=b.length};
  const obj=(n,...x)=>{off[n]=len;w(n+' 0 obj\n');x.forEach(w);w('\nendobj\n')};
  w('%PDF-1.4\n');w(new Uint8Array([37,226,227,207,211,10]));obj(1,'<</Type/Catalog/Pages 2 0 R>>');
  obj(2,`<</Type/Pages/Count ${list.length}/Kids[${list.map((_,i)=>3+i*3+' 0 R').join(' ')}]>>`);
  list.forEach((b,i)=>{const{w:iw,h:ih,n}=jpegInfo(b),a=3+i*3,[PW,PH]=iw>ih?[842,595]:[595,842],k=Math.min(PW/iw,PH/ih),x=iw*k,y=ih*k;
    const s=`q ${x.toFixed(2)} 0 0 ${y.toFixed(2)} ${((PW-x)/2).toFixed(2)} ${((PH-y)/2).toFixed(2)} cm /I Do Q`;
    obj(a,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</XObject<</I ${a+2} 0 R>>>>/Contents ${a+1} 0 R>>`);
    obj(a+1,`<</Length ${s.length}>>stream\n${s}\nendstream`);
    obj(a+2,`<</Type/XObject/Subtype/Image/Width ${iw}/Height ${ih}/ColorSpace/${n===1?'DeviceGray':'DeviceRGB'}/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`,b,'\nendstream')});
  const x=len,N=off.length;w(`xref\n0 ${N}\n0000000000 65535 f \n`);for(let i=1;i<N;i++)w(String(off[i]).padStart(10,'0')+' 00000 n \n');
  w(`trailer\n<</Size ${N}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);return new Blob(out,{type:'application/pdf'})}
async function pdf(s,btn){
  const t=(btn.querySelector('.lb')||btn).textContent;btn.disabled=true;lab(btn,'生成中…');
  try{const bs=await Promise.all(s.pages.map(async p=>new Uint8Array(await(await inked(p.id)).arrayBuffer())));
    const data=makePdf(bs),filename=(s.title||'琴谱').replace(/[\\/:*?"<>|]/g,' ')+'.pdf';
    await deliver(data,filename)}
  catch(e){toast(why(e))}
  btn.disabled=false;lab(btn,t)}

/* ---------- zip：图片本来就压缩过，只打包、不再压缩 ---------- */
const crcT=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n});
const crc32=b=>{let c=-1;for(let i=0;i<b.length;i++)c=crcT[(c^b[i])&255]^c>>>8;return(c^-1)>>>0};
/* files：[[路径, () => Blob | 字符串]]，一次只读一个，谱子多也不会占满内存 */
async function makeZip(files,say){
  const enc=new TextEncoder(),out=[],dir=[];let at=0;
  const head=(sig,n,f)=>{const v=new DataView(new ArrayBuffer(n));v.setUint32(0,sig,true);f.forEach(([o,s,x])=>s===2?v.setUint16(o,x,true):v.setUint32(o,x,true));return v.buffer};
  for(const[i,[path,get]]of files.entries()){
    say?.(i+1,files.length);
    const name=enc.encode(path),raw=await get(),b=new Uint8Array(await new Blob([raw]).arrayBuffer()),crc=crc32(b),L=b.length;
    out.push(head(0x04034b50,30,[[4,2,20],[6,2,0x800],[12,2,33],[14,4,crc],[18,4,L],[22,4,L],[26,2,name.length]]),name,new Blob([b]));
    dir.push(head(0x02014b50,46,[[4,2,20],[6,2,20],[8,2,0x800],[14,2,33],[16,4,crc],[20,4,L],[24,4,L],[28,2,name.length],[42,4,at]]),name);
    at+=30+name.length+L}
  const size=dir.reduce((a,x)=>a+x.byteLength,0);
  return new Blob([...out,...dir,head(0x06054b50,22,[[8,2,files.length],[10,2,files.length],[12,4,size],[16,4,at]])],{type:'application/zip'})}
/* 备份内容：琴谱.json 是完整资料，曲目表.csv 给人看，图片按曲名分文件夹 */
const safe=t=>(t||'未命名').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/^\.+/,'').trim().slice(0,80)||'未命名';
function backupFiles(list,sets,notes,bytes,more={}){
  const files={},out=[],used=new Set();
  for(const s of list){let n=safe(s.title),k=n,i=2;while(used.has(k.toLowerCase()))k=`${n} (${i++})`;used.add(k.toLowerCase());
    s.pages.forEach((p,j)=>{files[p.id]=`谱子/${k}/第${j+1}页.jpg`;out.push([files[p.id],()=>bytes(p.id)])});
    if(s.cover){files[s.cover]=`封面/${s.cover}.jpg`;out.push([files[s.cover],()=>bytes(s.cover)])}}
  const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const csv='\ufeff'+[['曲名','作曲 / 作词','调','第一句歌词','标签','页数'],...list.map(s=>[s.title,s.composer,s.key,s.line,s.tags,s.pages.length])].map(r=>r.map(q).join(',')).join('\r\n');
  return[['琴谱.json',()=>JSON.stringify({app:'my-scores',version:1,exported:new Date().toISOString(),...more,scores:list,groups:sets,notes,files},null,1)],['曲目表.csv',()=>csv],...out]}
const day=()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
/* iPad 上用系统的分享面板存文件；电脑上直接下载。返回 false 表示用户取消了 */
async function deliver(blob,name){
  const f=new File([blob],name,{type:blob.type});
  if(touch&&navigator.canShare?.({files:[f]})){
    try{await navigator.share({files:[f]});return true}
    catch(e){if(e?.name==='AbortError')return false;
      if(e?.name==='NotAllowedError'){if(!await ask(`${name} 准备好了。`,'存储'))return false;
        try{await navigator.share({files:[f]});return true}catch(x){if(x?.name==='AbortError')return false}}}}
  const u=URL.createObjectURL(blob),a=el('a',{href:u,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);return true}

/* ---------- 录音 ----------
   放在单独的数据库 my-recs，不动谱库。recs 是每一段的资料，parts 是声音，录的时候每几秒存一块，中途断了也留得住 */
let recDbP=null;
const recDb=()=>recDbP||=(async()=>{const r=indexedDB.open('my-recs',1);r.onupgradeneeded=()=>{r.result.createObjectStore('recs',{keyPath:'id'});r.result.createObjectStore('parts')};
  const d=await reqP(r);d.onclose=()=>recDbP=null;d.onversionchange=()=>{d.close();recDbP=null};return d})().catch(e=>{recDbP=null;throw e});
async function rtx(mode,fn,again=true){
  try{const t=(await recDb()).transaction(['recs','parts'],mode),done=new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||new DOMException('aborted','AbortError'));t.onerror=()=>{}});
    done.catch(()=>{});const v=await fn(t.objectStore('recs'),t.objectStore('parts'));await done;return v}
  catch(e){if(again&&/InvalidState|Unknown|Abort/.test(e?.name||'')){recDbP=null;return rtx(mode,fn,false)}throw e}}
const partsOf=id=>IDBKeyRange.bound([id,0],[id,1e9]);
const recs={
  /* 刚开始录就断掉的，只有文件开头、没有声音，顺手清掉 */
  all:async()=>(await rtx('readonly',r=>reqP(r.getAll()))).filter(r=>{const none=!r.done&&r.size<2000&&r.id!==R?.rec.id;if(none)recs.del(r.id).catch(()=>{});return!none}),
  put:(rec,n,buf)=>rtx('readwrite',(r,p)=>{if(buf)p.put(buf,[rec.id,n]);return reqP(r.put(rec))}),
  blob:async rec=>{const l=await rtx('readonly',(_,p)=>reqP(p.getAll(partsOf(rec.id))));if(!l.length)throw{code:'missing'};return new Blob(l,{type:rec.type})},
  del:id=>rtx('readwrite',(r,p)=>{p.delete(partsOf(id));return reqP(r.delete(id))}),
  ofSong:async sid=>(await recs.all()).filter(r=>r.sid===sid)};
const mmss=s=>{s=Math.max(0,Math.round(s||0));return`${s/60|0}:${String(s%60).padStart(2,'0')}`},mb=n=>n<1e5?'不到 0.1 MB':n<1e9?`${(n/1e6).toFixed(1)} MB`:`${(n/1e9).toFixed(1)} GB`;
/* R 是正在录的那一段；heard 是正在播的那一段 */
let R=null,micBusy=false,heard=null,count=null;
/* 倒数 3、2、1，给弹琴的人准备；数完回 true，中途取消回 false */
const counting=()=>new Promise(ok=>{const b=$('recCount');let n=3,t;
  const end=v=>{clearInterval(t);b.hidden=true;count=null;pill();recBtns();ok(v)},draw=()=>b.replaceChildren(el('b',{textContent:n}));
  count=()=>end(false);b.hidden=false;draw();pill();recBtns();t=setInterval(()=>{if(--n)draw();else end(true)},1000)});
const noCount=()=>count?.();
/* 录的时候按钮缩到左边，只露一点红色，不挡谱；点一下出来，5 秒不碰又缩回去 */
let pillOpen=false,pillAt=0,pillT;
function pillShow(on){clearTimeout(pillT);pillOpen=on;pillAt=Date.now();if(on)pillT=setTimeout(()=>pillShow(false),5000);pill()}
function pill(){const b=$('recPill');$('play').classList.toggle('rec',!!R);b.classList.toggle('tiny',!!R&&!pillOpen);b.hidden=!(R||heard||count);if(b.hidden)return;b.classList.toggle('live',!!R);
  lab(b,count?'取消录音':R?`停止录音 ${mmss((performance.now()-R.t0)/1000)}`:`停止播放 ${mmss(heard.a.currentTime)}`)}
setInterval(()=>{if(R||heard)pill()},500);
async function startRec(song){
  if(R||micBusy)return;if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return toast('这里不能录音，请把 iPad 更新到较新的系统');
  micBusy=true;stopSound();let stream;
  /* 关掉给通话用的降噪和自动音量，不然琴声会忽大忽小 */
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
  catch(e){micBusy=false;return toast(e?.name==='NotAllowedError'?'没有得到麦克风的允许。请关掉 App 重新打开，再点录音，选“允许”':e?.name==='NotFoundError'?'找不到麦克风':'麦克风打不开，可能别的 App 正在用')}
  try{
    if(!pl||document.hidden)throw 0;tools(false);if(!await counting())throw 0;
    if(!pl||stream.getTracks().some(t=>t.readyState!=='live'))throw 1;
    const type=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t)),m=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:128000}),d=new Date(),now=+d;
    const me={m,stream,n:0,t0:0,q:Promise.resolve(),bad:null,rec:{id:crypto.randomUUID(),sid:song.id,name:`${d.getMonth()+1}月${d.getDate()}日 ${d.toTimeString().slice(0,5)}`,at:now,saved:now,secs:0,size:0,type:(m.mimeType||type||'audio/mp4').split(';')[0],done:false}};
    me.end=new Promise(r=>m.onstop=r);
    m.ondataavailable=e=>{if(!e.data?.size)return;const secs=(performance.now()-me.t0)/1000,b=e.data;
      me.q=me.q.then(async()=>{if(me.bad)return;const buf=await b.arrayBuffer(),next={...me.rec,secs:me.secs??secs,size:me.rec.size+buf.byteLength};await recs.put(next,me.n,buf);me.n++;me.rec=next}).catch(e=>{me.bad=e;stopRec()})};
    m.onerror=()=>stopRec();for(const t of stream.getTracks())t.onended=()=>stopRec('麦克风被别的 App 用了，录音停在这里');
    m.start(3000);me.t0=performance.now();R=me;pillShow(false);recBtns();tools(false);$('toast').hidden=true;
    navigator.wakeLock?.request('screen').then(l=>R===me?me.lock=l:l.release()).catch(()=>{})}
  catch(e){stream.getTracks().forEach(t=>t.stop());if(e)toast('录音没有开始，请再试一次')}
  micBusy=false}
let ending=null;
/* 停下来并存好；说明是为什么停的 */
function stopRec(msg){
  if(!R)return ending||Promise.resolve();const me=R;R=null;me.secs=(performance.now()-me.t0)/1000;pill();recBtns();
  return ending=(async()=>{
    try{if(me.m.state!=='inactive')me.m.stop();await Promise.race([me.end,new Promise(r=>setTimeout(r,3000))])}catch{}
    me.stream.getTracks().forEach(t=>{t.onended=null;t.stop()});me.lock?.release().catch(()=>{});await me.q;
    if(!me.n)toast(me.bad?'录音没有存好：'+(isFull(me.bad)?'iPad 空间满了':'请再试一次'):'没有录到声音，请再试一次');
    else{try{await recs.put({...me.rec,secs:me.secs,saved:Date.now(),done:true})}catch(e){me.bad||=e}
      toast(me.bad?`${isFull(me.bad)?'iPad 空间满了':'储存出错'}，只存到 ${mmss(me.rec.secs)}`:`${msg||'录音已保存'}（${mmss(me.secs)}）`)}
    ending=null;recLoad();if($('recs').open)drawRecs()})()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)noCount();if(document.hidden&&R)stopRec('离开了 App，录音停在这里，已经保存')});
addEventListener('pagehide',()=>{noCount();if(R)stopRec()});
/* 录过音以后，iPad 可能还停在“通话”的声音模式，放出来又小又闷；播放前要换成“播放”模式，播完换回来才能再录 */
const sess=t=>{try{if(navigator.audioSession)navigator.audioSession.type=t}catch{}};
function stopSound(){if(!heard)return;const s=heard;heard=null;clearTimeout(s.t);s.a.pause();URL.revokeObjectURL(s.u);s.a.removeAttribute('src');s.fx?.forEach(n=>n.disconnect());actx?.suspend().catch(()=>{});sess('auto');pill();if($('recs').open)drawRecs()}
/* 播放时加大声音：减一点低音、提一点高音，按这一段的大小放大，最后压住太响的地方免得破音。只改播放，录音文件不动 */
let lastHeard=null,actx=null,rawPlay=false;const louds=new Map();
const fxOn=()=>pref.get('recfx','1')==='1';
function fxSet(s,quick){if(!s.fx)return;const on=fxOn(),t=actx.currentTime,go=(p,v)=>p.setTargetAtTime(v,t,quick?.01:.15),[,low,high,vol]=s.fx;go(low.gain,on?-3:0);go(high.gain,on?6:0);go(vol.gain,on?louds.get(s.id)?.gain??2.5:1)}
function fxMake(s){
  const src=actx.createMediaElementSource(s.a),low=actx.createBiquadFilter(),high=actx.createBiquadFilter(),vol=actx.createGain(),cap=actx.createDynamicsCompressor(),see=actx.createAnalyser();
  low.type='lowshelf';low.frequency.value=220;high.type='highshelf';high.frequency.value=2500;
  cap.threshold.value=-6;cap.knee.value=3;cap.ratio.value=20;cap.attack.value=.002;cap.release.value=.2;
  s.fx=[src,low,high,vol,cap,see];s.fx.reduce((a,b)=>(a.connect(b),b)).connect(actx.destination);fxSet(s,true)}
/* 量一量这一段有多响：每 0.1 秒算一次，取比较响的部分。太长的只量开头几分钟 */
async function loudness(id,b){
  if(louds.has(id))return;const o=new OfflineAudioContext(1,8,8000),x=(await o.decodeAudioData(await(b.size>8e6?b.slice(0,6e6):b).arrayBuffer())).getChannelData(0),l=[];
  for(let i=0;i+800<=x.length;i+=800){let q=0;for(let j=i;j<i+800;j++)q+=x[j]*x[j];l.push(Math.sqrt(q/800))}
  if(!l.length)return;l.sort((a,b)=>a-b);const v=l[Math.floor((l.length-1)*.95)];louds.set(id,{v,gain:Math.min(12,Math.max(1,.16/Math.max(v,1e-5)))})}
async function playRec(rec){
  if(heard?.id===rec.id)return stopSound();stopSound();if(R||count)return toast('正在录音，先停下来再听',true);
  /* 读好的声音留着：iPad 要点按后马上播才肯出声，读得慢的话再点一次就行 */
  const a=new Audio(),me=heard={id:rec.id,a,u:''};sess('playback');let ready=null;
  if(!rawPlay)try{actx||=new AudioContext();ready=actx.resume()}catch{}
  try{const b=lastHeard?.id===rec.id?lastHeard.b:await recs.blob(rec);lastHeard={id:rec.id,b};if(heard!==me)return;
    /* 声音处理没有准备好，就照原来的放，不能没声音 */
    if(ready){await Promise.race([ready.catch(()=>{}),new Promise(r=>setTimeout(r,500))]);if(heard!==me)return;if(actx.state==='running')try{fxMake(me)}catch{}}
    me.u=a.src=URL.createObjectURL(b);a.onended=()=>heard===me&&stopSound();await a.play();pill();if($('recs').open)drawRecs();
    if(me.fx){loudness(rec.id,b).catch(()=>{}).then(()=>heard===me&&fxSet(me));
      /* 万一这台 iPad 处理后没有声音，以后就不处理 */
      let top=0,n=0;const buf=new Uint8Array(2048),look=()=>{if(heard!==me)return;me.fx[5].getByteTimeDomainData(buf);for(const v of buf)top=Math.max(top,Math.abs(v-128));if(top>1)return;if(++n<20||a.currentTime<1.5)return me.t=setTimeout(look,150);if(louds.get(rec.id)?.v>.003){rawPlay=true;stopSound();toast('请再点一次播放')}};look()}}
  catch(e){if(heard===me){stopSound();toast(e?.code==='missing'?'这一段没有声音':'播放不了，请再点一次')}}}
$('recFx').checked=fxOn();$('recFx').onchange=()=>{pref.set('recfx',$('recFx').checked?'1':'0');if(heard)fxSet(heard)};
let recSong=null;
async function drawRecs(){
  const s=recSong;if(!s)return;let l;try{l=await recs.all()}catch(e){$('recList').replaceChildren();return $('recInfo').textContent='打不开录音，请关掉 App 重新打开'}
  recAll=l;recBtns();if(recSong!==s)return;const mine=l.filter(r=>r.sid===s.id&&r.id!==R?.rec.id).sort((a,b)=>b.at-a.at),b=(t,f,c='')=>el('button',{textContent:t,className:c,onclick:f});
  $('recList').replaceChildren(...mine.map(r=>{const on=heard?.id===r.id;return el('li',{},el('p',{},el('b',{textContent:r.name}),el('small',{textContent:`${mmss(r.secs)}，${mb(r.size)}${r.done?'':'，中途断了'}`})),
    el('span',{},b(on?'停止':'播放',()=>playRec(r),on?'main':''),b('改名',async()=>{const t=await askName(r.name);if(!t||t===r.name)return;try{await recs.put({...r,name:t,saved:Date.now()});drawRecs()}catch(e){toast(why(e))}}),
      b('导出',async()=>{try{await deliver(await recs.blob(r),`${safe(s.title)}-${safe(r.name).replace(/:/g,'')}.${ext(r)}`)}catch(e){toast('导出没有成功，请再试一次')}}),
      b('删除',async()=>{if(!await ask(`删除录音“${r.name}”？删除后找不回来。`,'删除'))return;if(heard?.id===r.id)stopSound();try{await recs.del(r.id);drawRecs()}catch(e){toast(why(e))}},'text')))}));
  $('recInfo').textContent=(mine.length?'':'这首歌还没有录音。')+(l.length?`全部歌一共 ${l.length} 段录音，用了 ${mb(l.reduce((a,r)=>a+r.size,0))}。`:'')}
const ext=r=>/mp4|aac/.test(r.type)?'m4a':/webm/.test(r.type)?'webm':'audio';
/* 录音和回放是两个按钮：回放红色表示这首歌有录音，灰色表示没有，不能点 */
function recBtns(){if(!pl)return;const id=pl.pages[pl.i].s.id,n=recAll.filter(r=>r.sid===id&&r.id!==R?.rec.id).length;lab($('pRec'),count?'取消录音':R?'停止录音':'录音');$('pPlay').disabled=!n;$('pPlay').classList.toggle('main',!!n);lab($('pPlay'),n?`回放（${n}）`:'回放')}
const recLoad=()=>recs.all().then(l=>{recAll=l;recBtns()}).catch(()=>{});
const songNow=()=>scores.find(s=>s.id===pl.pages[pl.i].s.id)||pl.pages[pl.i].s;
$('pRec').onclick=async()=>{if(count)return noCount();if(R)return stopRec();await ending;if(pl)startRec(songNow())};
$('pPlay').onclick=()=>{if(!pl)return;recSong=songNow();$('recTitle').textContent=`《${recSong.title||'未命名'}》的录音`;$('recList').replaceChildren();$('recInfo').textContent='';$('recs').showModal();drawRecs()};
$('recClose').onclick=()=>$('recs').close();
$('recPill').onclick=()=>{if(count)return noCount();if(!R)return stopSound();if(!pillOpen)return pillShow(true);/* 连点两下不算停 */if(Date.now()-pillAt>400)stopRec()};

/* ---------- 备份与恢复 ---------- */
/* 改过或后来导入的都算还没备份。1.19 以前导入的没有记时间，用加进来的时间 */
const lastBackup=()=>+pref.get('backup','0'),changed=s=>Math.max(s.saved||s.created||0,s.added||0)>lastBackup(),pending=l=>l.filter(changed).length;
/* 录音另外记备份时间：开关关着时做的备份里没有录音，打开后要把以前的也补上 */
let recAll=[];const withRecs=()=>pref.get('recb','0')==='1',lastRecs=()=>+pref.get('backuprec','0'),recNew=l=>l.filter(r=>r.id!==R?.rec.id&&Math.max(r.saved||0,r.added||0)>lastRecs());
const howMany=(n,g,r)=>[n&&`${n} 首琴谱`,g&&`${g} 个歌单`,r&&`${r} 段录音`].filter(Boolean).join('、');
const due=()=>{drawDue();recs.all().then(l=>{recAll=l;drawDue()}).catch(()=>{})};
function drawDue(){const n=pending(scores),g=pending(groups),t=lastBackup(),r=withRecs()?recNew(recAll).length:0;$('recbBox').hidden=!recAll.length;$('recb').checked=withRecs();$('recbInfo').textContent=`连录音一起备份（${recAll.length} 段，${mb(recAll.reduce((a,r)=>a+r.size,0))}）`;$('due').hidden=!(n||g||r);$('dueText').textContent=`有 ${howMany(n,g,r)}还没有备份。`;$('dueGo').textContent=t?'只备份改过的':'现在备份';
  $('bPart').hidden=!t;$('bPart').disabled=!(n||g||r);lab($('bPart'),n||g||r?`只备份改过的（${howMany(n,g,r)}）`:'没有改过的，不用备份');
  $('bInfo').textContent=t?`上次备份：${new Date(t).toLocaleString('zh-CN',{dateStyle:'medium',timeStyle:'short'})}`:'还没有备份过。'}
let packing=false;
async function backup(part){
  if(packing)return;if(R||count)return toast('正在录音，请先停下来',true);if(!scores.length)return toast('谱库是空的');
  if($('more').open)$('more').close();packing=true;$('dueGo').disabled=true;const at=Date.now();
  try{await saving;const since=lastBackup(),list=part?scores.filter(changed):scores,sets=part?groups.filter(changed):groups,rs=withRecs(),mineRecs=rs?(l=>part?recNew(l):l)((await recs.all()).filter(r=>r.size)):[];
    if(mineRecs.reduce((a,r)=>a+r.size,0)>15e8){packing=false;$('dueGo').disabled=false;return tell('录音超过 1.5 GB，一个备份文件放不下。请先导出或删掉一些录音，或在“备份”里关掉“连录音一起备份”。')}
    if(!list.length&&!sets.length&&!mineRecs.length){packing=false;$('dueGo').disabled=false;return toast('没有改过的，不用备份')}
    const mine=new Set(list.flatMap(s=>s.pages.map(p=>p.id))),nt=Object.fromEntries((await store.notes()).filter(n=>n.strokes.length&&mine.has(n.id)).map(n=>[n.id,n.strokes]));
    const rf={},rz=mineRecs.map((r,i)=>[rf[r.id]=`录音/${safe(scores.find(s=>s.id===r.sid)?.title)}/${safe(r.name)} (${i+1}).${ext(r)}`,()=>recs.blob(r)]);
    const z=await makeZip([...backupFiles(list,sets,nt,store.bytes,{...(part?{part:true,since}:{}),...(rs?{recs:mineRecs,recFiles:rf}:{})}),...rz],(i,n)=>{if(i%5===1||i===n)tell(`正在打包 ${i} / ${n}…`)});
    tell('');const ok=await ask(`${part?'改过的':'全部'}备份准备好了，共 ${howMany(list.length,part?sets.length:0,mineRecs.length)}，${(z.size/1e6).toFixed(1)} MB。请存到“文件”里的 Google Drive。${part?'之前的备份也要留着。':''}`,'存储')&&await deliver(z,`我的琴谱备份-${part?'改过的':'全部'}-${day()}-${new Date(at).toTimeString().slice(0,8).replace(/:/g,'')}.zip`);
    if(ok){pref.set('backup',at);if(rs)pref.set('backuprec',at);due();toast('备份完成')}else tell('这次没有存备份。')}
  catch(e){tell('备份没有成功：'+why(e)+'。')}
  packing=false;$('dueGo').disabled=false}
async function openZip(file){
  const tail=new Uint8Array(await file.slice(Math.max(0,file.size-65557)).arrayBuffer());let e=tail.length-22;
  while(e>=0&&!(tail[e]===0x50&&tail[e+1]===0x4b&&tail[e+2]===5&&tail[e+3]===6))e--;if(e<0)throw{code:'bad'};
  const ev=new DataView(tail.buffer,e),n=ev.getUint16(10,true),off=ev.getUint32(16,true),d=new Uint8Array(await file.slice(off,off+ev.getUint32(12,true)).arrayBuffer()),v=new DataView(d.buffer),m=new Map();
  for(let i=0,p=0;i<n;i++){const nl=v.getUint16(p+28,true);m.set(new TextDecoder().decode(d.subarray(p+46,p+46+nl)),{how:v.getUint16(p+10,true),crc:v.getUint32(p+16,true),len:v.getUint32(p+20,true),at:v.getUint32(p+42,true)});p+=46+nl+v.getUint16(p+30,true)+v.getUint16(p+32,true)}
  return async path=>{const x=m.get(path);if(!x)throw{code:'missing'};
    const h=new DataView(await file.slice(x.at,x.at+30).arrayBuffer()),s=x.at+30+h.getUint16(26,true)+h.getUint16(28,true);let b=file.slice(s,s+x.len);
    if(x.how===8)b=await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    const u=new Uint8Array(await b.arrayBuffer());if(crc32(u)!==x.crc)throw{code:'bad'};return u}}
/* 谱库里没有的直接加入；已有而备份里较新、内容又不同的，问过才换；其他的不动。先恢复哪一份都可以 */
const str=x=>typeof x==='string'?x:'';
const plain=s=>{const m=Music.clean(s.music);return{title:str(s.title),composer:str(s.composer),key:str(s.key),line:str(s.line),tags:str(s.tags),...(s.read?{read:true}:{}),...(+s.pin>0?{pin:+s.pin}:{}),...(m&&s.pages.some(p=>p.id===s.music.page)?{music:{...m,page:s.music.page}}:{}),pages:s.pages.map(({id,w,h})=>({id,w,h}))}};
const fineInk=l=>(Array.isArray(l)?l:[]).filter(s=>s&&typeof s.c==='string'&&s.w>0&&Array.isArray(s.p)&&s.p.length>2&&s.p.length%3===0&&s.p.every(Number.isFinite)).map(({t,c,w,p})=>({t:t==='mark'?'mark':'pen',c,w,p}));
const plainSet=g=>({name:str(g.name)||'未命名',items:g.items.filter(i=>typeof i==='string')});
async function restore(file){
  if(packing||!store)return;$('more').close();packing=true;let done=0,skip=0,up=0,kept=0;const bad=[];
  try{await saving;const get=await openZip(file),d=JSON.parse(new TextDecoder().decode(await get('琴谱.json')));if(d.app!=='my-scores'||!Array.isArray(d.scores))throw{code:'bad'};
    const now=Date.now(),when=s=>Math.min(+s.saved||0,now),ink=d.notes||{},sets0=(Array.isArray(d.groups)?d.groups:[]).filter(g=>str(g?.id)&&Array.isArray(g.items)),exported=Math.min(Date.parse(d.exported)||0,now);
    /* 换新机，或接着上一份恢复：这些歌本来就在备份里，不用再提醒备份 */
    const follow=!pending(scores)&&!pending(groups)&&(!scores.length&&!groups.length||d.part===true&&+d.since<=lastBackup()),mark=follow?{}:{added:now};
    const bare=!scores.length,newer=[],newSets=[],held=new Set();
    for(const[i,s]of d.scores.entries()){
      tell(`正在恢复第 ${i+1} / ${d.scores.length} 首《${str(s.title)}》，请不要关掉页面。`);
      const old=scores.find(x=>x.id===s.id);
      try{if(old){
          if(when(s)>(old.saved||0)){let same=JSON.stringify(plain(s))===JSON.stringify(plain(old));for(const p of s.pages)same&&=JSON.stringify(fineInk(ink[p.id]))===JSON.stringify(fineInk(await store.note(p.id)));if(!same){newer.push(s);s.pages.forEach(p=>held.add(p.id));continue}}
          skip++;continue}
        const load=async id=>store.put(new Blob([await get(d.files[id])],{type:'image/jpeg'}),id);
        for(const p of s.pages)await load(p.id);let cover=null;if(s.cover)try{cover=await load(s.cover)}catch(e){if(isFull(e))throw e}
        await store.save(str(s.id)||store.newId(),{...plain(s),cover,coverOf:cover?s.coverOf:null,created:+s.created||now,...mark},when(s));done++}
      catch(e){bad.push(`《${str(s.title)}》`);if(isFull(e)){tell(why(e));break}}}
    let sets=0;for(const g of sets0){const old=groups.find(x=>x.id===g.id);if(old){if(when(g)>(old.saved||0)&&JSON.stringify(plainSet(g))!==JSON.stringify(plainSet(old)))newSets.push(g);continue}
      try{await store.saveGroup({id:g.id,...plainSet(g),created:+g.created||now,...mark},when(g));sets++}catch(e){bad.push(`歌单“${str(g.name)}”`)}}
    if(newer.length+newSets.length){tell('');const names=[...newer.map(s=>`《${str(s.title)||'未命名'}》`),...newSets.map(g=>`歌单“${str(g.name)}”`)];
      if(await ask(`备份里的${names.slice(0,6).join('、')}${names.length>6?` 等 ${names.length} 个`:''}比这台设备上的新。要换成备份里的吗？现在的内容和笔记会被盖掉。`,'换成较新的','保留现在的')){
        for(const s of newer)try{const old=scores.find(x=>x.id===s.id),blobs=[];for(const i of[...s.pages.map(p=>p.id),...(s.cover?[s.cover]:[])])blobs.push([i,(await get(d.files[i])).buffer]);
            const all=s.pages.map(p=>[p.id,fineInk(ink[p.id])]);await store.replace({...plain(s),id:s.id,cover:s.cover||null,coverOf:s.cover?s.coverOf:null,created:+s.created||now,saved:when(s),...mark},blobs,all);all.forEach(([i,l])=>{notes.set(i,l);held.delete(i);pref.set('music-'+i,'null')});up++;
            const used=new Set(scores.flatMap(x=>[...x.pages.map(p=>p.id),x.cover]));for(const i of[...old.pages.map(p=>p.id),old.cover])if(i&&!used.has(i))store.drop(i).catch(()=>{})}
          catch(e){bad.push(`《${str(s.title)}》`)}
        for(const g of newSets)try{await store.saveGroup({id:g.id,...plainSet(g),created:+g.created||now,...mark},when(g));up++}catch(e){bad.push(`歌单“${str(g.name)}”`)}}
      else kept=names.length}
    /* 笔记只补到没有笔记记录的页，不盖掉现在的 */
    let nn=0;const mine=new Set(scores.flatMap(s=>s.pages.map(p=>p.id)));
    for(const[id,l]of Object.entries(ink))if(mine.has(id)&&!held.has(id)&&Array.isArray(l))try{if(await store.note(id)===null){const ok=fineInk(l);await store.saveNote(id,ok,null,0);notes.set(id,ok);nn++}}catch(e){bad.push('一页笔记')}
    /* 录音：只加没有的，而且那首歌要在谱库里 */
    let rn=0;if(Array.isArray(d.recs)&&d.recs.length){const have=new Set((await recs.all()).map(r=>r.id));for(const[i,r]of d.recs.entries()){if(!str(r?.id)||have.has(r.id)||!scores.some(s=>s.id===r.sid))continue;tell(`正在恢复第 ${i+1} / ${d.recs.length} 段录音，请不要关掉页面。`);
        try{const u=await get(d.recFiles[r.id]);await recs.put({id:r.id,sid:r.sid,name:str(r.name)||'录音',at:+r.at||now,saved:when(r),...mark,secs:+r.secs||0,size:u.byteLength,type:/^audio\/[\w.+-]+$/.test(r.type)?r.type:'audio/mp4',done:r.done!==false},0,u.buffer);rn++}catch(e){bad.push(`录音“${str(r.name)}”`);if(isFull(e)){tell(why(e));break}}}}
    if(follow&&!bad.length&&!kept){pref.set('backup',Math.max(lastBackup(),exported));if(Array.isArray(d.recs))pref.set('backuprec',Math.max(lastRecs(),exported))}due();
    tell(`已恢复 ${done} 首${sets?`、${sets} 个歌单`:''}${nn?`、${nn} 页笔记`:''}${rn?`、${rn} 段录音`:''}。`+(up?`换成较新的 ${up} 个。`:'')+(kept?`${kept} 个保留了现在的。`:'')+(skip?`${skip} 首本来就在谱库里，没有改动。`:'')+(d.part===true&&bare?'这份只有改过的歌；还没恢复过“全部”那份的话，请再选它。':'')+(bad.length?`没有成功：${bad.join('、')}。`:''))}
  catch(e){tell('这个文件不是琴谱备份，或者已经损坏。')}
  packing=false}
$('menu').onclick=()=>{due();$('verMsg').textContent='';$('more').showModal()};$('bClose').onclick=()=>$('more').close();
$('recb').onchange=()=>{pref.set('recb',$('recb').checked?'1':'0');drawDue()};
$('bSave').onclick=()=>backup(false);$('bPart').onclick=()=>backup(true);$('dueGo').onclick=()=>backup(lastBackup()>0);
$('bLoad').onchange=()=>{const f=$('bLoad').files[0];$('bLoad').value='';if(f)restore(f)};

awake();
boot();
}
