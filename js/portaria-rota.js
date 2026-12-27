/* Destinos provisórios e detecção conservadora de chegada; não envia dados à rede. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.PortariaRotaGPS=api;
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  function ponto(value) {
    const lat=value?.lat ?? value?.latitude ?? value?.[0], lng=value?.lng ?? value?.longitude ?? value?.[1];
    if(typeof lat!=='number'||typeof lng!=='number'||!Number.isFinite(lat)||!Number.isFinite(lng)) return null;
    return lat>=-34&&lat<=6&&lng>=-74&&lng<=-28 ? [lat,lng] : null;
  }
  function distancia(a,b) {
    if(!ponto(a)||!ponto(b)) return Infinity;
    const r=Math.PI/180, dLat=(b[0]-a[0])*r,dLng=(b[1]-a[1])*r;
    const h=Math.sin(dLat/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dLng/2)**2;
    return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  function cadastrado(e) {
    if(e?.gate) return ponto(e.p);
    const loc=e?.localizacao_referencia;
    return loc?.status==='referencia' && /^https:\/\//.test(loc.fonte||'') ? ponto(loc) : null;
  }
  const estados={MT:'mato grosso',MS:'mato grosso do sul',SP:'sao paulo',GO:'goias'};
  function candidatos(features,e) {
    const estado=estados[e.uf]||norm(e.uf), cidade=norm(e.cidade), empresa=norm(e.nome);
    const fazenda=norm(e.unidade).match(/^fazenda (.+?)(?: eucalipto)?$/)?.[1];
    const termos=(fazenda||'').split(' ').filter(t=>t.length>2);
    const saida=[];
    for(const feature of Array.isArray(features)?features:[]) {
      const p=feature.properties||{}, nome=norm(p.name), chave=norm(p.osm_key), tipo=norm(p.osm_value), layer=norm(p.type);
      if(!nome||norm(p.countrycode)!=='br'||![estado,norm(e.uf)].includes(norm(p.state))) continue;
      if(![p.city,p.locality,p.county,p.district].some(v=>norm(v)===cidade)) continue;
      if(['city','locality','district','county','state','country','street','postcode'].includes(layer)||
        ['city','town','village','municipality','hamlet','suburb','neighbourhood','administrative'].includes(tipo)) continue;
      if(!['office','industrial','craft','shop','amenity','man made','landuse','building','place'].includes(chave)||
        (chave==='place'&&tipo!=='farm')) continue;
      if(!nome.includes(empresa)&&!(termos.length&&termos.every(t=>nome.split(' ').includes(t)))) continue;
      const coord=feature.geometry?.type==='Point'?feature.geometry.coordinates:null;
      const xy=ponto([coord?.[1],coord?.[0]]);
      if(!xy||saida.some(x=>distancia(x.p,xy)<15)) continue;
      saida.push({nome:p.name,detalhe:[p.street,p.housenumber,p.city||p.county||p.locality,p.state].filter(Boolean).join(' · '),p:xy});
    }
    return saida.slice(0,5);
  }
  function fimRota(route) {
    const g=route?.geometry;
    const linhas=g?.type==='MultiLineString'?g.coordinates?.flat():g?.coordinates;
    const fim=linhas?.at(-1);
    return ponto([fim?.[1],fim?.[0]]);
  }
  // Só orienta interação quando há posição recente, precisa e parada sustentada.
  function rastrear(destino) {
    let inicio=null,ultima=null,pronto=false;
    function reset(){inicio=null;ultima=null;pronto=false;return false;}
    function observar(posicao,agora=Date.now()) {
      const c=posicao?.coords,t=posicao?.timestamp,p=ponto([c?.latitude,c?.longitude]);
      if(!p||!Number.isFinite(t)||t>agora||agora-t>30000||!Number.isFinite(c.accuracy)||c.accuracy<0||c.accuracy>40||
        !Number.isFinite(c.speed)||c.speed<0||c.speed>0.5||distancia(p,destino)>220) return reset();
      if(ultima&&(t<=ultima.t||t-ultima.t>30000)) return reset();
      if(!inicio||distancia(p,inicio.p)>20) {inicio={t,p};pronto=false;}
      ultima={t,p};
      if(t-inicio.t>=8000) pronto=true;
      return pronto;
    }
    function chegada(agora=Date.now()) {
      return pronto&&ultima&&agora>=ultima.t&&agora-ultima.t<=30000?ultima.p.slice():null;
    }
    return {observar,chegada,reset};
  }
  return {ponto,distancia,cadastrado,candidatos,fimRota,rastrear};
});
