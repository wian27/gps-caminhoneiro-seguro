/* Classificação das alternativas a partir das restrições cadastradas. */
(function(root){
  'use strict';
  const tiposDeConversao = new Set(['turn','continue','end of road','fork','on ramp','off ramp']);
  /** Mede a mudança de rumo em graus, inclusive ao cruzar o norte (359° → 1°). */
  function anguloConversao(manobra) {
    if (!manobra || !tiposDeConversao.has(manobra.type)) return null;
    const {bearing_before:antes, bearing_after:depois} = manobra;
    if (![antes,depois].every(v => Number.isFinite(v) && v >= 0 && v <= 360)) return null;
    return Math.abs((depois - antes + 540) % 360 - 180);
  }

  /** Examina as conversões informadas pelo OSRM. O ângulo não mede o espaço de manobra. */
  function analisarCurvas(rota) {
    const destaques = [];
    let percorrido = 0;
    let incompleta = !rota?.legs?.length;
    for (const trecho of rota?.legs || []) {
      if (!trecho?.steps?.length) incompleta = true;
      for (const etapa of trecho?.steps || []) {
        const metros = percorrido;
        percorrido = percorrido != null && Number.isFinite(etapa?.distance) && etapa.distance >= 0 ? percorrido+etapa.distance : null;
        const m = etapa?.maneuver;
        if (!m?.type) { incompleta = true; continue; }
        if (!tiposDeConversao.has(m.type)) continue;
        const graus = anguloConversao(m);
        if (graus === null) incompleta = true;
        if (graus >= 90 || m.modifier === 'uturn' || m.modifier?.startsWith('sharp ')) {
          const par = m.location ?? etapa.geometry?.coordinates?.[0];
          const local = Array.isArray(par) && Number.isFinite(par[0]) && Number.isFinite(par[1]) &&
            Math.abs(par[0])<=180 && Math.abs(par[1])<=90 ? par.slice(0,2) : null;
          destaques.push({graus, local, metros, retorno:m.modifier === 'uturn', via:etapa.name || etapa.ref || ''});
        }
      }
    }
    // Pesos de comparação. Retornos e conversões a partir de 135° contam em dobro.
    const peso = destaques.reduce((total,c) => total + (c.retorno || c.graus >= 135 ? 2 : 1), 0);
    return {destaques, incompleta, peso};
  }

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
    const base = livres[0] || ordenadas[0];
    // Compare só opções equivalentes em restrições e até 15% mais demoradas.
    // A ausência de manobras não deve ser interpretada como uma via sem curvas.
    if (!base.curvas || base.curvas.incompleta || !(base.duracao > 0)) return base.indice;
    const candidatas = ordenadas.filter(o =>
      o.dadosDisponiveis === base.dadosDisponiveis &&
      o.bloqueios.length === base.bloqueios.length &&
      o.bloqueios.some(x=>x.excedeDimensao) === base.bloqueios.some(x=>x.excedeDimensao) &&
      o.incertezas.length === base.incertezas.length &&
      o.curvas && !o.curvas.incompleta && o.duracao > 0 && o.duracao * 100 <= base.duracao * 115);
    return candidatas.reduce((melhor, o) => o.curvas.peso < melhor.curvas.peso ? o : melhor, base).indice;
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
  root.GPSSelecaoRotas={anguloConversao,analisarCurvas,classificar,recomendada,esperaEstimada,pontosDeDesvio};
})(globalThis);
