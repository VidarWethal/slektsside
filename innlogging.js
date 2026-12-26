// Innloggingen. Alt låses opp i nettleseren. Passordet lagres aldri, bare nøkler som ikke kan leses ut igjen.
(()=>{
const DB='laas:'+new URL('.',self.location.href).pathname;
function lager(modus,gjor){return new Promise((ok,feil)=>{
 const a=indexedDB.open(DB,1);
 a.onupgradeneeded=()=>a.result.createObjectStore('n');
 a.onerror=()=>feil(a.error);
 a.onsuccess=()=>{const db=a.result,t=db.transaction('n',modus),r=gjor(t.objectStore('n'));
  t.oncomplete=()=>{db.close();ok(r.result)};t.onerror=()=>{db.close();feil(t.error)}};
})}
async function hentNokkel(){const n=await lager('readonly',s=>s.get('n'));if(n&&n.til<Date.now()){await slettNokkel();return null}return n||null}
const lagreNokkel=n=>lager('readwrite',s=>s.put(n,'n'));
const slettNokkel=()=>lager('readwrite',s=>s.delete('n'));
async function lagNokkel(passord,las){
 const salt=Uint8Array.from(atob(las.salt),c=>c.charCodeAt(0));
 const p=await crypto.subtle.importKey('raw',new TextEncoder().encode(passord.normalize('NFKC').trim()),'PBKDF2',false,['deriveBits']);
 const b=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:las.runder},p,512);
 return{aes:await crypto.subtle.importKey('raw',b.slice(0,32),'AES-GCM',false,['decrypt']),
  navn:await crypto.subtle.importKey('raw',b.slice(32),{name:'HMAC',hash:'SHA-256'},false,['sign'])};
}
// Gir innholdet, eller null når filen mangler eller nøkkelen er feil.
async function hentLaast(n,sti,rot){
 const b=new TextEncoder().encode(sti);
 const h=new Uint8Array(await crypto.subtle.sign('HMAC',n.navn,new TextEncoder().encode('navn:'+sti)));
 const s=await fetch(rot+'l/'+[...h.slice(0,16)].map(x=>x.toString(16).padStart(2,'0')).join('')+'.bin');
 if(s.status===404)return null;
 if(!s.ok)throw new Error('HTTP '+s.status);
 const d=await s.arrayBuffer();
 try{return await crypto.subtle.decrypt({name:'AES-GCM',iv:d.slice(0,12),additionalData:b},n.aes,d.slice(12))}catch(e){return null}
}

const $=i=>document.getElementById(i),rot=new URL('.',location.href).href,si=t=>$('melding').textContent=t;
const tekst=b=>new TextDecoder().decode(b);
async function hent(n,sti){const d=await hentLaast(n,sti,rot);if(!d)throw new Error('Mangler '+sti);return d}

// Bildene hentes og låses opp først når de skal vises.
const erBilde=v=>/^(kilder|bilder|kart)\//.test(v),urler=new Map(),onsket=new WeakMap(),vent=new WeakMap();
let N;
function bilde(sti){
 let u=urler.get(sti);urler.delete(sti);
 if(!u){u=hent(N,sti).then(d=>URL.createObjectURL(new Blob([d],{type:/png$/i.test(sti)?'image/png':'image/jpeg'})));u.catch(()=>urler.delete(sti))}
 urler.set(sti,u);
 const store=[...urler.keys()].filter(k=>k.startsWith('kilder/'));
 if(store.length>12){const g=urler.get(store[0]);urler.delete(store[0]);g.then(URL.revokeObjectURL).catch(()=>{})}
 return u}
function bildevakt(){
 const p=HTMLImageElement.prototype,d=Object.getOwnPropertyDescriptor(p,'src'),sett=p.setAttribute;
 const last=im=>{const v=onsket.get(im);bilde(v).then(u=>{if(onsket.get(im)===v)d.set.call(im,u)}).catch(()=>{if(onsket.get(im)===v)im.dispatchEvent(new Event('error'))})};
 const ser=new IntersectionObserver(l=>l.forEach(e=>{if(e.isIntersecting){ser.unobserve(e.target);last(e.target)}}),{rootMargin:'500px'});
 const be=(im,v)=>{onsket.set(im,v);queueMicrotask(()=>{if(onsket.get(im)===v)im.loading==='lazy'?ser.observe(im):last(im)})};
 Object.defineProperty(p,'src',{...d,set(v){v=String(v);if(erBilde(v))be(this,v);else{onsket.delete(this);d.set.call(this,v)}}});
 p.setAttribute=function(k,v){if(k==='src'&&erBilde(String(v)))be(this,String(v));else sett.call(this,k,v)};
}
const skript=t=>{const s=document.createElement('script');s.textContent=t;document.body.append(s)};
async function apne(n){
 N=n;
 const[h,css,data,app]=(await Promise.all(['index.html','stil.css','data.js','app.js'].map(f=>hent(n,f)))).map(tekst);
 const d=new DOMParser().parseFromString(h,'text/html');
 d.querySelectorAll('script,link[rel=stylesheet]').forEach(x=>x.remove());
 const st=document.createElement('style');st.textContent=css;
 document.head.replaceChildren(...d.head.childNodes,st);document.body.replaceChildren(...d.body.childNodes);
 const b=document.createElement('button');b.type='button';b.className='sokknapp';b.textContent='Lås';b.title='Logg ut på denne enheten';
 b.onclick=async()=>{await slettNokkel().catch(()=>{});location.replace(location.pathname)};document.querySelector('.topp').append(b);
 bildevakt();skript(data);skript(app);
}

const vis=()=>{$('skjema').hidden=false;$('passord').focus()};
$('vis').onclick=()=>{const v=$('passord').type==='password';$('passord').type=v?'text':'password';$('vis').textContent=v?'Skjul':'Vis';$('vis').setAttribute('aria-pressed',v);$('passord').focus()};
$('skjema').onsubmit=async e=>{
 e.preventDefault();const k=$('inn');k.disabled=true;k.textContent='Åpner …';si('');
 try{
  const s=await fetch('las.json',{cache:'no-store'});if(!s.ok)throw 0;
  const n=await lagNokkel($('passord').value,await s.json());
  if(!await hentLaast(n,'index.html',rot)){si('Feil passord. Prøv igjen.');$('passord').select()}
  else{n.til=$('husk').checked?Infinity:Date.now()+12*3600e3;await lagreNokkel(n).catch(()=>{});await apne(n);return}
 }catch(f){si('Fikk ikke kontakt med nettet. Prøv igjen.')}
 k.disabled=false;k.textContent='Logg inn'};
(async()=>{
 if(!(window.crypto&&crypto.subtle)){vis();si('Siden må åpnes med https.');$('inn').disabled=true;return}
 const n=await hentNokkel().catch(()=>null);
 if(!n)return vis();
 try{if(await hentLaast(n,'index.html',rot))return await apne(n);
  await slettNokkel();vis() // Passordet er byttet.
 }catch(e){vis();si('Fikk ikke kontakt med nettet. Last siden på nytt.')}
})();
})();
