const {test,expect}=require('@playwright/test');
const {plano,consultar,aplicarDelta}=require('../catalogo-regional.js');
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
