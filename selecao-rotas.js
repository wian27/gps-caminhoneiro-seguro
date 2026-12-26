/* Classificação das alternativas a partir das restrições cadastradas. */
(function(root){
  'use strict';
  /** Ordena alternativas conforme as restrições identificadas. */
  function classificar(opcoes){
    return opcoes.map((o,i)=>({...o,indice:i})).sort((a,b)=>
      Number(a.bloqueios.some(x=>x.excedeDimensao))-Number(b.bloqueios.some(x=>x.excedeDimensao)) ||
      Number(!a.dadosDisponiveis)-Number(!b.dadosDisponiveis) ||
      a.bloqueios.length-b.bloqueios.length ||
      a.incertezas.length-b.incertezas.length ||
      (Number(a.duracao)||0)-(Number(b.duracao)||0) || a.indice-b.indice);
  }
  /** Escolhe a alternativa indicada para o percurso. */
  function recomendada(opcoes){
    if(!opcoes.length)return 0;
    const ordenadas=classificar(opcoes);
    const livres=ordenadas.filter(o=>o.dadosDisponiveis && !o.bloqueios.length && !o.incertezas.length);
    return (livres[0]||ordenadas[0]).indice;
  }
  /** Estima a espera associada aos bloqueios. */
  function esperaEstimada(bloqueios){
    if(!bloqueios.length || bloqueios.some(b=>!Number.isFinite(b.chegada)||!Number.isFinite(b.liberacao)))return null;
    return Math.max(0,...bloqueios.map(b=>b.liberacao-b.chegada));
  }
  /** Seleciona pontos intermediários para a busca de desvios. */
  function pontosDeDesvio(route,fracao){
    const pts=route?.geometry?.coordinates;
    if(!Array.isArray(pts)||pts.length<2||!Number.isFinite(fracao))return [];
    const rad=Math.PI/180;
    /** selecao-rotas.js — dist. */
    const dist=(a,b)=>{const x=(b[0]-a[0])*Math.cos((a[1]+b[1])*rad/2),y=b[1]-a[1];return Math.hypot(x,y);};
    const sizes=pts.slice(1).map((p,i)=>dist(pts[i],p)), total=sizes.reduce((a,b)=>a+b,0);
    if(!total)return [];
    let target=Math.max(0,Math.min(1,fracao))*total, i=0;
    while(i<sizes.length-1 && target>sizes[i]){target-=sizes[i];i++;}
    const a=pts[i],b=pts[i+1], cos=Math.cos((a[1]+b[1])*rad/2);
    const dx=(b[0]-a[0])*cos,dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(!len||Math.abs(cos)<0.01)return [];
    const t=Math.min(1,target/(sizes[i]||1)),lon=a[0]+(b[0]-a[0])*t,lat=a[1]+(b[1]-a[1])*t;
    const deslocamento=2000/111320;
    return [1,-1].map(s=>[lat+s*dx/len*deslocamento,lon-s*dy/len*deslocamento/cos]);
  }
  root.GPSSelecaoRotas={classificar,recomendada,esperaEstimada,pontosDeDesvio};
})(globalThis);
