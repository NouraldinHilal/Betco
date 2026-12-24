/* Writes the description of a new request in the wording the project already uses for that item. */
(function(root){
'use strict';
const VL=/\(?\b1[1-4]\d\d\b(?:\s*(?:,|،|-|–|:|&|\/|and|to|\s)\s*\b1[1-4]\d\d\b)*\)?/gi;
const CL=/(cluster\s*(?:no\.?|[-:#(])?\s*)(\d{2})\b/gi;
const FLOOR={'GF':'Ground','1st Floor':'First','Annex':'Annex','Upper Roof':'Upper Roof'};
const mode=L=>{const c=new Map();for(const x of L)c.set(x,(c.get(x)||0)+1);return [...c].sort((a,b)=>b[1]-a[1])[0]?.[0]};
function make(D,M){
  const usable=id=>D.reqs.filter(r=>r.ts.includes(id)&&r.how==='villas'&&!r.fx&&r.v.length<=4&&!/\bNCR\b|rectif/i.test(r.ds)).sort((a,b)=>(b.sd||'').localeCompare(a.sd||''));
  /* description -> wording with {V} and {C} in place of the villas and the cluster */
  function pattern(ds){
    if((ds.match(VL)||[]).length!==1||(ds.match(CL)||[]).length!==1)return null;
    return ds.replace(CL,'$1{C}').replace(VL,'{V}').replace(/\s+/g,' ').trim();
  }
  const fill=(p,v,c)=>(v.length===1?p.replace(/\b(villa)s(\s+(?:nos?\.?\s*)?\{V\})/i,'$1$2'):p).replace('{V}',v.join(',')).replace('{C}',c);
  function fromTemplate(t){
    const fl=/\[([^\]]+)\]\s*$/.exec(t.ds);let s=t.ds.replace(/\s*\[[^\]]+\]\s*$/,''),hasV=false,hasC=false;
    s=s.replace(/_{2,}\.?/g,(m,i)=>{const pre=s.slice(0,i),post=s.slice(i+m.length);
      if(/cluster\W*$/i.test(pre)){hasC=true;return '{C}'}
      if(/^\s*floor/i.test(post))return fl?FLOOR[fl[1]]||fl[1]:'';
      if(hasV)return '';hasV=true;return '{V}'});
    s=s.replace(/\s+/g,' ').trim();
    if(!hasV)s+=' for villas {V}';if(!hasC)s+=' at cluster {C}';
    return s;
  }
  const read=(ds,pk)=>M.one({no:'x',status:'Open - Submitted',rv:0,pk,ds});
  /* does the app read this text back as the same villas and item? */
  function check(ds,t,v,pk){const o=read(ds,pk);return {villas:o.v,okV:o.how==='villas'&&o.v.join()===[...v].sort((a,b)=>a-b).join(),okT:o.ts.includes(t.id),ts:o.ts}}
  function info(t){
    const L=usable(t.id),last=L.slice(0,20);
    return {scope:last.filter(r=>r.v.length===1).length>last.length/2?'villa':'plot',n:L.length,
      pk:mode(last.map(r=>r.pk))||t.pk,cpr:/^CONCRETE POURING/i.test(t.ds)||/-CPR-/.test(mode(last.map(r=>r.no.replace(/\d+$/,'')))||'')};
  }
  function describe(t,v){
    const I=info(t),c=D.V?D.V[v[0]].c:D.villas.find(x=>x.n===v[0]).c,L=usable(t.id).slice(0,40),c1=new Map();
    for(const r of L){const p=pattern(r.ds);if(!p)continue;const k=p.toLowerCase();
      const o=c1.get(k)||c1.set(k,{p,n:0,no:r.no}).get(k);
      /* same number of villas and only this item: the closest example */
      o.n+=1+((r.v.length===1)===(v.length===1)?2:0)+(r.ts.length===1?2:0)}
    const alts=[];for(const o of [...c1.values()].sort((a,b)=>b.n-a.n)){const ds=fill(o.p,v,c),k=check(ds,t,v,I.pk);if(k.okV&&k.okT)alts.push({ds,from:o.no,...k});if(alts.length===5)break}
    if(alts.length)return {...I,...alts[0],alts};
    const ds=fill((t.tx&&t.tx.find(x=>x.includes('{V}')&&x.includes('{C}')))||fromTemplate(t),v,c);return {ds,from:null,alts:[],...I,...check(ds,t,v,I.pk)};
  }
  return {info,describe,check,pattern,fill};
}
const API={make};
if(typeof module!=='undefined')module.exports=API;else root.RAISE=API;
})(this);
