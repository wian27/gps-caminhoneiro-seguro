/* Catálogo de tarifas comprovadas, independente das coordenadas dos pedágios. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.TarifasPedagiosGPS=api;
})(globalThis,function(){
  'use strict';
  const UFS='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  const campos=['concessionaria','nome','rodovia','uf','municipio','sentido'];
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
  function chavePraca(row){
    if(!row||row.km===null||row.km===undefined||String(row.km).trim()==='')return null;
    const km=Number(row.km);
    if(!Number.isFinite(km)||km<0||!campos.slice(0,5).every(k=>norm(row[k]))||!UFS.includes(norm(row.uf)))return null;
    return JSON.stringify([...campos.map(k=>norm(row[k])),km.toFixed(3)]);
  }
  function dataValida(v){
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    const d=new Date(v+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
  }
  function fonteValida(url){
    try{
      const u=new URL(url);
      return u.protocol==='https:'&&!u.username&&!u.password&&['www.gov.br','anttlegis.antt.gov.br','do-api-publication-pdf.doe.sp.gov.br'].includes(u.hostname);
    }catch{return false;}
  }
  function hojeBrasil(now=new Date()){
    const p=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
    return ['year','month','day'].map(t=>p.find(x=>x.type===t).value).join('-');
  }
  function indexar(cat){
    if(cat?.versao!==1||cat.moeda!=='BRL'||!cat.fontes||!Array.isArray(cat.registros))throw Error('Catálogo tarifário inválido');
    const indice=new Map();
    for(const r of cat.registros){
      const k=chavePraca(r.praca);
      const f=Object.hasOwn(cat.fontes,r.fonte)?cat.fontes[r.fonte]:null;
      const tarifas=r.tarifas_centavos;
      if(!k||!f||!['ANTT','ARTESP'].includes(f.orgao)||!fonteValida(f.url)||!dataValida(f.publicado_em)||!dataValida(f.vigente_desde)||!dataValida(f.consultado_em)||
        f.publicado_em>f.consultado_em|| (f.vigente_ate!=null&&(!dataValida(f.vigente_ate)||f.vigente_ate<f.vigente_desde)) ||
        !r.identificacao_fonte||!tarifas||Array.isArray(tarifas)||!Object.keys(tarifas).length||
        Object.entries(tarifas).some(([e,v])=>!(/^[2-9]$/.test(e))||!Number.isSafeInteger(v)||v<0)||
        (r.modo!=null&&!['free_flow','conventional'].includes(r.modo)))throw Error('Registro tarifário inválido: '+String(r.praca?.nome));
      const anteriores=indice.get(k)||[];
      if(anteriores.some(x=>x.fonte.vigente_desde===f.vigente_desde))throw Error('Tarifa duplicada na mesma vigência: '+r.praca.nome);
      anteriores.push({registro:r,fonte:f});
      indice.set(k,anteriores);
    }
    for(const entradas of indice.values())entradas.sort((a,b)=>b.fonte.vigente_desde.localeCompare(a.fonte.vigente_desde));
    return indice;
  }
  function aplicar(praca,indice,data=hojeBrasil()){
    if(!praca||praca.toll_mode==='validator'||!dataValida(data))return praca;
    const entrada=indice.get(chavePraca(praca))?.find(x=>x.fonte.vigente_desde<=data&&(!x.fonte.vigente_ate||x.fonte.vigente_ate>=data));
    if(!entrada)return praca;
    const {registro:r,fonte:f}=entrada;
    // A tabela nova é integral: não preencha lacunas com categorias de tabelas antigas.
    return {...praca,
      toll_price_by_axle:Object.fromEntries(Object.entries(r.tarifas_centavos).map(([n,v])=>[n,v/100])),
      tariff_source_url:f.url,tariff_source_name:f.orgao,
      tariff_source_updated_at:f.publicado_em,tariff_effective_from:f.vigente_desde,tariff_checked_at:f.consultado_em,
      tariff_note:f.nota+' Identificação na fonte: '+r.identificacao_fonte+'.',
      ...(r.modo?{toll_mode:r.modo}:{})
    };
  }
  // Uma atualização de coordenadas não pode eliminar dados tarifários já revisados.
  const metadados=['toll_price_by_axle','tariff_source_url','tariff_source_updated_at','tariff_checked_at','tariff_note','toll_mode','tariff_effective_from','tariff_source_name'];
  function agruparPorChave(pracas){
    const mapa=new Map();
    for(const p of pracas){
      const k=chavePraca(p);
      if(k) mapa.set(k,[...(mapa.get(k)||[]),p]);
    }
    return mapa;
  }
  function preservarMetadados(anteriores,novas,manifesto){
    const orig=agruparPorChave(anteriores), dest=agruparPorChave(novas);
    const exigir=(k,nome)=>{
      if(!k||orig.get(k)?.length!==1||dest.get(k)?.length!==1)throw Error('Revisão manual necessária antes de substituir praça: '+nome);
    };
    for(const p of anteriores){
      if(!metadados.some(c=>Object.hasOwn(p,c)))continue;
      const k=chavePraca(p); exigir(k,p.nome);
    }
    if(manifesto){
      indexar(manifesto);
      for(const r of manifesto.registros){
        if(manifesto.fontes[r.fonte].orgao==='ANTT')exigir(chavePraca(r.praca),r.praca.nome);
      }
    }
    return novas.map(p=>{
      const k=chavePraca(p), anterior=orig.get(k);
      if(anterior?.length!==1||dest.get(k)?.length!==1)return p;
      return {...p,...Object.fromEntries(metadados.filter(c=>Object.hasOwn(anterior[0],c)).map(c=>[c,anterior[0][c]]))};
    });
  }
  return {UFS,chavePraca,indexar,aplicar,hojeBrasil,preservarMetadados};
});
