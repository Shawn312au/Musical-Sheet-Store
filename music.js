'use strict';
/* 把点出来的音符画成印刷体五线谱。只管画和算位置，不碰数据库。
   v:2 是细致的印刷样式；v:1 是 1.16 以前的大音符样式，留给已经做好的谱，免得手写的笔记对不上谱线。两种的格子完全一样。
   一页有 8 行谱，位置用格子记：s 第几行，c 第几格（0–36），p 音高（最上面一线是 0，往下每半格加 1）。
   谱面：{style:'treble|bass|piano', key:升降号数（升为正、降为负）, time:'4/4', items:[…]}
   items：音符 {k:'n',s,c,p,d,dot,a,t}、休止 {k:'r',s,c,d,dot}、小节线 {k:'bar',y,c,end,dbl}、中途转调 {k:'key',y,c,v}、文字 {k:'txt',s,c,t}、歌词 {k:'lyr',s,c,t}（“中文/English”分两行）；y 是第几组谱
   g：谱号后面多留一点空，1.17 做的谱没有，位置不动，手写的笔记才对得上
   o 是在格子里左右微调（-0.5–0.5 格），导入的谱用来排得匀称
   head：页顶的 {t 标题, m 副标题, l 左边, r 右边}，导入的谱才有 */
window.Music=(()=>{
const W=1626,H=2300,L=110,R=W-110,ROW=255,N=36,ROWS=8,INK='#111',TAU=Math.PI*2;
/* 当前这张谱的样式：F 细致，SP 线距，LW 线宽。两种样式每行谱的中线在同一高度 */
let F=false,SP=22,TOP=221.5,LW=3;const use=m=>{F=m.v===2;SP=F?14:22;TOP=F?237.5:221.5;LW=F?1.6:3};
const top=s=>TOP+s*ROW,per=m=>m.style==='piano'?2:1,sys=(m,s)=>s/per(m)|0,bass=(m,s)=>m.style==='bass'||m.style==='piano'&&s%2===1;
const keyAt=(m,y,c=0)=>{let v=m.key;m.items.filter(i=>i.k==='key'&&(i.y<y||i.y===y&&i.c<c)).sort((a,b)=>a.y-b.y||a.c-b.c).forEach(i=>v=i.v);return v};
/* 放在第 0 格的转调，直接当作这一行开头的调号 */
const start=(m,y)=>L+SP*((F&&m.g?5:4.2)+Math.abs(keyAt(m,y,1))+(y===0&&m.time?2.5:0));
const colX=(m,y,c)=>{const a=start(m,y);return a+(R-a)*c/N};
const at=(m,y,i)=>colX(m,y,i.c+(i.o||0));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function hit(m,px,py){use(m);const s=clamp(Math.round((py-TOP-SP*2)/ROW),0,ROWS-1),y=sys(m,s),a=start(m,y);
  return{s,y,c:clamp(Math.round((px-a)/(R-a)*N),0,N),p:clamp(Math.round((py-top(s))/(SP/2)),-7,15)}}

/* ---------- 笔形：沿着中线走，粗细会变 ---------- */
function brush(x,ox,oy,pts){
  const g=(i,j)=>pts[clamp(i,0,pts.length-1)][j];
  for(let i=0;i<pts.length-1;i++)for(let n=0;n<40;n++){const t=n/40,f=j=>{const a=g(i-1,j),b=g(i,j),c=g(i+1,j),d=g(i+2,j);return .5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t*t*t)};
    x.beginPath();x.arc(ox+f(0)*SP,oy+f(1)*SP,Math.max(.6,f(2)*SP/2),0,TAU);x.fill()}}
const ball=(x,a,b,r)=>{x.beginPath();x.arc(a,b,r*SP,0,TAU);x.fill()};
const line=(x,a,b,c,d,w)=>{x.lineWidth=w;x.lineCap='butt';x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke()};
function treble(x,a,y){brush(x,a,y,[[-.2,.42,.1],[-.5,.05,.2],[-.2,-.62,.26],[.4,-.72,.34],[.98,-.1,.36],[.75,.72,.26],[.05,1.02,.14],[-.85,.75,.3],[-1.32,-.15,.42],[-1.02,-1.2,.42],[-.25,-2.15,.38],[.45,-3,.38],[.72,-3.85,.34],[.5,-4.65,.14],[.12,-4.45,.16],[-.14,-3.7,.24],[-.02,-2.6,.18],[.24,-1,.15],[.5,.6,.15],[.66,1.75,.18],[.42,2.5,.16],[-.15,2.72,.14],[-.6,2.4,.16]]);ball(x,a-.42*SP,y+2.12*SP,.36)}
function bassClef(x,a,y){ball(x,a-.85*SP,y+.02*SP,.4);brush(x,a,y,[[-1.18,-.1,.14],[-.95,-.72,.16],[-.2,-1.02,.2],[.55,-.72,.42],[.8,.1,.5],[.5,1.1,.38],[-.3,1.95,.2],[-1.35,2.55,.07]]);ball(x,a+1.5*SP,y-.5*SP,.2);ball(x,a+1.5*SP,y+.5*SP,.2)}
function acc(x,a,y,t){
  if(t==='#'){for(const d of[-.22,.22])line(x,a+d*SP,y-(1.35+d*.4)*SP,a+d*SP,y+(1.35-d*.4)*SP,.11*SP);for(const d of[-.45,.45])line(x,a-.5*SP,y+(d+.16)*SP,a+.5*SP,y+(d-.16)*SP,.27*SP)}
  else if(t==='b'){line(x,a-.36*SP,y-1.8*SP,a-.36*SP,y+.68*SP,.11*SP);x.beginPath();x.moveTo(a-.36*SP,y-.3*SP);x.bezierCurveTo(a+.05*SP,y-.75*SP,a+.6*SP,y-.6*SP,a+.48*SP,y-.08*SP);x.bezierCurveTo(a+.38*SP,y+.32*SP,a-.05*SP,y+.5*SP,a-.36*SP,y+.75*SP);x.lineTo(a-.36*SP,y+.5*SP);x.bezierCurveTo(a-.05*SP,y+.3*SP,a+.12*SP,y+.1*SP,a+.14*SP,y-.12*SP);x.bezierCurveTo(a+.16*SP,y-.42*SP,a-.12*SP,y-.42*SP,a-.36*SP,y-.08*SP);x.fill()}
  else if(t==='n'){line(x,a-.3*SP,y-1.4*SP,a-.3*SP,y+.66*SP,.11*SP);line(x,a+.3*SP,y-.66*SP,a+.3*SP,y+1.4*SP,.11*SP);for(const d of[-.45,.45])line(x,a-.33*SP,y+(d+.12)*SP,a+.33*SP,y+(d-.12)*SP,.26*SP)}}
const SH=[0,3,-1,2,5,1,4],FL=[4,1,5,2,6,3,7];
function keySig(x,a,s,v,old,low){const list=v>0?SH:FL,n=Math.abs(v||old),src=v?list:old>0?SH:FL;for(let i=0;i<n;i++)acc(x,a+i*SP,top(s)+(src[i]+(low?2:0))*SP/2,v?(v>0?'#':'b'):'n')}
function head(x,a,y,d){x.save();x.translate(a,y);if(F)x.scale(.95,.95);x.beginPath();
  if(d===1){x.ellipse(0,0,.88*SP,.52*SP,0,0,TAU);x.ellipse(0,0,.42*SP,.36*SP,.9,0,TAU,true)}
  else{x.rotate(-.36);x.ellipse(0,0,.7*SP,.48*SP,0,0,TAU);if(d===2)x.ellipse(0,0,.58*SP,.25*SP,-.1,0,TAU,true)}
  x.fill();x.restore()}
function flag(x,a,y,k){x.beginPath();if(F){x.moveTo(a-.6,y);x.bezierCurveTo(a+.1*SP,y+k*.9*SP,a+1.25*SP,y+k*1.2*SP,a+.75*SP,y+k*2.6*SP);x.bezierCurveTo(a+.95*SP,y+k*1.6*SP,a+.4*SP,y+k*1.25*SP,a-.6,y+k*.95*SP);x.fill();return}x.moveTo(a-1,y);x.bezierCurveTo(a+.1*SP,y+k*1.05*SP,a+1.35*SP,y+k*1.5*SP,a+.82*SP,y+k*3*SP);x.bezierCurveTo(a+1.05*SP,y+k*1.95*SP,a+.45*SP,y+k*1.5*SP,a-1,y+k*1.15*SP);x.fill()}
function rest(x,a,s,d){const t=top(s);
  if(d===1)x.fillRect(a-.62*SP,t+SP,1.24*SP,.55*SP);
  else if(d===2)x.fillRect(a-.62*SP,t+1.45*SP,1.24*SP,.55*SP);
  else if(d===4)brush(x,a,t+2*SP,[[-.3,-1.5,.1],[.1,-1,.22],[.32,-.62,.4],[0,-.22,.46],[-.2,.02,.36],[.12,.45,.2],[.42,.82,.12],[.05,.62,.26],[-.32,.75,.32],[-.28,1.15,.2],[.02,1.5,.07]]);
  else for(let i=0;i<(d===16?2:1);i++){const b=t+(1.55+i)*SP,o=-i*.27*SP;ball(x,a-.32*SP+o,b,.25);brush(x,a+o,b,[[-.42,.12,.12],[-.02,.24,.13],[.42,-.12,.1]]);if(!i)line(x,a+.42*SP,b-.14*SP,a-(d===16?.28:.05)*SP,t+(d===16?4:3)*SP,.13*SP)}}
/* 两头尖、中间粗的弧线 */
function arc(x,a,b,y,k,h=.9){const w=Math.max(10,b-a),q=k*Math.min(1.6,h+w/SP*.05)*SP;x.beginPath();x.moveTo(a,y);x.bezierCurveTo(a+w*.25,y+q,a+w*.75,y+q,a+w,y);const t=F?2.8:4;x.bezierCurveTo(a+w*.75,y+q+k*t,a+w*.25,y+q+k*t,a,y);x.fill()}
function brace(x,a,y0,y1){const m=(y0+y1)/2,h=y1-y0;for(const k of[1,-1]){const e=k>0?y0:y1;x.beginPath();x.moveTo(a,e);x.bezierCurveTo(a-34,e+k*h*.17,a+8,e+k*h*.33,a-26,m);x.bezierCurveTo(a-6,e+k*h*.31,a-46,e+k*h*.2,a,e);x.fill()}}

/* ---------- 一行谱里的先后与连尾 ---------- */
const beats=e=>4/e.d*(e.dot?1.5:1);
function eventsOf(m,s){const g=new Map();for(const i of m.items)if((i.k==='n'||i.k==='r')&&i.s===s){if(!g.has(i.c))g.set(i.c,{s,c:i.c,o:i.o,d:i.d,dot:i.dot,notes:[]});const e=g.get(i.c);i.k==='n'?e.notes.push(i):e.rest=i}
  const l=[...g.values()].sort((a,b)=>a.c-b.c);l.forEach(e=>e.notes.sort((a,b)=>a.p-b.p));return l}
function beamsOf(m,s,ev){const y=sys(m,s),bars=m.items.filter(i=>i.k==='bar'&&i.y===y).map(i=>i.c).sort((a,b)=>a-b),[n,b]=(m.time||'4/4').split('/').map(Number),unit=b===8&&n%3===0?1.5:1,out=[];let t=0,g=null,beat=-1,k=0;
  for(const e of ev){while(k<bars.length&&bars[k]<=e.c){k++;t=0;g=null}
    const now=Math.floor(t/unit+1e-6);if(e.notes.length&&e.d>=8){if(g&&beat===now)g.push(e);else{g=[e];g.at=now;g.bar=k;out.push(g)}beat=now}else g=null;t+=beats(e)}
  /* 印刷谱的习惯：4/4 里第 1、2 拍或第 3、4 拍都是八分音符时，四个连成一组 */
  if(F&&b===4&&n===4)for(let i=0;i<out.length-1;i++){const p=out[i],q=out[i+1],ok=g=>g.length===2&&g.every(e=>e.d===8&&!e.dot);if(ok(p)&&ok(q)&&p.at%2===0&&q.at===p.at+1&&p.bar===q.bar){p.push(...q);out.splice(i+1,1)}}
  return out.filter(g=>g.length>1)}

/* 每行开头的小节号：数前面几行有音符的小节，开头不满一小节的弱起不算 */
function barNo(m,y){
  const P=per(m),[n,d]=(m.time||'').split('/').map(Number);let no=1,left=0;const full=n?n*4/d:0;
  for(let r=0;r<y;r++){const bars=[-1,...m.items.filter(i=>i.k==='bar'&&i.y===r).map(i=>i.c).sort((a,b)=>a-b),N+1];
    for(let j=0;j<bars.length-1;j++){let most=0;for(let s=r*P;s<r*P+P;s++)most=Math.max(most,eventsOf(m,s).filter(e=>e.c>bars[j]&&e.c<bars[j+1]).reduce((a,e)=>a+beats(e),0));
      if(!most||r===0&&j===0&&bars.length>2&&most<full-1e-6)continue;
      /* 段落结尾和下一段的弱起合起来才是一小节 */
      if(left&&left+most<=full+1e-6){left=0;continue}
      no++;left=most<full-1e-6?most:0}}
  return no}
/* 反复记号之类的，放在和弦上面，不加框 */
const SIGN=/^(D\.\s?[SC]\..*|to (chorus|verse|bridge|coda|intro).*|fine|𝄋|segno)$/i;
function segno(x,a,y){brush(x,a,y,[[.55,-.75,.12],[.1,-1.05,.2],[-.45,-.75,.3],[-.2,-.25,.36],[.25,.2,.36],[.45,.7,.3],[-.1,1.05,.2],[-.55,.75,.12]].map(p=>p.map(v=>v*14/SP)));line(x,a-10,y+14,a+10,y-14,1.8);for(const k of[1,-1])ball(x,a+k*9.5,y+k*1.5,2.2/SP)}
const CHORD=/^[A-G][b#♭♯]?(maj|min|dim|aug|sus|add|omit|[mM°ø+\-\d()b#♭♯])*(\/[A-G][b#♭♯]?)?$/,PART=/^((pre-?|post-?)?(intro|verse|chorus|bridge|tag|outro|ending|interlude|solo|coda|instrumental)|前奏|主歌|副歌|桥段|橋段|间奏|間奏|尾奏|过门|過門)\s*\d*$/i,SANS='-apple-system,"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif';
/* 和弦名：降号和升号缩小抬高，如 B♭/D */
function chord(x,t,a,y){const main=`25px ${SANS}`;x.font=main;
  t.replace(/([A-G])([b#♭♯])/g,'$1\n$2\n').split('\n').forEach((p,i)=>{if(i%2){x.save();x.translate(a+6.5,y-11);x.scale(.62,.62);acc(x,0,0,/[b♭]/.test(p)?'b':'#');x.restore();a+=12}else{x.fillText(p,a,y);a+=x.measureText(p).width}});return a}
function boxed(x,t,a,y,px){x.font=`${px}px ${SANS}`;const w=x.measureText(t).width+px*.7,h=px*1.4;x.lineWidth=1.5;x.strokeRect(a,y-h,w,h);x.textAlign='center';x.textBaseline='middle';x.fillText(t,a+w/2,y-h*.47);x.textAlign='left';x.textBaseline='alphabetic'}

function draw(x,m,{sel=null,all=false}={}){
  use(m);x.save();x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#333';for(let s=0;s<ROWS;s++)for(let l=0;l<5;l++)x.fillRect(L,top(s)+l*SP-LW/2,R-L,LW);
  const P=per(m),used=Math.max(-1,...m.items.map(i=>i.y??sys(m,i.s))),paint=i=>x.fillStyle=x.strokeStyle=sel&&i===sel?'#1450d2':INK;
  for(let y=0;y<ROWS/P;y++){if(!all&&y>used)continue;const a=y*P,b=a+P-1;paint();
    if(F&&P===1){const u=top(a),v=u+4*SP;line(x,L+.8,u,L+.8,v,LW);line(x,L-9,u-5,L-9,v+5,5);line(x,L-11.5,u-5,L-1,u-9,2);line(x,L-11.5,v+5,L-1,v+9,2)}
    if(P>1){line(x,L+LW/2,top(a)-LW/2,L+LW/2,top(b)+4*SP+LW/2,LW);brace(x,L-8,top(a),top(b)+4*SP)}
    for(let s=a;s<=b;s++){const low=bass(m,s),k=keyAt(m,y,1);low?bassClef(x,L+1.9*SP,top(s)+SP):treble(x,L+1.9*SP,top(s)+3*SP);if(k)keySig(x,L+4.1*SP,s,k,0,low);
      if(y===0&&m.time){const[n,d]=m.time.split('/'),tx=L+SP*(4.9+Math.abs(k));x.font=`bold ${SP*2.75}px "Times New Roman",Times,serif`;x.textAlign='center';x.textBaseline='alphabetic';x.fillText(n,tx,top(s)+SP*1.93);x.fillText(d,tx,top(s)+SP*3.93)}}}
  for(const i of m.items){
    if(i.k==='bar'){paint(i);const X=Math.min(R-LW/2,at(m,i.y,i)),a=top(i.y*P)-LW/2,b=top(i.y*P+P-1)+4*SP+LW/2;if(i.dbl)line(x,X-7,a,X-7,b,LW);if(i.end){const g=F?.55:1;line(x,X-15*g,a,X-15*g,b,LW);line(x,X-4*g,a,X-4*g,b,10*g)}else line(x,X,a,X,b,LW)}
    if(i.k==='key'&&i.c){paint(i);const old=keyAt(m,i.y,i.c);for(let s=i.y*P;s<(i.y+1)*P;s++)keySig(x,colX(m,i.y,i.c),s,i.v,old,bass(m,s))}}
  const hi=[],lows=Array(ROWS).fill(0);
  for(let s=0;s<ROWS;s++){const ev=eventsOf(m,s),y=sys(m,s),Y=p=>top(s)+p*SP/2,groups=beamsOf(m,s,ev);
    for(const e of ev){e.x=at(m,y,e);if(!e.notes.length)continue;const a=e.notes[0].p,b=e.notes[e.notes.length-1].p;e.up=b-4>4-a}
    for(const g of groups){const a=Math.min(...g.map(e=>e.notes[0].p)),b=Math.max(...g.map(e=>e.notes[e.notes.length-1].p)),up=b-4>4-a;g.forEach(e=>{e.up=up;e.beam=g})}
    for(const e of ev){if(!e.notes.length)continue;const a=e.notes[0].p,b=e.notes[e.notes.length-1].p,len=e.d===16&&!e.beam?8.4:7;
      e.sx=e.x+(e.up?.6:-.6)*SP;e.from=Y(e.up?b:a)+(e.up?-.18:.18)*SP;e.end=e.up?Math.min(Y(a-len),Y(4)):Math.max(Y(b+len),Y(4))}
    for(const g of groups){const f=g[0],l=g[g.length-1],up=f.up,k=up?1:-1,slope=clamp(l.end-f.end,-SP,SP)/(l.sx-f.sx),at=e=>f.end+slope*(e.sx-f.sx);
      /* 每根符干至少留三格 */
      let sh=0;for(const e of g){const lim=up?Y(e.notes[0].p)-3.1*SP:Y(e.notes[e.notes.length-1].p)+3.1*SP,d=lim-at(e);sh=up?Math.min(sh,d):Math.max(sh,d)}
      g.forEach(e=>e.end2=at(e)+sh);g.forEach(e=>e.end=e.end2);paint();
      const bar=(x0,y0,x1,y1)=>{x.beginPath();x.moveTo(x0,y0);x.lineTo(x1,y1);x.lineTo(x1,y1+k*.5*SP);x.lineTo(x0,y0+k*.5*SP);x.fill()},yAt=X=>f.end+slope*(X-f.sx);
      bar(f.sx-1.5,yAt(f.sx-1.5),l.sx+1.5,yAt(l.sx+1.5));
      g.forEach((e,i)=>{if(e.d!==16)return;const o=k*.78*SP,n=g[i+1],p=g[i-1];if(n?.d===16)bar(e.sx-1.5,e.end+o,n.sx+1.5,n.end+o);else if(p?.d!==16){const X=e.sx+(p?-1.1:1.1)*SP;bar(Math.min(e.sx,X),yAt(Math.min(e.sx,X))+o,Math.max(e.sx,X),yAt(Math.max(e.sx,X))+o)}})}
    for(const[n,e]of ev.entries()){
      if(e.rest&&!e.notes.length){paint(e.rest);rest(x,e.x,s,e.d);if(e.dot)ball(x,e.x+1.15*SP,Y(3),.19);continue}
      paint();if(e.d>1){line(x,e.sx,e.from,e.sx,e.end,.13*SP);if(e.d>=8&&!e.beam)for(let i=0;i<(e.d===16?2:1);i++)flag(x,e.sx,e.end+(e.up?1:-1)*i*.85*SP,e.up?1:-1)}
      /* 相邻的音（二度）错开放，不叠在一起 */
      const seq=e.up?[...e.notes].reverse():e.notes;let last=null,off=false;const sh=new Map();for(const i of seq){off=last!==null&&Math.abs(i.p-last)===1&&!off;sh.set(i,off?(e.up?1:-1)*1.2*SP:0);last=i.p}
      const lo=Math.min(...sh.values()),ro=Math.max(...sh.values()),lead=p=>{x.fillStyle=INK;x.fillRect(e.x+lo-1.05*SP,Y(p)-LW/2,2.1*SP+ro-lo,LW)};
      for(let p=-2;p>=e.notes[0].p;p-=2)lead(p);for(let p=10;p<=e.notes[e.notes.length-1].p;p+=2)lead(p);
      const cols=[],dots=new Set();
      for(const i of e.notes){paint(i);const X=e.x+sh.get(i);head(x,X,Y(i.p),e.d);
        if(i.a){let k=0;while(cols[k]!==undefined&&i.p-cols[k]<6)k++;cols[k]=i.p;acc(x,e.x+lo-(1.4+k*1.1)*SP,Y(i.p),i.a)}
        if(e.dot){let p=i.p%2?i.p:i.p-1;if(!dots.has(p)){dots.add(p);ball(x,e.x+ro+1.2*SP,Y(p),.19)}}}
      lows[s]=Math.max(lows[s],Y(e.notes[e.notes.length-1].p)+.6*SP,e.d>1&&!e.up?e.end:0);hi.push([s,e.c,Math.min(Y(e.notes[0].p)-SP*.6,e.d>1?e.end:1e9)]);
      if(e.notes.some(i=>i.t)){paint();const nx=ev[n+1],k=e.up?1:-1,same=nx&&e.notes.filter(i=>nx.notes.some(j=>j.p===i.p));
        if(same?.length)for(const[q,i]of same.entries()){const kk=same.length>1?(q<same.length/2?-1:1):k;arc(x,e.x+.45*SP,nx.x-.45*SP,Y(i.p)+kk*.75*SP,kk,.55)}
        else{const p=e.notes[e.up?e.notes.length-1:0].p,q=nx?.notes.length?nx.notes[e.up?nx.notes.length-1:0].p:p,b=nx?.notes.length?nx.x:Math.min(R,e.x+4*SP);arc(x,e.x+.2*SP,b-.2*SP,k>0?Math.max(Y(p),Y(q))+.85*SP:Math.min(Y(p),Y(q))-.85*SP,k)}}}}
  if(F){
    /* 同一行的和弦排在同一高度，段落名加框放在上面，太靠近时往右让开 */
    const row=s=>Math.min(top(s)-1.6*SP,...hi.filter(h=>h[0]===s).map(h=>h[2]-.6*SP));
    for(let y=1;y<ROWS/P;y++)if(m.items.some(i=>i.k==='n'&&sys(m,i.s)===y)){const n=barNo(m,y);paint();if(n>1)boxed(x,String(n),L,Math.min(row(y*P)+2,top(y*P)-2*SP),17)}
    for(let s=0;s<ROWS;s++){const cy=row(s);let end=0,wide=0;for(const i of m.items.filter(i=>i.k==='txt'&&i.s===s).sort((a,b)=>a.c-b.c)){paint(i);x.textAlign='left';x.textBaseline='alphabetic';const X=at(m,sys(m,s),i)-.6*SP;
      if(SIGN.test(i.t.trim())){const t=i.t.trim(),seg=/^(𝄋|segno)$/i.test(t);x.font=`italic 23px ${SANS}`;const w=seg?26:x.measureText(t).width,a=Math.max(wide,Math.min(X,R-w));seg?segno(x,a+13,cy-44):x.fillText(t,a,cy-34);wide=a+w+14}
      else if(PART.test(i.t.trim())){const a=Math.max(i.c<2?L:X,wide);boxed(x,i.t.trim(),a,cy-30,23);wide=a+x.measureText(i.t).width+30}
      else{const a=Math.max(X,end);if(CHORD.test(i.t))end=chord(x,i.t,a,cy)+9;else{x.font=`24px ${SANS}`;x.fillText(i.t,a,cy);end=a+x.measureText(i.t).width+9}}}}}
  else for(const i of m.items)if(i.k==='txt'){paint(i);x.font=`600 ${SP*1.9}px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif`;x.textAlign='left';x.textBaseline='alphabetic';
    x.fillText(i.t,colX(m,sys(m,i.s),i.c)-.6*SP,Math.min(top(i.s)-1.5*SP,...hi.filter(h=>h[0]===i.s&&Math.abs(h[1]-i.c)<3).map(h=>h[2]-.5*SP)))}
  for(let s=0;s<ROWS;s++)lyrics(x,m,s,Math.max(top(s)+4*SP+50,lows[s]+32),paint);
  if(F&&m.head){const h=m.head,put=(t,a,y,px,al)=>{if(!t)return;x.font=`${px}px ${SANS}`;x.textAlign=al;x.fillText(t,a,y,R-L)};paint();x.textBaseline='alphabetic';put(h.t,W/2,58,44,'center');put(h.m,W/2,90,20,'center');put(h.l,L,114,20,'left');put(h.r,R,114,20,'right')}
  x.restore()}

/* ---------- 歌词：字对着音的中间，标点挂在后面；英文以 - 结尾的，在两个音节中间画短横 ---------- */
const TAIL=/[，。、；：！？,.;:!?]+$/;
function lyrics(x,m,s,y,paint){
  const l=m.items.filter(i=>i.k==='lyr'&&i.s===s).sort((a,b)=>a.c-b.c);if(!l.length)return;x.textAlign='left';x.textBaseline='alphabetic';
  const line=(get,y,px)=>{const o=l.map(i=>[i,get(i.t)]).filter(a=>a[1]).map(([i,t])=>{const hy=/.-$/.test(t),show=hy?t.slice(0,-1):t;x.font=`${px}px ${SANS}`;const w=x.measureText(show.replace(TAIL,'')||show).width,a=at(m,sys(m,s),m.items.find(n=>n.k==='n'&&n.s===s&&n.c===i.c)||i)-w/2;return{i,hy,show,a,w}});
    o.forEach((e,n)=>{paint(e.i);x.fillText(e.show,e.a,y);if(e.hy){const q=o[n+1],r=e.a+e.w;x.fillText('-',(q?(r+q.a)/2:r+9)-px*.17,y)}})};
  const cut=t=>{const k=t.indexOf('/');return k<0?[t,'']:[t.slice(0,k),t.slice(k+1)]};
  line(t=>/[A-Za-z]/.test(cut(t)[0])?'':cut(t)[0],y,27);line(t=>/[A-Za-z]/.test(cut(t)[0])?cut(t)[0]:'',y,21);line(t=>cut(t)[1],y+29,19)}
/* 一串歌词拆成一个音一份：中文一字一份，英文按空格和 - 拆，_ 是空一个音 */
const syllables=t=>/\//.test(t)?[t.trim()]:t.match(/_|[A-Za-z0-9'’]+-?[，。、；：！？,.;:!?]*|[^\sA-Za-z0-9_，。、；：！？,.;:!?-][，。、；：！？,.;:!?]*/g)||[];

/* ---------- 整首转调：音、临时升降号、调号、中途的转调和和弦名一起移 ---------- */
const SEMI=[0,2,4,5,7,9,11],LET='CDEFGAB',mod=(a,b)=>((a%b)+b)%b,semis=t=>SEMI[mod(t,7)]+12*Math.floor(t/7);
const sigOf=(t,v)=>{const o=[3,0,4,1,5,2,6];return v>0&&o.slice(0,v).includes(mod(t,7))?1:v<0&&o.slice(7+v).includes(mod(t,7))?-1:0};
const ACC={'-1':'b',0:'n',1:'#'};
/* 一段文字里的和弦名逐个换。写法不同也认：(F)、F-C、|F、F，C、小写 f、全角。夹着英文句子的不动 */
const ROOT=/(^|\/)([A-G])([b#♭♯]?)/g,REST=/^([\d.%*:x×~]*|N\.?C\.?|1=|key|capo)$/i;
function chordText(text,name){
  const s=text.replace(/[\uff01-\uff5e]/g,c=>'（），：'.includes(c)?c:String.fromCharCode(c.charCodeAt(0)-0xfee0)).replace(/\u2044/g,'/').replace(/\b([A-Ga-g]) (?=[b♭#♯](?![A-Za-z]))/g,'$1');
  let hit=false,odd=false;
  const one=t=>{const u=/^[a-g]/.test(t)?t[0].toUpperCase()+t.slice(1).replace(/\/([a-g])/,(_,l)=>'/'+l.toUpperCase()):t,c=u.replace(/△/g,'maj').replace(/(\d)\/(\d)/g,'$1$2');if(!CHORD.test(c))return null;hit=true;return u.replace(ROOT,(_,q,r,a)=>q+name(r,a))};
  const word=t=>{if(!t)return t;const a=one(t);if(a!==null)return a;const k=/^([(\[]*)(.*?)([)\].*:\/]*)$/.exec(t),b=k[2]&&k[2]!==t?one(k[2]):null;if(b!==null)return k[1]+b+k[3];
    if(t.includes('-')){const p=t.split('-').map(z=>z?one(z):z);if(p.every(z=>z!==null))return p.join('-')}
    if(!REST.test(t)&&!PART.test(t))odd=true;return t};
  const out=s.split(/(\s+|→|->|[–—,，、|｜（）：;；=]|[\u4e00-\u9fff]+)/).map((t,j)=>j%2?t:word(t)).join('');
  return hit&&!odd?out:text}
/* key 是新的调号，n 是移几个半音（正为高）。有音超出能放的范围时返回 null */
function shiftBy(m,key,n){
  const move=v=>{let to=v+key-m.key;while(to>7)to-=12;while(to<-7)to+=12;const l=mod((to-v)*4,7);return{to,d:l+7*Math.round((n*7/12-l)/7)}},keyIn=(y,c)=>keyAt(m,y,c+.5),out=new Map();
  for(let s=0;s<ROWS;s++){const y=sys(m,s),base=bass(m,s)?26:38,bars=m.items.filter(i=>i.k==='bar'&&i.y===y).map(i=>i.c);let bar=-1,was={},now={};
    for(const i of m.items.filter(i=>i.k==='n'&&i.s===s).sort((a,b)=>a.c-b.c)){const b=bars.filter(c=>c<=i.c).length;if(b!==bar){bar=b;was={};now={}}
      const v=keyIn(y,i.c),{to,d}=move(v),t=base-i.p,A=i.a?{b:-1,n:0,'#':1}[i.a]:was[t]??sigOf(t,v);if(i.a)was[t]=A;
      const S=semis(t)+A+n;let u=t+d,B=S-semis(u);if(Math.abs(B)>1){u+=Math.sign(B);B=S-semis(u)}
      const a=i.a||(now[u]??sigOf(u,to))!==B?ACC[B]:'',p=base-u;if(p<-9||p>17)return null;if(a)now[u]=B;out.set(i,{...i,p,a})}}
  const name=(root,acc,{to,d})=>{const l=LET.indexOf(root),S=SEMI[l]+(/[b♭]/.test(acc)?-1:/[#♯]/.test(acc)?1:0)+n,al=u=>mod(S-SEMI[mod(u,7)]+6,12)-6;let u=l+d;const odd=u=>/E1|B1|C-1|F-1/.test(LET[mod(u,7)]+al(u))&&al(u)!==sigOf(u,to);
    if(Math.abs(al(u))>1||odd(u))u=[u+1,u-1].filter(z=>!odd(z)).sort((a,b)=>Math.abs(al(a))-Math.abs(al(b)))[0];return LET[mod(u,7)]+(al(u)<0?'b':al(u)>0?'#':'')};
  return{...m,key:move(m.key).to,items:m.items.map(i=>{if(i.k==='n')return out.get(i);if(i.k==='key')return{...i,v:move(i.v).to};
    if(i.k!=='txt')return{...i};const mv=move(keyIn(sys(m,i.s),i.c));return{...i,t:chordText(i.t,(r,a)=>name(r,a,mv))}})}}
/* dir：0 就近，1 往高，-1 往低 */
function transpose(m,key,dir=0){
  const up=mod((key-m.key)*7,12),near=up>6?up-12:up,far=near>0?near-12:near+12;if(!up)return key===m.key?m:shiftBy(m,key,0);
  return dir>0?shiftBy(m,key,up):dir<0?shiftBy(m,key,up-12):shiftBy(m,key,near)||shiftBy(m,key,far)}

const blank=(key=0,v=2)=>({v,...(v===2?{g:1}:{}),style:'treble',key,time:'4/4',items:[]});
/* 备份文件可能被改过，只收认得的内容 */
function clean(m){
  if(!m||typeof m!=='object'||!Array.isArray(m.items))return null;const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b,o=blank(int(m.key,-7,7)?m.key:0,m.v===2?2:1);if(!m.g)delete o.g;
  if(['treble','bass','piano'].includes(m.style))o.style=m.style;o.time=/^\d{1,2}\/\d{1,2}$/.test(m.time)?m.time:'';const Y=ROWS/per(o)-1,D=[1,2,4,8,16];
  for(const i of m.items){if(!i||!int(i.c,0,N))continue;const was=o.items.length;
    if(i.k==='n'&&int(i.s,0,ROWS-1)&&int(i.p,-9,17)&&D.includes(i.d))o.items.push({k:'n',s:i.s,c:i.c,p:i.p,d:i.d,dot:!!i.dot,a:['#','b','n'].includes(i.a)?i.a:'',t:!!i.t});
    else if(i.k==='r'&&int(i.s,0,ROWS-1)&&D.includes(i.d))o.items.push({k:'r',s:i.s,c:i.c,d:i.d,dot:!!i.dot});
    else if(i.k==='bar'&&int(i.y,0,Y))o.items.push({k:'bar',y:i.y,c:i.c,end:!!i.end,...(i.dbl?{dbl:true}:{})});
    else if(i.k==='key'&&int(i.y,0,Y)&&int(i.v,-7,7))o.items.push({k:'key',y:i.y,c:i.c,v:i.v});
    else if(i.k==='txt'&&int(i.s,0,ROWS-1)&&typeof i.t==='string'&&i.t)o.items.push({k:'txt',s:i.s,c:i.c,t:i.t.slice(0,60)});
    else if(i.k==='lyr'&&int(i.s,0,ROWS-1)&&typeof i.t==='string'&&i.t)o.items.push({k:'lyr',s:i.s,c:i.c,t:i.t.slice(0,40)});
    if(o.items.length>was&&Number.isFinite(i.o)&&i.o)o.items[was].o=clamp(i.o,-.5,.5)}
  if(m.head&&typeof m.head==='object'){o.head={};for(const k of['t','m','l','r'])if(typeof m.head[k]==='string')o.head[k]=m.head[k].slice(0,120)}
  return o}
return{W,H,N,hit,draw,transpose,syllables,blank,clean,colX:(m,y,c)=>(use(m),colX(m,y,c)),yOf:(m,s,p)=>(use(m),top(s)+p*SP/2)}})();
