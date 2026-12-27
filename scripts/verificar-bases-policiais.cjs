'use strict';
const path=require('node:path');
const fs=require('node:fs');
const UFS='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const files=["dados/bases-pmrv-mg-osm.json","dados/bases-pmrv-sp-atlas.json","dados/bases-pmrv-sp-osm.json","dados/bases-policiais-mg.json","dados/bases-policiais-mt.json","dados/bases-policiais-pr.json","dados/bases-policiais-sp.json","dados/bases-policiais-sul.json","dados/bases-policiais-br.json","dados/bases-policiais-br-lote2.json","dados/bases-policiais-br-lote3.json","dados/bases-pmrv-br-lote4.json","dados/bases-pmrv-br-lote5.json","dados/bases-pmrv-ce-osm.json","dados/bases-pmrv-es.json"];
const registros=files.flatMap(file=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',file),'utf8')));
const novos=new Set(['dados/bases-policiais-br.json','dados/bases-policiais-br-lote2.json','dados/bases-policiais-br-lote3.json','dados/bases-pmrv-br-lote4.json','dados/bases-pmrv-br-lote5.json','dados/bases-pmrv-ce-osm.json','dados/bases-pmrv-es.json']);
const novosIds=new Set(files.filter(x=>novos.has(x)).flatMap(file=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',file),'utf8')).map(r=>r.id)));
const lote2Ids=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'..','dados/bases-policiais-br-lote2.json'),'utf8')).map(r=>r.id));
const lote3Ids=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'..','dados/bases-policiais-br-lote3.json'),'utf8')).map(r=>r.id));
const lote4Ids=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'..','dados/bases-pmrv-br-lote4.json'),'utf8')).map(r=>r.id));
const lote5Ids=new Set(JSON.parse(fs.readFileSync(path.join(__dirname,'..','dados/bases-pmrv-br-lote5.json'),'utf8')).map(r=>r.id));
function orgao(r){
  if(['PRF','PMRV'].includes(r.police_agency))return r.police_agency;
  const n=String(r.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
  if(/\bPRF\b|POLICIA RODOVIARIA FEDERAL/.test(n))return 'PRF';
  if(/\bPMRV\b|\bBPRV\b|\bPRE\b|POLICIA RODOVIARIA MILITAR|POLICIA MILITAR RODOVIARIA|POLICIA RODOVIARIA ESTADUAL|PM RODOVIARIA/.test(n))return 'PMRV';
  return null;
}
const cobertura=UFS.map(UF=>{const rows=registros.filter(r=>r.state_code===UF);return {UF,official:rows.filter(r=>r.verification_status==='official').length,mapped:rows.filter(r=>r.verification_status==='mapped').length,novos:rows.filter(r=>novosIds.has(r.id)).length,lote2:rows.filter(r=>lote2Ids.has(r.id)).length,lote3:rows.filter(r=>lote3Ids.has(r.id)).length,lote4:rows.filter(r=>lote4Ids.has(r.id)).length,lote5:rows.filter(r=>lote5Ids.has(r.id)).length,PRF:rows.filter(r=>orgao(r)==='PRF').length,PMRV:rows.filter(r=>orgao(r)==='PMRV').length,orgaoIndef:rows.filter(r=>!orgao(r)).length,total:rows.length};});
console.table(cobertura);
console.log('Registros estáticos (antes da deduplicação em tempo de execução): '+registros.length+'; UFs com pontos: '+cobertura.filter(r=>r.total).length+'; novas referências acumuladas: '+novosIds.size+'; lote 2: '+lote2Ids.size+'; lote 3: '+lote3Ids.size+'; lote 4: '+lote4Ids.size+'; lote 5: '+lote5Ids.size+'.');
console.log('UFs sem identificação de PMRV no catálogo estático: '+cobertura.filter(r=>!r.PMRV).map(r=>r.UF).join(', ')+'.');
console.log('UF sem registros não significa ausência de bases. Dados Firestore não incluídos.');
