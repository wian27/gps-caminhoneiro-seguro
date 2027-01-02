/* Classificação das alternativas a partir das restrições cadastradas. */
(function(root){
  'use strict';
  const tiposDeConversao = new Set(['turn','continue','end of road','fork','on ramp','off ramp','merge','new name']);
  /** Mede a mudança de rumo em graus, inclusive ao cruzar o norte (359° → 1°). */
  function anguloConversao(manobra) {
    if (!manobra || !tiposDeConversao.has(manobra.type)) return null;
    const {bearing_before:antes, bearing_after:depois} = manobra;
    if (![antes,depois].every(v => Number.isFinite(v) && v >= 0 && v <= 360)) return null;
    return Math.abs((depois - antes + 540) % 360 - 180);
  }

  // Critério conservador de triagem, não uma medição de raio nem prova de contramão.
  const LIMIAR_CRITICO = 150, JANELA_METROS = 18;
  const coordenada = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
  function vetor(a,b) {
    return [(b[0]-a[0])*111320*Math.cos((a[1]+b[1])*Math.PI/360), (b[1]-a[1])*111320];
  }
  const distancia = (a,b) => Math.hypot(...vetor(a,b));
  function anguloVetores(a,b,c) {
    const u=vetor(a,b), v=vetor(b,c), nu=Math.hypot(...u), nv=Math.hypot(...v);
    // Evite classificar ruído de arredondamento como uma manobra.
    if (nu < 5 || nv < 5) return null;
    return Math.acos(Math.max(-1,Math.min(1,(u[0]*v[0]+u[1]*v[1])/(nu*nv))))*180/Math.PI;
  }
  /** Procura inversões bruscas no próprio traçado, mesmo sem instrução explícita do motor.
   * A janela curta distingue uma agulha fechada de um retorno largo em arco.
   */
  function inversoesDaGeometria(rota) {
    const linha=rota?.geometry?.type==='LineString' ? rota.geometry.coordinates : null;
    if (!Array.isArray(linha) || linha.length<2 || !linha.every(coordenada)) return {criticas:[],incompleta:true};
    const dist=[0];
    for(let i=1;i<linha.length;i++) dist.push(dist[i-1]+distancia(linha[i-1],linha[i]));
    const total=dist.at(-1), criticas=[];
    let antes=0, depois=1;
    function interpolar(i,metros) {
      if (dist[i+1]===dist[i]) return linha[i];
      const t=(metros-dist[i])/(dist[i+1]-dist[i]);
      return linha[i].map((v,k)=>v+(linha[i+1][k]-v)*t);
    }
    for(let i=1;i<linha.length-1;i++) {
      const m=dist[i];
      // Perto da portaria, use o trecho disponível. anguloVetores exige 5 m por lado.
      const inicio=Math.max(0,m-JANELA_METROS), fim=Math.min(total,m+JANELA_METROS);
      while(antes+1<i && dist[antes+1]<=inicio) antes++;
      depois=Math.max(depois,i);
      while(depois+1<linha.length-1 && dist[depois+1]<fim) depois++;
      const graus=anguloVetores(interpolar(antes,inicio),linha[i],interpolar(depois,fim));
      if (graus===null || graus<LIMIAR_CRITICO) continue;
      const item={graus,local:linha[i].slice(0,2),metros:m,retorno:false,via:'',critica:true,origem:'geometria'};
      const ultimo=criticas.at(-1);
      if (ultimo && m-ultimo.metros<2*JANELA_METROS) {
        if (graus>ultimo.graus) criticas[criticas.length-1]=item;
      } else criticas.push(item);
    }
    return {criticas,incompleta:false};
  }

  /** Examina instruções e geometria. Manobras críticas são avisos, não proibições. */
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
        if (!tiposDeConversao.has(m.type) && m.modifier!=='uturn') continue;
        const graus = anguloConversao(m);
        if (graus === null) incompleta = true;
        if (graus >= 90 || m.modifier === 'uturn' || m.modifier?.startsWith('sharp ')) {
          const par = m.location ?? etapa.geometry?.coordinates?.[0];
          const local = coordenada(par) ? par.slice(0,2) : null;
          destaques.push({graus, local, metros, retorno:m.modifier === 'uturn', via:etapa.name || etapa.ref || '',
            critica:manobraCritica(m), origem:'manobra'});
        }
      }
    }
    const geometria=inversoesDaGeometria(rota);
    for (const curva of geometria.criticas) {
      const proxima=destaques.find(d=>d.local && distancia(d.local,curva.local)<25 &&
        (d.metros==null || Math.abs(d.metros-curva.metros)<60));
      if (proxima) {
        proxima.critica=true;
        proxima.graus=Math.max(proxima.graus??0,curva.graus);
      } else destaques.push(curva);
    }
    destaques.sort((a,b)=>(a.metros??Infinity)-(b.metros??Infinity));
    const criticas=destaques.filter(c=>c.critica);
    const peso = destaques.reduce((total,c) => total + (c.critica ? 4 : c.graus >= 135 ? 2 : 1), 0);
    return {destaques, criticas, incompleta:incompleta||geometria.incompleta, peso};
  }

  const riscoCritico = a => Boolean(a?.curvas?.criticas?.length);
  const manobraCritica = m => m?.modifier==='uturn' || anguloConversao(m)>=LIMIAR_CRITICO;
  const incompatibilidade = a => a.bloqueios.some(x=>x.excedeDimensao);
  /** Respeite restrições verificadas; entre alternativas equivalentes, priorize
   * a ausência de conversões críticas antes da duração.
   */
  function classificar(opcoes){
    return opcoes.map((o,i)=>({...o,indice:i})).sort((a,b)=>
      Number(incompatibilidade(a))-Number(incompatibilidade(b)) ||
      Number(!a.dadosDisponiveis)-Number(!b.dadosDisponiveis) ||
      a.bloqueios.length-b.bloqueios.length ||
      a.incertezas.length-b.incertezas.length ||
      Number(riscoCritico(a))-Number(riscoCritico(b)) ||
      (Number(a.duracao)||0)-(Number(b.duracao)||0) || a.indice-b.indice);
  }
  function recomendada(opcoes){
    if(!opcoes.length)return 0;
    const ordenadas=classificar(opcoes);
    const livres=ordenadas.filter(o=>!incompatibilidade(o) && o.dadosDisponiveis && !o.bloqueios.length && !o.incertezas.length);
    const base = livres[0] || ordenadas[0];
    if (!base.curvas || base.curvas.incompleta || !(base.duracao > 0)) return base.indice;
    const candidatas = ordenadas.filter(o =>
      incompatibilidade(o) === incompatibilidade(base) &&
      riscoCritico(o) === riscoCritico(base) &&
      o.dadosDisponiveis === base.dadosDisponiveis &&
      o.bloqueios.length === base.bloqueios.length &&
      o.bloqueios.some(x=>x.excedeDimensao) === base.bloqueios.some(x=>x.excedeDimensao) &&
      o.incertezas.length === base.incertezas.length &&
      o.curvas && !o.curvas.incompleta && o.duracao > 0 && o.duracao * 100 <= base.duracao * 115);
    return candidatas.reduce((melhor, o) => o.curvas.peso < melhor.curvas.peso ? o : melhor, base).indice;
  }

  /** Uma tentativa de evitar a junção crítica, mantendo os pontos originais.
   * O motor continua responsável por sentido, restrições e conectividade.
   */
  function pontoParaEvitar(rotas) {
    if(!rotas.length) return null;
    const analises=rotas.map(analisarCurvas);
    if(analises.some(a=>!a.criticas.length)) return null;
    const local=analises[0].criticas[0]?.local;
    return coordenada(local) ? [local[1],local[0]] : null;
  }
  /** Não aceite um desvio que apenas projete o destino sobre outra rua distante. */
  function destinoPreservado(rota, original, pontos) {
    const a=rota?.geometry?.coordinates,b=original?.geometry?.coordinates;
    if(!a?.length||!b?.length||pontos.length!==2) return false;
    return [0,1].every(i=>{
      const solicitado=[pontos[i][1],pontos[i][0]];
      const fim=i?a.at(-1):a[0], anterior=i?b.at(-1):b[0];
      return [solicitado,fim,anterior].every(coordenada) &&
        distancia(fim,solicitado)<=Math.min(250,distancia(anterior,solicitado)+30);
    });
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
  root.GPSSelecaoRotas={anguloConversao,analisarCurvas,classificar,recomendada,riscoCritico,manobraCritica,pontoParaEvitar,destinoPreservado,esperaEstimada,pontosDeDesvio};
})(globalThis);
