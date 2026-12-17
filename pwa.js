/* install as an app: Chrome/Edge prompt, iPhone "Add to Home Screen" hint, offline copy */
(function(){
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
if(standalone)return;
const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let ev=null;
function btn(){const h=document.querySelector('.htools');if(!h||document.getElementById('instB'))return null;
  const b=document.createElement('button');b.type='button';b.className='chip';b.id='instB';b.textContent='📲 ثبّت التطبيق';h.appendChild(b);return b}
function tip(){
  const w=document.createElement('div');w.setAttribute('role','dialog');
  w.style.cssText='position:fixed;inset:0;z-index:80;background:rgba(3,8,18,.78);display:flex;align-items:flex-end;justify-content:center;padding:16px';
  w.innerHTML=`<div style="background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:14px;max-width:420px;width:100%;padding:18px;direction:rtl;font:inherit">
  <h2 style="margin:0 0 10px;font-size:20px">📲 تثبيت على الآيفون</h2>
  <ol style="margin:0 0 12px;padding-inline-start:20px;line-height:1.9"><li>افتح الرابط من <b>Safari</b></li><li>دوس زرار المشاركة <b>⬆︎</b> تحت</li><li>اختار <b>Add to Home Screen</b> (إضافة إلى الشاشة الرئيسية)</li><li>دوس <b>Add</b></li></ol>
  <button type="button" class="chip">تمام</button></div>`;
  w.onclick=e=>{if(e.target===w||e.target.tagName==='BUTTON')w.remove()};document.body.appendChild(w);
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();ev=e;const b=btn();if(b)b.onclick=async()=>{ev.prompt();await ev.userChoice;ev=null;b.remove()}});
window.addEventListener('DOMContentLoaded',()=>{if(ios){const b=btn();if(b)b.onclick=tip}});
window.addEventListener('appinstalled',()=>{const b=document.getElementById('instB');if(b)b.remove()});
})();
