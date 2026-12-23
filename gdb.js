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
  throw new Error('ما قدرتش أنزّل '+f.name);
}
const loadX=()=>window.XLSX?Promise.resolve():new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='xlsx.mini.min.js';sc.onload=ok;sc.onerror=()=>no(new Error('xlsx'));document.head.appendChild(sc)});
let M=null;
async function readOne(f,D){
  const ck='f:'+f.path+'@'+f.sha;const c=await cget(ck);if(c)return c;
  await loadX();
  const wb=XLSX.read(await getBuf(f),{cellDates:true});
  let got=null,err=null;
  for(const nm of wb.SheetNames){try{got=PROC.rowsFromAOA(XLSX.utils.sheet_to_json(wb.Sheets[nm],{header:1,raw:true,defval:null}));break}catch(e){err=e}}
  if(!got)throw err||new Error('الملف فاضي');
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
async function build(){
  const D=window.__D;if(!D)throw new Error('no data');
  let files=[];try{files=await list('logs')}catch(e){note('⚠ ما قدرتش أقرا فولدر اللوجات دلوقتي، ظاهر آخر نسخة مدمجة.');return}
  const cur=files.find(f=>/^current\.txt$/i.test(f.name));
  const xs=files.filter(f=>f.type==='file'&&/\.(xlsx|xlsm|xls|csv)$/i.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name));
  const got=[];
  for(let i=0;i<xs.length;i++){const f=xs[i];
    note(`جاري قراءة اللوجات… ${i+1} من ${xs.length}`);
    try{const o=await readOne(f,D);
      if(D.hist.some(h=>h.date===o.date&&h.stats&&h.stats.n===o.rows.length))continue; /* same as a built-in log */
      got.push({f,o});}catch(e){console.warn(f.name,e)}}
  got.sort((a,b)=>(a.o.date||'').localeCompare(b.o.date||'')||a.f.name.localeCompare(b.f.name));
  let prevK=D.reqs.map(r=>[KEY(r),r.st,r.rv==null?null:r.rv,r.no,r.ds]);const curD=D.hist.slice(-1)[0];
  const metas=[];
  got.forEach(({f,o},i)=>{
    const ver='g'+f.sha.slice(0,10),date=o.date&&o.date>=curD.date?o.date:(o.date||new Date().toISOString().slice(0,10));
    const at=date+'T12:00:'+String(i).padStart(2,'0')+'Z';
    const dz=Object.assign(diff(prevK,o.k),{at:dmy(date)});prevK=o.k;
    docs.set(`logs/${ver}/chunks/c0`,{rows:JSON.stringify(o.rows)});
    const m={ver,asof:dmy(date),date,at,file:f.name,n:1,count:o.rows.length,stats:JSON.stringify(o.stats),diff:JSON.stringify(dz)};
    metas.push(m);fmap[ver]=f.name;
  });
  cols.logs=metas.map(m=>({id:m.ver,data:()=>m}));
  let curVer=metas.length?metas[metas.length-1].ver:null;
  if(cur){try{const t=(await (await fetch(cur.download_url)).text()).trim();
    const hit=xs.find(f=>f.name===t);if(hit){const v='g'+hit.sha.slice(0,10);if(metas.some(m=>m.ver===v))curVer=v}
    const b=D.hist.find(h=>h.file===t||h.date===t||h.asof===t);if(b)curVer=b.ver;}catch(e){}}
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
  if(r.status===401)throw new Error('المفتاح مش شغال أو انتهى، ادخل بمفتاح جديد');
  if(r.status===403)throw new Error('المفتاح ملوش صلاحية كتابة على المستودع');
  return r}
