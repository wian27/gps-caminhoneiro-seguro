const {test,expect}=require('@playwright/test');
const {plano,consultar,aplicarDelta,aplicarLote}=require('../catalogo-regional.js');
const manifest={complete:true,schemaVersion:1,includesUnclassified:true};
test('no queries without verified coverage',async()=>{
 expect(await consultar(null,['MS'],null)).toBeNull();
 expect(plano([],manifest)).toBeNull();
});
test('regional query includes unclassified and deduplicates',async()=>{
 let keys;
 const ref={where(field,op,value){expect(field).toBe('coverage_ufs');keys=value;return this;},limit(n){expect(n).toBe(501);return this;},async get(){return {docs:[{id:'a',data:()=>({})},{id:'a',data:()=>({})}]};}};
 expect(await consultar(ref,['MS','SP','MS'],manifest)).toHaveLength(1);
 expect(keys).toEqual(['MS','SP','sem-uf']);
});
test('reject truncated or cached results',async()=>{
 const ref={where(){return this;},limit(){return this;},async get(){return {metadata:{fromCache:true},docs:[]};}};
 await expect(consultar(ref,['MS'],manifest)).rejects.toThrow('Cobertura regional');
});
test('delta merges updates and tombstones idempotently',()=>{
 const changes=[{id:'a',operation:'delete'},{id:'b',operation:'upsert',data:{v:2}}];
 const rows=aplicarDelta([{id:'a',data:{}}],changes);
 expect(rows).toEqual([{id:'b',data:{v:2}}]);
 expect(aplicarDelta(rows,changes)).toEqual(rows);
});

test('incremental batch advances revision and preserves untouched rows',()=>{
 const cache={revision:10,rows:[{id:'a',data:{}},{id:'keep',data:{v:1}}]};
 const batch={from:10,to:12,changes:[{revision:11,id:'a',operation:'delete'},{revision:12,id:'b',operation:'upsert',data:{v:2}}]};
 expect(aplicarLote(cache,batch)).toEqual({revision:12,rows:[{id:'keep',data:{v:1}},{id:'b',data:{v:2}}]});
 expect(cache.revision).toBe(10);
 expect(cache.rows).toHaveLength(2);
});
test('incremental batch rejects gaps, replay and incomplete feed',()=>{
 const cache={revision:10,rows:[]};
 const change={revision:12,id:'b',operation:'upsert',data:{}};
 expect(()=>aplicarLote(cache,{from:10,to:12,changes:[change]})).toThrow('Lacuna');
 expect(()=>aplicarLote(cache,{from:9,to:10,changes:[]})).toThrow();
 expect(()=>aplicarLote(cache,{from:10,to:11,changes:[]})).toThrow('incompleto');
 expect(()=>aplicarLote(cache,{from:10,to:511,changes:Array(501).fill(change)})).toThrow();
});
