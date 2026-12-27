'use strict';
const {UFS,chavePraca,indexar,aplicar,hojeBrasil}=require('../js/tarifas-pedagios.js');
const manifesto=require('../dados/tarifas-pedagios-br.json');
const pracas=[...require('../dados/pedagios-antt.json'),...require('../dados/pedagios-sp.json')].filter(p=>p.toll_mode!=='validator');
const indice=indexar(manifesto);
const data=process.argv[2]||hojeBrasil();
if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||new Date(data+'T00:00:00Z').toISOString().slice(0,10)!==data)throw Error('Data inválida');
for(const r of manifesto.registros){
  if(pracas.filter(p=>chavePraca(p)===chavePraca(r.praca)).length!==1)throw Error('Vínculo tarifário ambíguo ou ausente: '+r.praca.nome);
}
const tem=(p,e)=>Number.isFinite(p.toll_price_by_axle?.[e])&&p.toll_price_by_axle[e]>=0;
const linhas=UFS.map(uf=>{
  const ps=pracas.filter(p=>p.uf===uf);
  const finais=ps.map(p=>aplicar(p,indice,data));
  const r={UF:uf,pontos:ps.length,novas:finais.filter((p,i)=>p!==ps[i]).length,alguma:finais.filter(p=>[2,3,4,5,6,7,8,9].some(e=>tem(p,e))).length};
  for(let e=2;e<=9;e++)r[e+'e']=finais.filter(p=>tem(p,e)).length;
  return r;
});
const total={UF:'TOTAL'};
for(const k of Object.keys(linhas[0]).filter(k=>k!=='UF'))total[k]=linhas.reduce((a,r)=>a+r[k],0);
console.log('Cobertura conhecida em '+data+'; zero no cadastro não significa ausência de cobrança na UF.');
console.table([...linhas,total]);
