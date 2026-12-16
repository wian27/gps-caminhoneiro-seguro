const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');
function setup(){
 let now=Date.now();
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const start=html.indexOf('  const CACHE_CATALOGO_RODOVIARIO_MS');
 const end=html.indexOf('  async function loadOfficialAlerts(',start);
 expect(start).toBeGreaterThan(-1);expect(end).toBeGreaterThan(start);
 const storage=new Map();
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const api=new Function('localStorage','indexedDB','Date',html.slice(start,end)+'return {lerCatalogoRodoviario,invalidarCacheCatalogo};')(localStorage,undefined,{now:()=>now});
 let reads=0;
 const query={get:async()=>{const name='Ponto '+(++reads);return {docs:[{id:'a',data:()=>({name})}],metadata:{fromCache:false}};}};
 return {...api,query,reads:()=>reads,advance:ms=>{now+=ms;}};
}
test('fresh catalog is reused and forced refresh reads again',async()=>{
 const a=setup();
 await a.lerCatalogoRodoviario('test',a.query,true);
 const cached=await a.lerCatalogoRodoviario('test',a.query,true);
 expect(a.reads()).toBe(1);expect(cached.docs[0].data().name).toBe('Ponto 1');
 await a.lerCatalogoRodoviario('test',a.query,false);
 expect(a.reads()).toBe(2);
});
test('administrative invalidation prevents reuse of old catalog',async()=>{
 const a=setup();
 await a.lerCatalogoRodoviario('test',a.query,true);
 await a.invalidarCacheCatalogo('test');
 const next=await a.lerCatalogoRodoviario('test',a.query,true);
 expect(a.reads()).toBe(2);expect(next.docs[0].data().name).toBe('Ponto 2');
});

test('expired catalog is fetched again',async()=>{
 const a=setup();
 await a.lerCatalogoRodoviario('test',a.query,true);
 a.advance(600001);
 await a.lerCatalogoRodoviario('test',a.query,true);
 expect(a.reads()).toBe(2);
});
test('simultaneous reusable catalog requests share one read',async()=>{
 const a=setup();
 await Promise.all(Array.from({length:8},()=>a.lerCatalogoRodoviario('test',a.query,true)));
 expect(a.reads()).toBe(1);
});
