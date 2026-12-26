/* Relatos comunitários de balanças. Horários de operação exigem confirmação recente. */
(function(root){
  'use strict';
  const MIN=60000;
  const kinds=['balanca_fixa','balanca_movel','balanca_encerrada'];
  /** balancas.js — eh balanca. */
  const ehBalanca=kind=>kinds.includes(kind);
  /** balancas.js — validade. */
  function validade(kind){return kind==='balanca_movel'?30*MIN:60*MIN;}
  /** balancas.js — instante. */
  function instante(value){
    if(value==null)return NaN;
    if(typeof value.toMillis==='function')return value.toMillis();
    if(typeof value.toDate==='function')return value.toDate().getTime();
    if(typeof value==='object' && Number.isFinite(value.seconds))return value.seconds*1000+(value.nanoseconds||0)/1e6;
    if(value instanceof Date)return value.getTime();
    if(typeof value==='number')return value;
    return Date.parse(value);
  }
  /** balancas.js — horario. */
  function horario(row){return instante(row.observed_at??row.created_at);}
  /** balancas.js — distancia. */
  function distancia(a,b){
    if(!a||!b)return Infinity;
    const [x,y]=[a.latitude,a.longitude], [u,v]=[b.latitude,b.longitude];
    if(![x,y,u,v].every(Number.isFinite))return Infinity;
    const r=Math.PI/180, h=Math.sin((u-x)*r/2)**2+Math.cos(x*r)*Math.cos(u*r)*Math.sin((v-y)*r/2)**2;
    return 12710000*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  /** balancas.js — ativos. */
  function ativos(rows,agora=Date.now()){
    const recentes=rows.filter(r=>ehBalanca(r.kind)&&r.location&&Number.isFinite(horario(r))&&
      horario(r)<=agora+120000 && agora-horario(r)<validade(r.kind))
      .sort((a,b)=>horario(b)-horario(a)||String(b.id||'').localeCompare(String(a.id||'')));
    const considerados=[], ativos=[];
    for(const row of recentes){
      if(considerados.some(r=>distancia(r.location,row.location)<=80))continue;
      considerados.push(row);
      if(row.kind!=='balanca_encerrada')ativos.push(row);
    }
    return ativos;
  }
  /** balancas.js — idade. */
  function idade(row,agora=Date.now()){return Math.max(0,Math.floor((agora-horario(row))/MIN));}
  const ETAPAS_MOVEL=[10000,5000,2000,500];
  /** balancas.js — etapa movel. */
  function etapaMovel(distanciaMetros, anterior=-1){
    if(!Number.isFinite(distanciaMetros)||distanciaMetros<50)return null;
    let etapa=-1;
    for(let i=0;i<ETAPAS_MOVEL.length;i++) if(distanciaMetros<=ETAPAS_MOVEL[i])etapa=i;
    return etapa>anterior ? etapa : null;
  }
  /** balancas.js — texto distancia. */
  function textoDistancia(metros){
    if(metros>=1000){
      const km=Math.round(metros/100)*0.1;
      return 'aproximadamente '+km.toLocaleString('pt-BR',{maximumFractionDigits:1})+(km===1?' quilômetro':' quilômetros');
    }
    return 'aproximadamente '+Math.max(100,Math.round(metros/100)*100)+' metros';
  }
  root.GPSBalancas={ehBalanca,validade,horario,ativos,idade,distancia,etapaMovel,textoDistancia};
})(globalThis);
