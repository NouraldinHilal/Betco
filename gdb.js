/* GitHub Pages data source: the archive is every Excel file in the repo's logs/ folder.
   Read-only stand-in for the app's db (same doc/collection shape). Only the repo owner can add files. */
(function(){
'use strict';
const host=location.hostname,seg=location.pathname.split('/').filter(Boolean);
const OWNER_GH=/\.github\.io$/i.test(host)?host.split('.')[0]:'NouraldinHilal';
const REPO=/\.github\.io$/i.test(host)&&seg.length?seg[0]:'Betco-';
const API=`https://api.github.com/repos/${OWNER_GH}/${REPO}/contents/`;
const docs=new Map(),cols={};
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
    metas.push(m);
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
let ready=null;
window.LDB={
  doc(p){return {get:async()=>{if(p.startsWith('log'))await (ready||(ready=build()));const v=docs.get(p);return {exists:v!==undefined,data:()=>v}},
    set:async()=>{throw new Error('التعديل من GitHub بس')}}},
  collection(c){return {get:async()=>{
    if(c==='logs'){await (ready||(ready=build()));return {docs:cols.logs||[]}}
    if(c==='notes')return {docs:await notes()};
    return {docs:[]}}}}
};
})();
