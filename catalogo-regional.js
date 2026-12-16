(function(root){
'use strict';
const valid=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
function plano(ufs,manifest){
 const states=[...new Set((ufs||[]).map(x=>String(x).toUpperCase()).filter(x=>valid.has(x)))];
 // Only a separately verified, complete server migration may enable regional reads.
 if(!states.length||manifest?.complete!==true||manifest?.schemaVersion!==1||manifest?.includesUnclassified!==true)return null;
 const keys=[...states,'sem-uf'], groups=[];
 for(let i=0;i<keys.length;i+=10)groups.push(keys.slice(i,i+10));
 return groups;
}
async function consultar(ref,ufs,manifest,maxRows=500){
 const groups=plano(ufs,manifest);
 if(!groups)return null;
 const rows=new Map();
 for(const group of groups){
  const snap=await ref.where('coverage_ufs','array-contains-any',group).limit(maxRows+1).get();
  if(snap.metadata?.fromCache||snap.docs.length>maxRows)throw new Error('Cobertura regional não confirmada');
  for(const d of snap.docs){rows.set(d.id,{id:d.id,data:d.data()});if(rows.size>maxRows)throw new Error('Limite regional excedido');}
 }
 return [...rows.values()];
}
function aplicarDelta(rows,changes){
 const map=new Map(rows.map(r=>[r.id,r]));
 for(const c of changes){
  if(!c.id||!['upsert','delete'].includes(c.operation))throw new Error('Delta inválido');
  if(c.operation==='delete')map.delete(c.id);
  else {if(!c.data||typeof c.data!=='object')throw new Error('Registro inválido');map.set(c.id,{id:c.id,data:c.data});}
 }
 return [...map.values()];
}
// A contiguous revision feed is required; gaps must trigger a full refresh.
function aplicarLote(cache,batch){
 if(!cache||!Array.isArray(cache.rows)||!Number.isSafeInteger(cache.revision)||cache.revision<0)throw new Error('Cache sem revisão válida');
 if(!batch||batch.from!==cache.revision||!Number.isSafeInteger(batch.to)||batch.to<batch.from||!Array.isArray(batch.changes)||batch.changes.length>500)throw new Error('Lote incremental inválido');
 let revision=batch.from;
 for(const change of batch.changes){
  if(change.revision!==++revision)throw new Error('Lacuna na sincronização');
 }
 if(revision!==batch.to)throw new Error('Lote incompleto');
 return {...cache,rows:aplicarDelta(cache.rows,batch.changes),revision:batch.to};
}
root.CatalogoRegional={plano,consultar,aplicarDelta,aplicarLote};
if(typeof module!=='undefined')module.exports=root.CatalogoRegional;
})(globalThis);