async function shaOf(path){const r=await gh('contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref=main');if(r.status===404)return null;if(!r.ok)throw new Error('GitHub '+r.status);return (await r.json()).sha}
async function put(path,b64,msg){
  const sha=await shaOf(path);
  const r=await gh('contents/'+path.split('/').map(encodeURIComponent).join('/'),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({message:msg,content:b64,branch:'main'},sha?{sha}:{}))});
  if(!r.ok){let m='';try{m=(await r.json()).message}catch(e){}throw new Error('GitHub '+r.status+' '+m)}
}
let okP=null;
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
    if(!name)throw new Error('النسخة دي مش لاقيها');
    await put('logs/current.txt',b64txt(name+'\n'),'Current log: '+name);
  },
  async setNote(pid,t){
    const D=window.__D;const p=D.plots.find(x=>x.id===pid);if(!p)throw new Error('بلوت مش معروف');
    let txt='';try{const r=await gh('contents/notes.txt?ref=main',{headers:{Accept:'application/vnd.github.raw'}});if(r.ok)txt=await r.text()}catch(e){}
    const lines=txt.split(/\r?\n/).filter(ln=>{const m=ln.match(/^\s*(\d{4})/);return !(m&&p.v.includes(+m[1]))});
    while(lines.length&&!lines[lines.length-1].trim())lines.pop();
    if(t)lines.push(p.v[0]+': '+t.replace(/\s*\n\s*/g,' '));
    await put('notes.txt',b64txt(lines.join('\n')+'\n'),'Note for plot '+p.v[0]+'-'+p.v[3]);
  },
  /* raise list (queue.json): the owner reads the live copy, everyone else the published one */
  async getQueue(){
    if(await GH.check()){const r=await gh('contents/queue.json?ref=main&t='+Date.now(),{headers:{Accept:'application/vnd.github.raw'}});if(r.status===404)return '[]';if(!r.ok)throw new Error('GitHub '+r.status);return (await r.text())||'[]'}
    const r=await fetch('queue.json?t='+Math.floor(Date.now()/60000));return r.ok?(await r.text())||'[]':'[]'},
  setQueue(txt){return put('queue.json',b64txt(txt+'\n'),'Raise list update')},
  login(){showLogin()},
  logout(){try{localStorage.removeItem(TK)}catch(e){}location.hash='';location.reload()}
};
window.GH=GH;
function showLogin(){
  if(document.getElementById('ghL'))return;
  const w=document.createElement('div');w.id='ghL';w.setAttribute('role','dialog');w.setAttribute('aria-modal','true');
  w.style.cssText='position:fixed;inset:0;z-index:80;background:rgba(3,8,18,.78);display:flex;align-items:center;justify-content:center;padding:16px';
  w.innerHTML=`<div style="background:var(--bg,#0b1426);color:var(--ink,#e6edf7);border:1px solid var(--line,#22324d);border-radius:14px;max-width:520px;width:100%;padding:20px;font:inherit;direction:rtl">
   <h2 style="margin:0 0 8px;font-size:22px">🔑 دخول المالك</h2>
   <p style="margin:0 0 12px;color:var(--mut,#9fb0c8);font-size:14px">حط مفتاح GitHub بتاعك (بيبدأ بـ github_pat_). بيتحفظ في المتصفح ده بس، ومحدش غيرك يقدر يعدّل من غيره.</p>
   <input id="ghK" type="password" autocomplete="off" placeholder="github_pat_…" style="width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid var(--line,#22324d);background:var(--card,#13213a);color:inherit;font:inherit;direction:ltr">
   <div style="display:flex;gap:8px;margin-top:12px;align-items:center"><button type="button" id="ghOK" class="chip">دخول</button><button type="button" id="ghNo" class="chip">إلغاء</button><span id="ghM" style="color:var(--mut,#9fb0c8);font-size:13px"></span></div></div>`;
  document.body.appendChild(w);
  const close=()=>{w.remove();if(location.hash==='#owner')history.replaceState(null,'',location.pathname)};
  w.querySelector('#ghNo').onclick=close;
  w.querySelector('#ghOK').onclick=async()=>{const k=w.querySelector('#ghK').value.trim();const m=w.querySelector('#ghM');if(!k)return;
    m.textContent='بتأكد من المفتاح…';
    try{localStorage.setItem(TK,k)}catch(e){}okP=null;
    if(await GH.check()){m.textContent='تمام ✓';history.replaceState(null,'',location.pathname);setTimeout(()=>location.reload(),400)}
    else{try{localStorage.removeItem(TK)}catch(e){}okP=null;m.textContent='المفتاح ده مش شغال أو ملوش صلاحية كتابة على Betco-'}};
}
const wantLogin=location.hash==='#owner';
window.addEventListener('DOMContentLoaded',()=>{
  if(wantLogin&&!tok())showLogin();
  /* inside the installed app there is no address bar: tap the title 5 times to open the owner sign-in */
  let taps=0,tt=0;const h1=document.querySelector('h1');
  if(h1)h1.addEventListener('click',()=>{const n=Date.now();taps=n-tt<700?taps+1:1;tt=n;if(taps>=5){taps=0;if(!tok())showLogin();}});
  GH.check().then(ok=>{if(!ok)return;const h=document.querySelector('.htools');if(!h)return;
    const b=document.createElement('button');b.type='button';b.className='chip';b.textContent='🔓 خروج المالك';b.onclick=()=>GH.logout();h.appendChild(b)});
});

let ready=null;
window.LDB={
  doc(p){return {get:async()=>{if(p==='rq/q'){const t=await GH.getQueue();return {exists:true,data:()=>({items:t})}}if(p.startsWith('log'))await (ready||(ready=build()));const v=docs.get(p);return {exists:v!==undefined,data:()=>v}},
    set:async v=>{if(!GH.on)throw new Error('التعديل للمالك بس');
      if(p==='log/meta')return GH.setCurrent(v.cur);
      if(p==='rq/q')return GH.setQueue(v.items);
      const m=p.match(/^notes\/p(\d+)$/);if(m)return GH.setNote(+m[1],v.t||'');
      throw new Error('مش مدعوم')}}},
  collection(c){return {get:async()=>{
    if(c==='logs'){await (ready||(ready=build()));return {docs:cols.logs||[]}}
    if(c==='notes')return {docs:await notes()};
    return {docs:[]}}}}
};
})();
