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
 const api=new Function('localStorage','indexedDB','Date',html.slice(start,end)+'return {lerCatalogoRodoviario,invalidarCacheCatalogo,particionarCatalogoPorUf};')(localStorage,undefined,{now:()=>now});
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

test('IndexedDB catalog survives reload without a network read',async({page})=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const source=html.slice(html.indexOf('  const CACHE_CATALOGO_RODOVIARIO_MS'),html.indexOf('  async function loadOfficialAlerts('));
 await page.route('**/cache-test-isolated',route=>route.fulfill({contentType:'text/html',body:'<html><body>Cache test</body></html>'}));
 await page.goto('http://127.0.0.1:8765/cache-test-isolated');
 await page.evaluate(async source=>{
  const api=new Function(source+'return {lerCatalogoRodoviario};')();
  await api.lerCatalogoRodoviario('persist-test',{get:async()=>({docs:[{id:'a',data:()=>({name:'Persistido'})}],metadata:{fromCache:false}})},true);
  localStorage.clear();
 },source);
 await page.reload();
 const result=await page.evaluate(async source=>{
  const api=new Function(source+'return {lerCatalogoRodoviario};')();
  const snapshot=await api.lerCatalogoRodoviario('persist-test',{get:async()=>{throw new Error('Network unavailable');}},true);
  return snapshot.docs[0].data().name;
 },source);
 expect(result).toBe('Persistido');
});

test('regional index preserves interstate and unclassified records',()=>{
 const a=setup();
 const buckets=a.particionarCatalogoPorUf([
  {id:'border',data:{state_code:'MS',end_state_code:'SP'}},
  {id:'local',data:{uf:'ms'}},
  {id:'unknown',data:{}},
  {id:'duplicate',data:{state_code:'SP',uf:'SP'}}
 ]);
 expect(buckets.MS).toEqual(['border','local']);
 expect(buckets.SP).toEqual(['border','duplicate']);
 expect(buckets['sem-uf']).toEqual(['unknown']);
});

test('expired IndexedDB catalog is available offline and explicitly stale',async({page,context})=>{
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const source=html.slice(html.indexOf('  const CACHE_CATALOGO_RODOVIARIO_MS'),html.indexOf('  async function loadOfficialAlerts('));
 await page.route('**/cache-test-expired',route=>route.fulfill({contentType:'text/html',body:'<html><body>Offline test</body></html>'}));
 await page.goto('http://127.0.0.1:8765/cache-test-expired');
 await page.evaluate(async source=>{
  const api=new Function(source+'return {lerCatalogoRodoviario};')();
  await api.lerCatalogoRodoviario('expired-test',{get:async()=>({docs:[{id:'a',data:()=>({name:'Offline'})}],metadata:{fromCache:false}})},true);
  localStorage.clear();
 },source);
 await context.setOffline(true);
 try {
  const result=await page.evaluate(async source=>{
   const api=new Function('Date',source+'return {lerCatalogoRodoviario};')({now:()=>Date.now()+600001});
   let reads=0;
   const snapshot=await api.lerCatalogoRodoviario('expired-test',{get:async()=>{reads++;throw new Error('Unexpected network read');}},true);
   return {name:snapshot.docs[0].data().name,stale:snapshot.cacheDesatualizado,fresh:snapshot.cacheRecente,reads};
  },source);
  expect(result).toEqual({name:'Offline',stale:true,fresh:false,reads:0});
 } finally {await context.setOffline(false);}
});
