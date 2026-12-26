/* Turns rows of the ACC WIR log into the app's request records.
   A port of parse3.py + match.py + build.py (rules) so a new log can be loaded in the page. */
(function(root){
'use strict';
const STOP=new Set('villa villas no nos at for of the and located from to in on cluster with all including a an by'.split(' '));
const LV={'3.20':'first','6.50':'roof','9.60':'upper'};
function norm(s){
  s=String(s).toLowerCase().replace(/\u00a0/g,' ');
  const W={'1':'one','2':'two','3':'three','4':'four'};
  s=s.replace(/elevation\s*(\d)/g,(m,a)=>' elev'+(W[a]||'x')+' ');
  s=s.replace(/\+?\(?\s*\+?(3\.20|6\.50|9\.60)\s*\)?/g,(m,a)=>' lvl'+LV[a]+' ');
  s=s.replace(/-0\.05/g,' lvlsog ');
  s=s.split('1st').join(' first ').split('2nd').join(' second ').split('gf').join(' ground ').split('tast').join('test');
  s=s.replace(/\d+/g,' ');
  let toks=(s.match(/[a-z][a-z0-9]+/g)||[]).filter(t=>!STOP.has(t));
  return toks.map(t=>t.endsWith('s')&&t.length>4?t.slice(0,-1):t);
}
function lev1(a,b){
  a=String(a);b=String(b);
  if(a===b)return true;
  if(Math.abs(a.length-b.length)>1)return false;
  if(a.length===b.length){
    for(let i=0;i<a.length-1;i++)if(a.slice(0,i)+a[i+1]+a[i]+a.slice(i+2)===b)return true;
    let d=0;for(let i=0;i<a.length;i++)if(a[i]!==b[i])d++;return d===1;
  }
  if(a.length<b.length){const t=a;a=b;b=t}
  for(let i=0;i<a.length;i++)if(a.slice(0,i)+a.slice(i+1)===b)return true;
  return false;
}
function make(D){
  const v2c={},v2p={},cl2v={},plots=D.plots;
  for(const p of plots)for(const v of p.v){v2c[v]=p.c;v2p[v]=p.id;(cl2v[p.c]||(cl2v[p.c]=[])).push(v)}
  const VALID=n=>Object.prototype.hasOwnProperty.call(v2c,n);
  function parse(desc){
    const s=String(desc).replace(/\u00a0/g,' ');
    let s2=s.replace(/\(\s*[+-]?\d+\.\d+\s*\)/g,'');
    s2=s2.replace(/[+-]?(?<!\d)\d{1,2}\.\d+/g,''); /* levels only: "1335.1336" is two villas */
    s2=s2.replace(/(CPR|NCR|SOR|SI|RFI)[\s\-#.No]*\d+/gi,'');
    const m=/cluster\s*[\(\-:#]?\s*(\d{2})\b/i.exec(s2);
    const clus=m?+m[1]:null;
    const allc=new Set();
    if(m){for(const x of s2.slice(m.index).matchAll(/(?<!\d)(7[6-9]|8\d|9[01])(?!\d)/g))allc.add(+x[1])}
    const rng=new Set();
    for(const x of s2.matchAll(/(\d{3,5})\s*(?:to|:|till|until|-|–|~)\s*(\d{3,5})/gi)){
      const a=+x[1],b=+x[2];
      if(VALID(a)&&VALID(b)&&b-a>0&&b-a<=60)for(let y=a;y<=b;y++)if(VALID(y))rng.add(y);
    }
    const toks=(s2.match(/\d{3,5}/g)||[]).map(Number);
    const valid=toks.filter(VALID);
    const cnt={};for(const t of valid)cnt[v2c[t]]=(cnt[v2c[t]]||0)+1;
    let tc=clus;
    const ks=Object.keys(cnt);
    if(ks.length){
      let mc=null,mx=-1;for(const t of valid){const c=v2c[t];if(cnt[c]>mx){mx=cnt[c];mc=c}}
      if(!(clus in cl2v)||!cnt[clus])tc=mc;
    }
    const vs=new Set(rng),bad=[];let fixed=0;
    for(const t of toks){
      if(VALID(t)&&(tc==null||v2c[t]===tc||allc.has(v2c[t])||rng.size)){vs.add(t);continue}
      let cands=(cl2v[tc]||[]).filter(v=>lev1(t,v));
      if(cands.length>1){
        const pl=new Set(valid.filter(x=>v2c[x]===tc).map(x=>v2p[x]));
        const c2=cands.filter(c=>pl.has(v2p[c])&&!toks.includes(c)&&!vs.has(c));
        if(c2.length)cands=c2;
      }
      if(cands.length&&t>=100){vs.add(cands[0]);fixed=1}
      else if(VALID(t))vs.add(t);
      else bad.push(t);
    }
    if(bad.length&&vs.size){
      for(const p of new Set([...vs].map(v=>v2p[v]))){
        const miss=plots[p].v.filter(x=>!vs.has(x));
        if(miss.length&&miss.length<=bad.length){miss.forEach(x=>vs.add(x));fixed=1}
      }
    }
    /* "1105,1105,1107,1108": one villa of the plot typed twice, so the fourth is the one left out */
    if(toks.length===4&&vs.size===3&&new Set(toks).size===3){const ps=new Set([...vs].map(v=>v2p[v]));
      if(ps.size===1){vs.clear();plots[[...ps][0]].v.forEach(x=>vs.add(x));fixed=1}}
    let how=vs.size?'villas':null;
    if(!vs.size&&clus in cl2v){cl2v[clus].forEach(x=>vs.add(x));how='cluster'}
    return {v:[...vs].sort((a,b)=>a-b),cl:clus,how,fixed};
  }
  const idf=D.mdl.idf,TT=D.mdl.T;
  function vec(toks){const c={};for(const t of toks)c[t]=(c[t]||0)+1;const v={};let n=0;for(const k in c){v[k]=c[k]*(idf[k]!=null?idf[k]:1);n+=v[k]*v[k]}n=Math.sqrt(n)||1;for(const k in v)v[k]/=n;return v}
  const TV=TT.map(t=>vec(t.tk));
  function best(desc,pkg){
    const v=vec(norm(desc));let bs=-1,bi=-1;
    TT.forEach((t,i)=>{let s=0;const tv=TV[i];for(const k in v)if(tv[k])s+=v[k]*tv[k];if(t.pk!==pkg)s*=0.6;
      if(s>bs||(s===bs&&t.id>bi)){bs=s;bi=t.id}});
    return [bs,bi];
  }
  const FLORD=['GF','FF','AN','UR'];
  const FLOORS={120:['GF','FF','AN'],121:['GF','FF','AN'],140:['GF','FF','AN','UR'],106:['GF','FF','AN'],72:['GF','FF','AN','UR']};
  const vid=(b,f)=>1000+b*10+FLORD.indexOf(f);
  function floors(d){
    d=d.toLowerCase().replace(/level\s*\([^)]*\)/g,'');
    d=d.replace(/first fix|second fix|first coat|first course|1st coat/g,' ');
    d=d.replace(/upper\s*roof/g,' URF ');
    const f=new Set();
    if(/\bground\b|\bgf\b/.test(d))f.add('GF');
    if(/\bfirst\b|\b1st\b|\bff\b/.test(d))f.add('FF');
    if(/annex|\broof\b/.test(d))f.add('AN');
    if(d.includes('URF'))f.add('UR');
    return f;
  }
  function rules(desc,tid){
    const d=desc.toLowerCase().replace(/\s+/g,' ');let ts;
    if(d.includes('survey')&&d.includes('column')&&d.includes('foundation'))ts=[14];
    else if(d.includes('survey')&&d.includes('pc raft'))ts=[0];
    else if(d.includes('top reinforcement')&&d.includes('upper roof'))ts=[44];
    else if(d.includes('pour')&&d.includes('column')&&d.includes('marginal'))ts=[11,15];
    else if(d.includes('pour')&&d.includes('inverted'))ts=[24,27];
    else if(d.includes('second fix')&&d.includes('facade'))ts=[135];
    else if(d.includes('second fix')&&(d.includes('all systems')||d.includes('cable wiring'))&&(tid===143||tid===144))ts=[tid,137,138,139];
    else if(d.includes('anti-termite')&&d.includes('pc raft'))ts=[0,1];
    else ts=tid>=0?[tid]:[];
    const out=[];
    for(const t of ts){
      if(FLOORS[t]){const f0=floors(d);let fl=new Set(FLOORS[t].filter(x=>f0.has(x)));if(!fl.size)fl=new Set(FLOORS[t]);
        for(const f of FLOORS[t])if(fl.has(f))out.push(vid(t,f));}
      else out.push(t);
    }
    return out;
  }
  const ST={'Required - Waiting for submission':'C','Open - In review':'IR','Open - Submitted':'SB','Open - Reviewed':'IR'};
  const seq=n=>{const m=/(\d+)\s*$/.exec(String(n));return m?+m[1]:0};
  const KEYS={};
  /* row: {no,status,rv,pk,fr,ds,sd,rd,dd} -> request */
  function one(r){
    const desc=r.ds==null||r.ds===''?'nan':String(r.ds);
    let st=ST[r.status]||null;
    if(r.status==='Closed')st=r.fr!=null&&String(r.fr).trim()!==''?String(r.fr).trim():'A';
    if(!st)st=String(r.status||'').trim()||'SB';
    const P=parse(desc);
    const k=norm(desc).join(' '),mine=D.own&&D.own.get(k);
    const [sc,bt]=mine!=null?[1,mine]:best(desc,String(r.pk));
    const ts=mine!=null?[mine]:rules(desc,sc>=0.4?bt:-1);
    if(!(k in KEYS))KEYS[k]=Object.keys(KEYS).length;
    const o={k:KEYS[k],fx:P.fixed,no:String(r.no),st,rv:+r.rv||0,pk:String(r.pk),ds:desc.replace(/\s+/g,' ').trim(),v:P.v,t:ts.length?ts[0]:-1,ts,q:seq(r.no),cl:P.cl,how:P.how};
    if(r.sd)o.sd=r.sd;if(r.rd)o.rd=r.rd;if(r.dd)o.dd=r.dd;
    return o;
  }
  return {one,parse,best,rules,norm};
}
/* header detection for the ACC export */
const HD={no:/^(number|no\.?|#|wir\s*no|submittal\s*#?|رقم)/i,status:/^status|الحالة/i,rv:/^rev(ision)?/i,pk:/^package|^section|^spec/i,fr:/final\s*response|response$|^code$/i,ds:/^description|^title|الوصف/i,
  sd:/submit(ted)?\s*(on|date)?|sent\s*(date|on)|^created|issue(d)?\s*date|تاريخ\s*التقديم/i,rd:/respon(se|ded)\s*(date|on)|closed\s*(date|on)|returned|^updated|تاريخ\s*الرد/i,dd:/due|required\s*(by|date)|تاريخ\s*الاستحقاق/i};
function mapHeaders(hs){
  const m={};
  hs.forEach((h,i)=>{const s=String(h||'').trim();for(const k in HD){if(m[k]==null&&HD[k].test(s)&&!(k==='fr'&&/date/i.test(s))&&!(k==='status'&&/date/i.test(s))){m[k]=i;break}}});
  return m;
}
function toISO(x){
  if(x==null||x==='')return null;
  if(x instanceof Date&&!isNaN(x))return x.toISOString().slice(0,10);
  if(typeof x==='number'&&x>20000&&x<80000){const d=new Date(Math.round((x-25569)*864e5));return d.toISOString().slice(0,10)}
  const s=String(x).trim();let m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  m=/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/.exec(s);if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const MO={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
  m=/^(\w{3})\w*\s+(\d{1,2}),?\s+(\d{4})/.exec(s);if(m&&MO[m[1].toLowerCase()])return `${m[3]}-${String(MO[m[1].toLowerCase()]).padStart(2,'0')}-${m[2].padStart(2,'0')}`;
  m=/^(\d{1,2})[\s\-](\w{3})\w*[\s\-,]+(\d{4})/.exec(s);if(m&&MO[m[2].toLowerCase()])return `${m[3]}-${String(MO[m[2].toLowerCase()]).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  return null;
}
/* aoa: array of arrays (first non-empty row with "Number"/"Description" is the header) */
function rowsFromAOA(aoa){
  let hi=aoa.findIndex(r=>r&&r.some(c=>/^number$/i.test(String(c||'').trim()))&&r.some(c=>/description|title/i.test(String(c||''))));
  if(hi<0)throw new Error('لم يُعثر على صف العناوين (Number و Description) في الملف');
  const m=mapHeaders(aoa[hi]);
  for(const k of ['no','status','ds'])if(m[k]==null)throw new Error('عمود غير موجود في الملف: '+{no:'Number',status:'Status',ds:'Description'}[k]);
  const out=[];
  for(const r of aoa.slice(hi+1)){
    if(!r||r[m.no]==null||String(r[m.no]).trim()==='')continue;
    const g=k=>m[k]==null?null:r[m[k]];
    out.push({no:String(g('no')).trim(),status:String(g('status')||'').trim(),rv:g('rv'),pk:String(g('pk')||'').trim(),fr:g('fr'),ds:g('ds'),sd:toISO(g('sd')),rd:toISO(g('rd')),dd:toISO(g('dd'))});
  }
  return {rows:out,cols:Object.keys(m)};
}

/* summary numbers of one log, for the weekly progress chart */
function stats(D,reqs){
  const RANK={A:6,B:5,IR:4,SB:4,C:2,D:1,R:0},SH=['Structure','Architecture','Mechanical','Electrical'];
  const byV={};for(const r of reqs)for(const n of r.v)(byV[n]||(byV[n]=[])).push(r);
  const bySh={};for(const t of D.tpl)(bySh[t.sh]||(bySh[t.sh]=[])).push(t);
  const st={};for(const r of reqs)st[r.st]=(st[r.st]||0)+1;
  const cl={},sh={};let done=0,tot=0;
  for(const p of D.plots){
    const per={};
    for(const n of p.v){const best={};for(const r of byV[n]||[])for(const x of r.ts)if(!best[x]||RANK[r.st]>RANK[best[x].st])best[x]=r;
      const o={};for(const s of SH){const L=bySh[s]||[];const later=new Set();
        for(let i=L.length-1;i>=0;i--){const t=L[i],b=best[t.id];
          if(b){o[t.id]=(b.st==='A'||b.st==='B')?'done':(b.st==='IR'||b.st==='SB')?'rev':'res';later.add(t.g)}else o[t.id]=later.has(t.g)?'gap':'ny'}}
      per[n]=o;}
    const c=cl[p.c]||(cl[p.c]={d:0,t:0,gap:0,res:0,rev:0});
    for(const t of D.tpl){const ss=p.v.map(n=>per[n][t.id]);
      const s=ss.includes('gap')?'gap':ss.includes('res')?'res':ss.includes('rev')?'rev':ss.every(x=>x==='done')?'done':'ny';
      c.t++;tot++;const h=sh[t.sh]||(sh[t.sh]={d:0,t:0});h.t++;
      if(s==='done'){c.d++;done++;h.d++}else if(s in c)c[s]++;}
  }
  const r3=x=>Math.round(x*1000)/1000;
  const CL={};for(const k in cl)CL[k]=[r3(cl[k].d/cl[k].t),cl[k].gap,cl[k].res,cl[k].rev];
  const SHO={};for(const k in sh)SHO[k]=r3(sh[k].d/sh[k].t);
  return {n:reqs.length,st,all:r3(done/tot),cl:CL,sh:SHO};
}
/* items the owner added in the app: they join the item list, and a request belongs to one when its text is the item's own wording
   (villa and cluster numbers aside). custom = {items:[{id,sn,pk}], texts:{id:[wording with {V} and {C}]}} */
const wkey=s=>norm(String(s).replace(/\{[VC]\}/g,' ')).join(' ');
function addItems(D,custom){
  const M=new Map(),items=((custom&&custom.items)||[]).filter(x=>Number.isInteger(x.id)&&!D.tpl.some(t=>t.id===x.id));
  for(const x of items){
    const L=(custom.texts&&custom.texts[x.id])||[];
    /* a group of its own, so it never makes another item look skipped */
    D.tpl.push({id:x.id,pk:x.pk,g:x.sn,sh:x.pk==='Survey'?'Structure':x.pk,sn:x.sn,tx:L,ds:(L[0]||x.sn).replace(/\{[VC]\}/g,'_____'),custom:true});
    for(const w of L){const k=wkey(w);if(k&&!M.has(k))M.set(k,x.id)}
  }
  /* the two logs shipped with the app carry ready-made percentages: the new items had no request then */
  if(items.length){
    const n=D.tpl.length,k=(n-items.length)/n,r3=x=>Math.round(x*1000)/1000,c=sh=>D.tpl.filter(t=>t.sh===sh);
    for(const h of D.hist||[]){const s=h.stats;s.all=r3(s.all*k);for(const x in s.cl)s.cl[x][0]=r3(s.cl[x][0]*k);
      for(const x in s.sh){const T=c(x);s.sh[x]=r3(s.sh[x]*T.filter(t=>!t.custom).length/T.length)}}
  }
  D.own=M;D.ownKey=[...M].map(x=>x.join('=')).join('|')+'#'+items.map(x=>x.id).join();
  if(M.size)for(const r of D.reqs){const id=M.get(wkey(r.ds));if(id!=null){r.ts=[id];r.t=id}}
  return D;
}
const API={make,addItems,wkey,rowsFromAOA,toISO,norm,stats};
if(typeof module!=='undefined')module.exports=API;else root.PROC=API;
})(this);
