/* GitHub Pages data source: the archive is every Excel file in the repo's logs/ folder.
   Read-only stand-in for the app's db (same doc/collection shape). Only the repo owner can add files. */
(function(){
'use strict';
const host=location.hostname,seg=location.pathname.split('/').filter(Boolean);
const OWNER_GH=/\.github\.io$/i.test(host)?host.split('.')[0]:'NouraldinHilal';
const REPO=/\.github\.io$/i.test(host)&&seg.length?seg[0]:'Betco';
const API=`https://api.github.com/repos/${OWNER_GH}/${REPO}/contents/`;
const docs=new Map(),cols={},fmap={};
const note=t=>{const e=document.getElementById('upN');if(e)e.textContent=t};
const KEY=r=>/unspecified/i.test(r.no)?r.no+'|'+r.ds:r.no;
const toArr=r=>[r.no,r.status,r.rv==null?null:r.rv,r.pk,r.fr==null?null:String(r.fr),r.ds==null?null:String(r.ds),r.sd||null,r.rd||null,r.dd||null];
/* small IndexedDB cache so each file is read and matched once per device */
const idb=()=>new Promise((ok,no)=>{if(!window.indexedDB)return no(new Error('no idb'));const r=indexedDB.open('betco-site',1);r.onupgradeneeded=()=>r.result.createObjectStore('c');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function cget(k){try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('c').objectStore('c').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(undefined)})}catch(e){return undefined}}
async function cset(k,v){try{const d=await idb();await new Promise(ok=>{const t=d.transaction('c','readwrite');t.objectStore('c').put(v,k);t.oncomplete=ok;t.onerror=ok})}catch(e){}}
async function list(dir){
  const lk='betco-ls-'+dir;
  try{const r=await fetch(API+dir+'?ref=main&t='+Math.floor(Date.now()/60000),{headers:{Accept:'application/vnd.github+json'}});
    if(r.status===404)return [];
    if(!r.ok)throw new Error('HTTP '+r.status);
    const j=await r.json();try{localStorage.setItem(lk,JSON.stringify(j))}catch(e){}return j;
  }catch(e){try{const c=localStorage.getItem(lk);if(c)return JSON.parse(c)}catch(_){}throw e}
}
async function getBuf(f){
  for(const u of [f.path.split('/').map(encodeURIComponent).join('/')+'?v='+f.sha.slice(0,8),f.download_url]){
    if(!u)continue;try{const r=await fetch(u);if(r.ok)return await r.arrayBuffer()}catch(e){}}
  throw new Error('تعذر تنزيل '+f.name);
}
const loadX=()=>window.XLSX?Promise.resolve():new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='xlsx.mini.min.js';sc.onload=ok;sc.onerror=()=>no(new Error('xlsx'));document.head.appendChild(sc)});
let M=null;
async function readOne(f,D){
  const ck='f2:'+f.path+'@'+f.sha+(D.ownKey&&D.ownKey!=='#'?'@'+D.ownKey:'');const c=await cget(ck);if(c)return c;
  await loadX();
  const wb=XLSX.read(await getBuf(f),{cellDates:true});
  let got=null,err=null;
  for(const nm of wb.SheetNames){try{got=PROC.rowsFromAOA(XLSX.utils.sheet_to_json(wb.Sheets[nm],{header:1,raw:true,defval:null}));break}catch(e){err=e}}
  if(!got)throw err||new Error('الملف فارغ');
  if(!M)M=PROC.make(D);
  const reqs=got.rows.map(M.one);
  let date='';for(const r of got.rows){for(const x of [r.rd,r.sd])if(x&&/^\d{4}-\d\d-\d\d/.test(x)&&x>date)date=String(x).slice(0,10)}
  const out={rows:got.rows.map(toArr),date,stats:PROC.stats(D,reqs),k:reqs.map(r=>[KEY(r),r.st,r.rv==null?null:r.rv,r.no,r.ds])};
  await cset(ck,out);return out;
}
function diff(oldK,newK){const m=new Map(oldK.map(x=>[x[0],x]));const nw=[],ch=[],seen=new Set();
  for(const x of newK){seen.add(x[0]);const o=m.get(x[0]);if(!o)nw.push(x);else if(o[1]!==x[1]||o[2]!==x[2])ch.push([x[3],o[1],x[1],x[4]])}
  const rm=oldK.filter(x=>!seen.has(x[0]));
  return {nw:nw.slice(0,1500).map(x=>[x[3],x[1],x[4]]),ch:ch.slice(0,1500),rm:rm.slice(0,500).map(x=>[x[3],x[1],x[4]]),n:[nw.length,ch.length,rm.length]};}
const dmy=s=>s.slice(8,10)+'-'+s.slice(5,7)+'-'+s.slice(0,4);
/* date written in the file name: 23-12-2026 or 2026-12-23 */
function nameDay(n){let m=n.match(/(\d{4})[-_. ](\d{1,2})[-_. ](\d{1,2})(?!\d)/);if(m)m=[0,m[1],m[2],m[3]];else{m=n.match(/(?:^|\D)(\d{1,2})[-_. ](\d{1,2})[-_. ](\d{4})/);if(m)m=[0,m[3],m[2],m[1]]}
  if(!m)return '';const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');return isNaN(Date.parse(d))?'':d}
/* last log of each week for the 4 weeks before the newest, then the last log of each month for a year (xs sorted by day) */
function older(xs,newest){
  const pick=new Map(),t=Date.parse(newest);
  for(const x of xs){const d=Date.parse(x.day);pick.set((t-d)/864e5<=28?'w'+Math.floor((d/864e5+4)/7):'m'+x.day.slice(0,7),x)}
  const all=[...pick],m=all.filter(([k])=>k[0]==='m').slice(-12);
  return [...m,...all.filter(([k])=>k[0]==='w')].map(([,x])=>x);
}
async function build(){
  const D=window.__D;if(!D)throw new Error('no data');
  let files=[];try{files=await list('logs')}catch(e){note('⚠ تعذرت قراءة مجلد السجلات حاليًا، والمعروض آخر نسخة مدمجة.');return}
  const cur=files.find(f=>/^current\.txt$/i.test(f.name));
  const xs=files.filter(f=>f.type==='file'&&/\.(xlsx|xlsm|xls|csv)$/i.test(f.name)).map(f=>({f,day:nameDay(f.name)}))
    .sort((a,b)=>a.day.localeCompare(b.day)||a.f.name.localeCompare(b.f.name));
  let pin='';if(cur){try{pin=(await (await fetch(cur.download_url)).text()).trim()}catch(e){}}
  /* a new log lands every day, so: the newest two open the page, then a thinned list of the older ones is added behind it */
  const dated=xs.filter(x=>x.day),first=new Set([...xs.filter(x=>!x.day).slice(-3),...dated.slice(-2),...xs.filter(x=>x.f.name===pin)]);
  const later=older(dated.filter(x=>!first.has(x)),dated.length?dated[dated.length-1].day:'');
  const curD=D.hist.slice(-1)[0],builtK=D.reqs.map(r=>[KEY(r),r.st,r.rv==null?null:r.rv,r.no,r.ds]);
  const got=[];
  const take=async x=>{const f=x.f;
    try{const o=await readOne(f,D);
      if(D.hist.some(h=>h.date===o.date&&h.stats&&h.stats.n===o.rows.length))return; /* same as a built-in log */
      const ver='g'+f.sha.slice(0,10),date=o.date||x.day||new Date().toISOString().slice(0,10);
      docs.set(`logs/${ver}/chunks/c0`,{rows:JSON.stringify(o.rows)});fmap[ver]=f.name;
      const m={ver,asof:dmy(date),date,at:date+'T12:'+String(xs.indexOf(x)).padStart(5,'0'),file:f.name,n:1,count:o.rows.length,stats:JSON.stringify(o.stats),diff:null};
      got.push({m,k:o.k});return m;
    }catch(e){console.warn(f.name,e)}};
  const link=()=>{got.sort((a,b)=>(a.m.date+a.m.at).localeCompare(b.m.date+b.m.at));let pk=builtK;
    for(const g of got){if(g.m.date>=curD.date){g.m.diff=JSON.stringify(Object.assign(diff(pk,g.k),{at:g.m.asof}));pk=g.k}}};
  let i=0;for(const x of first){note(`جارٍ قراءة السجلات… ${++i} من ${first.size}`);await take(x)}
  link();
  cols.logs=got.map(g=>({id:g.m.ver,data:()=>g.m}));
  let curVer=got.length?got[got.length-1].m.ver:null;
  if(pin){const g=got.find(g=>g.m.file===pin);if(g)curVer=g.m.ver;
    const b=D.hist.find(h=>h.file===pin||h.date===pin||h.asof===pin);if(b)curVer=b.ver}
  if(later.length)setTimeout(async()=>{const add=[];for(const x of later){const m=await take(x);if(m)add.push(m)}link();if(add.length&&window.UP&&UP.more)UP.more(add)},3000);
  if(curVer)docs.set('log/meta',{cur:curVer});
  note('');
}
async function notes(){
  const D=window.__D;const out=[];
  try{const r=await fetch(API+'notes.txt?ref=main',{headers:{Accept:'application/vnd.github.raw'}});
    if(!r.ok)return out;const txt=await r.text();
    for(const ln of txt.split(/\r?\n/)){const m=ln.match(/^\s*(\d{4})\D[^:：]*[:：]\s*(.+)$/)||ln.match(/^\s*(\d{4})\s*[:：]\s*(.+)$/);if(!m)continue;
      const p=D.plots.find(p=>p.v.includes(+m[1]));if(p)out.push({id:'p'+p.id,data:()=>({t:m[2].trim(),at:''})})}
  }catch(e){}
  return out;
}

/* ---------- owner mode: writes go to the repo with the owner's own GitHub key (kept only in his browser) ---------- */
const TK='betco-gh-key';
const tok=()=>{try{return localStorage.getItem(TK)||''}catch(e){return ''}};
const b64txt=s=>btoa(unescape(encodeURIComponent(s)));
const b64buf=buf=>{const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
async function gh(path,opt){opt=opt||{};const base=API.replace(/\/contents\/$/,'');const r=await fetch(path?base+'/'+path:base,Object.assign({},opt,{headers:Object.assign({Accept:'application/vnd.github+json',Authorization:'Bearer '+tok()},opt.headers||{})}));
  if(r.status===401)throw new Error('المفتاح غير صالح أو منتهٍ، يُرجى الدخول بمفتاح جديد');
  if(r.status===403)throw new Error('المفتاح لا يملك صلاحية الكتابة على المستودع');
  return r}
async function shaOf(path){const r=await gh('contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref=main');if(r.status===404)return null;if(!r.ok)throw new Error('GitHub '+r.status);return (await r.json()).sha}
async function put(path,b64,msg){
  const sha=await shaOf(path);
  const r=await gh('contents/'+path.split('/').map(encodeURIComponent).join('/'),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({message:msg,content:b64,branch:'main'},sha?{sha}:{}))});
  if(!r.ok){let m='';try{m=(await r.json()).message}catch(e){}throw new Error('GitHub '+r.status+' '+m)}
}
let okP=null;
async function readShared(name,lk){
  try{let c;
    if(tok()&&await GH.check())c=await GH.readData(name);
    else{const r=await fetch(`https://raw.githubusercontent.com/${OWNER_GH}/${REPO}/requests/${name}`);if(!r.ok&&r.status!==404)throw new Error('HTTP '+r.status);c=r.ok?await r.json():null}
    try{localStorage.setItem(lk,JSON.stringify(c))}catch(e){}return c;
  }catch(e){try{return JSON.parse(localStorage.getItem(lk)||'null')}catch(_){return null}}}
const GH={
  get on(){return !!tok()&&GH.ok},ok:false,
  check(){if(!tok())return Promise.resolve(false);
    return okP||(okP=(async()=>{try{const r=await gh('');if(!r.ok)return false;const j=await r.json();GH.ok=!j.permissions||!!(j.permissions.push||j.permissions.admin||j.permissions.maintain);return GH.ok}catch(e){return false}})())},
  async putLog(file){
    const safe=String(file.name).replace(/[\\/:*?"<>|#%]/g,'-');
    let name=safe;if(await shaOf('logs/'+name)){const d=new Date();name=safe.replace(/(\.[^.]+)?$/,m=>' '+d.toISOString().slice(0,16).replace(/[T:]/g,'-')+m)}
    await put('logs/'+name,b64buf(await file.arrayBuffer()),'Log upload: '+name);
    const cs=await shaOf('logs/current.txt');
    if(cs){const r=await gh('contents/logs/current.txt',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Newest log is current again',sha:cs,branch:'main'})});if(!r.ok)throw new Error('GitHub '+r.status)}
    return name;
  },
  async setCurrent(ver){
    const D=window.__D;let name=null;
    const b=D.hist.find(h=>h.ver===ver);if(b)name=b.date;else{const m=fmap[ver];if(m)name=m}
    if(!name)throw new Error('لم يُعثر على هذه النسخة');
    await put('logs/current.txt',b64txt(name+'\n'),'Current log: '+name);
  },
  async setNote(pid,t){
    const D=window.__D;const p=D.plots.find(x=>x.id===pid);if(!p)throw new Error('قطعة غير معروفة');
    let txt='';try{const r=await gh('contents/notes.txt?ref=main',{headers:{Accept:'application/vnd.github.raw'}});if(r.ok)txt=await r.text()}catch(e){}
    const lines=txt.split(/\r?\n/).filter(ln=>{const m=ln.match(/^\s*(\d{4})/);return !(m&&p.v.includes(+m[1]))});
    while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    if(t)lines.push(p.v[0]+': '+t.replace(/\s*\n\s*/g,' '));
    await put('notes.txt',b64txt(lines.join('\n')+'\n'),'Note for plot '+p.v[0]+'-'+p.v[3]);
  },
  /* the list of requests to raise lives on its own branch, so saving it does not republish the site */
  async readData(name){const r=await gh('contents/'+name+'?ref=requests&t='+Date.now());if(r.status===404)return null;if(!r.ok)throw new Error('GitHub '+r.status);
    const j=await r.json();GH.sha[name]=j.sha;return JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\s/g,'')))))},
  sha:{},
  /* items the owner added: everyone needs them to draw the map. The owner reads them fresh, the others through GitHub's file server */
  readCustom:()=>readShared('custom.json','betco-custom'),
  /* revisions submitted on ACC since the last log */
  readSent:()=>readShared('sent.json','betco-sent'),
  async saveData(name,change,msg){
    for(let k=0;;k++){
      delete GH.sha[name];const next=change(await GH.readData(name)),sha=GH.sha[name];
      const r=await gh('contents/'+name,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({message:msg,content:b64txt(JSON.stringify(next,null,1)+'\n'),branch:'requests'},sha?{sha}:{}))});
      if(r.ok)return next;
      if((r.status===409||r.status===422)&&k<2)continue; /* saved from another device a moment ago: apply on the newer copy */
      throw new Error('GitHub '+r.status)}
  },
  /* attachments live in a separate private repository: the owner's key must be allowed on it too */
  async att(path,opt){
    opt=opt||{};const r=await fetch(`https://api.github.com/repos/${OWNER_GH}/Betco-Attachments${path}`,Object.assign({},opt,{headers:Object.assign({Accept:'application/vnd.github+json',Authorization:'Bearer '+tok()},opt.headers||{})}));
    if(r.status===401)throw new Error('المفتاح غير صالح أو منتهٍ، يُرجى الدخول بمفتاح جديد');
    if(r.status===403)throw Object.assign(new Error('المفتاح لا يملك صلاحية على مستودع المرفقات'),{noAccess:true});
    return r},
  async attRepo(){const r=await GH.att('');if(r.status===404)throw Object.assign(new Error('المفتاح لا يملك صلاحية الوصول إلى مستودع المرفقات'),{noAccess:true});if(!r.ok)throw new Error('GitHub '+r.status);
    const j=await r.json();if(!j.private)throw new Error('أصبح مستودع المرفقات عامًا، وتم إيقاف الرفع حتى يعود خاصًا');return j},
  async listAttachments(){await GH.attRepo();const r=await GH.att('/git/trees/main?recursive=1&t='+Date.now());if(!r.ok)throw new Error('GitHub '+r.status);
    return (await r.json()).tree.filter(x=>x.type==='blob'&&/\//.test(x.path)&&!/(^|\/)\./.test(x.path)).map(x=>({n:x.path.split('/').pop(),pk:x.path.split('/')[0],path:x.path,sha:x.sha}))},
  /* short-lived download links for stored attachments, by file name */
  async attLinks(names,pk){
    const have=await GH.listAttachments(),out=[];
    for(const n of names){
      const L=have.filter(f=>f.n===n),f=L.find(f=>f.pk===pk)||L[0];if(!f)throw new Error('الملف '+n+' غير موجود في مستودع المرفقات');
      const r=await GH.att('/contents/'+f.path.split('/').map(encodeURIComponent).join('/')+'?t='+Date.now());if(!r.ok)throw new Error('GitHub '+r.status);
      const j=await r.json();if(!j.download_url)throw new Error('تعذر الحصول على رابط الملف '+n);out.push({name:n,url:j.download_url,size:j.size});
    }
    return out},
  /* returns the name the file was stored under; the same file is not stored twice and a different one never replaces an old one */
  async putAttachment(pk,file){
    const have=await GH.listAttachments(),buf=await file.arrayBuffer(),head=new TextEncoder().encode('blob '+buf.byteLength+'\0'),all=new Uint8Array(head.length+buf.byteLength);
    all.set(head);all.set(new Uint8Array(buf),head.length);
    const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-1',all))].map(b=>b.toString(16).padStart(2,'0')).join('');
    let name=String(file.name).replace(/[\\/:*?"<>|#%]/g,'-').trim();
    const same=have.find(f=>f.sha===sha&&f.n===name);if(same)return same.n;
    if(have.some(f=>f.n===name))name=name.replace(/(\.[^.]+)?$/,m=>' '+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')+m);
    const r=await GH.att('/contents/'+encodeURIComponent(pk)+'/'+encodeURIComponent(name),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'Attachment: '+name,content:b64buf(buf),branch:'main'})});
    if(r.status===404)throw Object.assign(new Error('المفتاح لا يملك صلاحية الكتابة على مستودع المرفقات'),{noAccess:true});
    if(!r.ok){let m='';try{m=(await r.json()).message}catch(e){}throw new Error('الملف '+name+' لم يُرفع (GitHub '+r.status+' '+m+')')}
    return name},
  login(){showLogin()},
  logout(){try{localStorage.removeItem(TK)}catch(e){}location.hash='';location.reload()}
};
window.GH=GH;
function showLogin(){
  if(document.getElementById('ghL'))return;
  const w=document.createElement('div');w.id='ghL';w.setAttribute('role','dialog');w.setAttribute('aria-modal','true');
  w.style.cssText='position:fixed;inset:0;z-index:80;background:rgba(3,8,18,.78);display:flex;align-items:center;justify-content:center;padding:16px';
  w.innerHTML=`<div style="background:var(--bg,#0b1426);color:var(--ink,#e6edf7);border:1px solid var(--line,#22324d);border-radius:14px;max-width:520px;width:100%;padding:20px;font:inherit;direction:rtl">
   <h2 style="margin:0 0 8px;font-size:22px">دخول المالك</h2>
   <p style="margin:0 0 12px;color:var(--mut,#9fb0c8);font-size:14px">أدخل مفتاح GitHub الخاص بك (يبدأ بـ github_pat_). يُحفظ المفتاح في هذا المتصفح فقط، ولا يمكن التعديل بدونه.</p>
   <input id="ghK" type="password" autocomplete="off" placeholder="github_pat_…" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line,#22324d);background:var(--card,#13213a);color:inherit;font:inherit;direction:ltr">
   <div style="display:flex;gap:8px;margin-top:12px;align-items:center"><button type="button" id="ghOK" class="chip">دخول</button><button type="button" id="ghNo" class="chip">إلغاء</button><span id="ghM" style="color:var(--mut,#9fb0c8);font-size:13px"></span></div></div>`;
  document.body.appendChild(w);
  const close=()=>{w.remove();if(location.hash==='#owner')history.replaceState(null,'',location.pathname)};
  w.querySelector('#ghNo').onclick=close;
  w.querySelector('#ghOK').onclick=async()=>{const k=w.querySelector('#ghK').value.trim();const m=w.querySelector('#ghM');if(!k)return;
    m.textContent='جارٍ التحقق من المفتاح…';
    try{localStorage.setItem(TK,k)}catch(e){}okP=null;
    if(await GH.check()){m.textContent='تم ✓';history.replaceState(null,'',location.pathname);setTimeout(()=>location.reload(),400)}
    else{try{localStorage.removeItem(TK)}catch(e){}okP=null;m.textContent='المفتاح غير صالح أو لا يملك صلاحية الكتابة على Betco-'}};
}
const wantLogin=location.hash==='#owner';
window.addEventListener('DOMContentLoaded',()=>{
  if(wantLogin&&!tok())showLogin();
  /* inside the installed app there is no address bar: tap the title 5 times to open the owner sign-in */
  let taps=0,tt=0;const h1=document.querySelector('h1');
  if(h1)h1.addEventListener('click',()=>{const n=Date.now();taps=n-tt<700?taps+1:1;tt=n;if(taps>=5){taps=0;if(!tok())showLogin();}});
  GH.check().then(ok=>{if(!ok)return;const h=document.querySelector('.htools');if(!h)return;
    const b=document.createElement('button');b.type='button';b.className='chip';b.id='outB';b.title='خروج المالك';b.textContent='خروج المالك';b.onclick=()=>GH.logout();h.before(b)});
});

/* a page left open picks up a new log by itself: every push republishes the site, which changes Last-Modified */
(function(){
  let seen='',last=Date.now(),busy=false;
  for(const e of ['pointerdown','keydown','wheel','touchmove'])addEventListener(e,()=>{last=Date.now()},{passive:true});
  const open=()=>['ud','kd','hs','rep','rq','mg'].some(i=>{const e=document.getElementById(i);return e&&!e.hidden})||!!document.getElementById('ghL')||!!(window.NR&&NR.dirty())||/^(TEXTAREA|INPUT)$/.test((document.activeElement||{}).tagName||'');
  async function look(){
    if(busy||document.hidden||!/^https?:$/.test(location.protocol))return;busy=true;
    try{const r=await fetch('index.html',{method:'HEAD',cache:'no-store'});const v=r.ok&&r.headers.get('last-modified');
      if(v){if(!seen)seen=v;else if(v!==seen){
        if(!open()&&Date.now()-last>60000)return location.reload();
        if(!document.getElementById('newB')){const h=document.querySelector('.htools');if(h){const b=document.createElement('button');b.type='button';b.id='newB';b.className='chip';b.style.borderColor='var(--A)';b.textContent='⬇ يتوفر تحديث جديد، اضغط لعرضه';b.onclick=()=>location.reload();h.prepend(b)}}
      }}
    }catch(e){}finally{busy=false}
  }
  look();setInterval(look,3e5);document.addEventListener('visibilitychange',look);
})();

let ready=null;
window.LDB={
  doc(p){return {get:async()=>{if(p.startsWith('log'))await (ready||(ready=build()));const v=docs.get(p);return {exists:v!==undefined,data:()=>v}},
    set:async v=>{if(!GH.on)throw new Error('التعديل متاح للمالك فقط');
      if(p==='log/meta')return GH.setCurrent(v.cur);
      const m=p.match(/^notes\/p(\d+)$/);if(m)return GH.setNote(+m[1],v.t||'');
      throw new Error('غير مدعوم')}}},
  collection(c){return {get:async()=>{
    if(c==='logs'){await (ready||(ready=build()));return {docs:cols.logs||[]}}
    if(c==='notes')return {docs:await notes()};
    return {docs:[]}}}}
};
})();
