/* Restrições municipais de caminhões em São Paulo.
   Geometrias aproximadas de eixos viários do GeoSampa. Confirme a sinalização. */
(function (root) {
  'use strict';
  let dados, consulta;
  const X = 102100, Y = 111320;
  const relogio = new Intl.DateTimeFormat('en-US', {
    timeZone:'America/Sao_Paulo', weekday:'short', year:'numeric', month:'2-digit',
    day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  /** restricoes-sp.js — pascoa. */
  function pascoa(ano) {
    const a=ano%19,b=Math.floor(ano/100),c=ano%100,d=Math.floor(b/4),e=b%4;
    const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30;
    const i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
    const n=h+l-7*m+114;
    return Date.UTC(ano,Math.floor(n/31)-1,n%31+1);
  }
  /** restricoes-sp.js — feriado. */
  function feriado(ano,mes,dia) {
    const fixos=['01-01','01-25','04-21','05-01','07-09','09-07','10-12','11-02','11-15','11-20','12-25'];
    if (fixos.includes(String(mes).padStart(2,'0')+'-'+String(dia).padStart(2,'0'))) return true;
    const data=Date.UTC(ano,mes-1,dia), p=pascoa(ano);
    return data===p-2*86400000 || data===p+60*86400000;
  }
  /** restricoes-sp.js — horario ativo. */
  function horarioAtivo(instante) {
    const parts=Object.fromEntries(relogio.formatToParts(new Date(instante)).map(p=>[p.type,p.value]));
    if (feriado(+parts.year,+parts.month,+parts.day)) return false;
    const min=(+parts.hour)*60+(+parts.minute);
    if (['Mon','Tue','Wed','Thu','Fri'].includes(parts.weekday)) return min>=300 && min<1260;
    return parts.weekday==='Sat' && min>=600 && min<840;
  }
  /** restricoes-sp.js — xy. */
  function xy(p) { return [p[0]*X,p[1]*Y]; }
  /** restricoes-sp.js — distancia. */
  function distancia(a,b) {
    const rad=Math.PI/180, dlat=(b[1]-a[1])*rad, dlon=(b[0]-a[0])*rad;
    const h=Math.sin(dlat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dlon/2)**2;
    return 12710000*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  /** restricoes-sp.js — dist segmento. */
  function distSegmento(p,a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1],d=dx*dx+dy*dy;
    const t=d ? Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/d)) : 0;
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  }
  /** restricoes-sp.js — dentro zona. */
  function dentroZona(p,poligono,margem=35) {
    const rings=poligono.type==='Polygon' ? [poligono.coordinates] :
      poligono.type==='MultiPolygon' ? poligono.coordinates : [];
    for (const ringsPolygon of rings) {
      let inside=false,near=false;
      for (let r=0;r<ringsPolygon.length;r++) {
        const ring=ringsPolygon[r]; let hit=false;
        for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
          const a=ring[i],b=ring[j];
          if ((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) hit=!hit;
          if (distSegmento(xy(p),xy(a),xy(b))<=margem) near=true;
        }
        if (r===0) inside=hit; else if (hit) inside=false;
      }
      if (inside && !near) return true;
    }
    return false;
  }
  /** restricoes-sp.js — bounds. */
  function bounds(points) {
    let b=[Infinity,Infinity,-Infinity,-Infinity];
    for (const p of points) { b[0]=Math.min(b[0],p[0]);b[1]=Math.min(b[1],p[1]);b[2]=Math.max(b[2],p[0]);b[3]=Math.max(b[3],p[1]); }
    return b;
  }
  /** restricoes-sp.js — perto. */
  function perto(p,b,t=0.0005) {return p[0]>=b[0]-t && p[0]<=b[2]+t && p[1]>=b[1]-t && p[1]<=b[3]+t;}
  const cache = new WeakMap();
  /** restricoes-sp.js — preparar. */
  function preparar(d) {
    if (cache.has(d)) return cache.get(d);
    const polygons=d.zone.type==='Polygon' ? [d.zone.coordinates] : d.zone.coordinates;
    const area=bounds(polygons.flat(2));
    const roads=d.roads.map(r=>{
      const edges=[];
      for (const line of r.lines) for (let i=1;i<line.length;i++) {
        const a=line[i-1],b=line[i],aa=xy(a),bb=xy(b),len=Math.hypot(bb[0]-aa[0],bb[1]-aa[1]);
        if (len>0.5) edges.push({a:aa,b:bb,box:bounds([a,b]),dx:(bb[0]-aa[0])/len,dy:(bb[1]-aa[1])/len});
      }
      return {name:r.name,box:bounds(r.lines.flat()),edges};
    });
    const extent=bounds([[area[0],area[1]],[area[2],area[3]],...roads.flatMap(r=>[[r.box[0],r.box[1]],[r.box[2],r.box[3]]])]);
    const result={area,extent,roads};cache.set(d,result);return result;
  }
  /** restricoes-sp.js — proxima liberacao. */
  function proximaLiberacao(instante) {
    if (!horarioAtivo(instante)) return instante;
    const minuto=60000, base=Math.floor(instante/minuto)*minuto;
    let antes=0;
    for(let n=15;n<=3*24*60;n+=15) {
      if (!horarioAtivo(base+n*minuto)) {
        let depois=n;
        while(depois-antes>1) {
          const meio=Math.floor((antes+depois)/2);
          if(horarioAtivo(base+meio*minuto)) antes=meio; else depois=meio;
        }
        return base+depois*minuto;
      }
      antes=n;
    }
    return null;
  }
  /** restricoes-sp.js — analisar rota. */
  function analisarRota(route,d=dados,agora=Date.now()) {
    const pts=route?.geometry?.coordinates;
    if (!d || !Array.isArray(pts) || pts.length<2) return [];
    const prepared=preparar(d), lengths=[],duracao=Number(route.duration)||0;
    let total=0;
    for(let i=1;i<pts.length;i++){const n=distancia(pts[i-1],pts[i]);lengths.push(n);total+=n;}
    if (!total) return [];
    let percorrido=0,areaAtiva=null;
    const encontrados=new Map(), horarioPorMinuto=new Map();
    /** restricoes-sp.js — ativo. */
    const ativo=instante=>{const minuto=Math.floor(instante/60000);if(!horarioPorMinuto.has(minuto)) horarioPorMinuto.set(minuto,horarioAtivo(instante));return horarioPorMinuto.get(minuto);};
    for(let i=1;i<pts.length;i++) {
      const a=pts[i-1],b=pts[i],len=lengths[i-1], passos=Math.max(1,Math.ceil(len/20));
      const ax=xy(a),bx=xy(b),vlen=Math.hypot(bx[0]-ax[0],bx[1]-ax[1]);
      if (vlen && Math.max(a[0],b[0])>=prepared.extent[0]-0.002 && Math.min(a[0],b[0])<=prepared.extent[2]+0.002 &&
          Math.max(a[1],b[1])>=prepared.extent[1]-0.002 && Math.min(a[1],b[1])<=prepared.extent[3]+0.002) {
        const dx=(bx[0]-ax[0])/vlen,dy=(bx[1]-ax[1])/vlen;
        for(let j=0;j<passos;j++){
          const t=(j+.5)/passos,p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
          const chegada=agora+duracao*1000*(percorrido+len*t)/total;
          if (!ativo(chegada)) continue;
          if (perto(p,prepared.area,0) && dentroZona(p,d.zone)) areaAtiva=chegada;
          const v=xy(p);
          for (const road of prepared.roads) {
            if (!perto(p,road.box)) continue;
            const match=road.edges.some(e=>perto(p,e.box) && Math.abs(dx*e.dx+dy*e.dy)>=0.82 && distSegmento(v,e.a,e.b)<=35);
            if(match) {
              const item=encontrados.get(road.name)||{metros:0,chegada};
              item.metros+=len/passos; item.chegada=chegada; encontrados.set(road.name,item);
            }
          }
        }
      }
      percorrido+=len;
    }
    const eventos=[];
    if(areaAtiva!==null) eventos.push({id:'zmrc-sp',nome:'ZMRC de São Paulo',chegada:areaAtiva,
      liberacao:proximaLiberacao(areaAtiva),mensagem:'A rota passa pela ZMRC de São Paulo no horário de restrição para caminhões.'});
    for(const [name,item] of encontrados) if(item.metros>=30) eventos.push({id:'via-'+name,nome:name,chegada:item.chegada,
      liberacao:proximaLiberacao(item.chegada),mensagem:name+' tem restrição para caminhões neste horário.'});
    return eventos;
  }
  /** restricoes-sp.js — avaliar rota. */
  function avaliarRota(route,d=dados,agora=Date.now()) {
    const avisos=analisarRota(route,d,agora).map(evento=>evento.mensagem);
    if(avisos.length) avisos.push('Confira sinalização, limites dos trechos e eventual autorização especial (AETC).');
    return avisos;
  }
  /** restricoes-sp.js — carregar. Operações: faz uma consulta de rede. Caminhos: ./dados/restricoes-caminhoes-sp.json. */
  function carregar() {
    if (dados) return Promise.resolve(dados);
    consulta ??= fetch('./dados/restricoes-caminhoes-sp.json',{signal:AbortSignal.timeout(10000)})
      .then(r=>{if(!r.ok)throw Error('Catálogo de restrições indisponível');return r.json();})
      .then(d=>{preparar(d);dados=d;return d;})
      .catch(e=>{consulta=undefined;console.warn(e);return null;});
    return consulta;
  }
  /** Desenha o gráfico na tela selecionada. Operações: atualiza o conteúdo da tela. */
  function desenhar(map,layer,L) {
    if (!dados || !map || !layer || map.getZoom()<11) return;
    const hora='Segunda a sexta, 05h–21h; sábado, 10h–14h. Exceto feriados.';
    /** restricoes-sp.js — popup. Operações: atualiza o conteúdo da tela. */
    function popup(nome) {
      const box=document.createElement('div'),title=document.createElement('strong'),p=document.createElement('p'),a=document.createElement('a');
      title.textContent=nome;p.textContent=hora+' Confira a sinalização e as condições da AETC.';
      a.href=dados.law;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Portaria municipal 137/2018';
      box.append(title,p,a);return box;
    }
    L.geoJSON(dados.zone,{interactive:false,style:{color:'#a34d16',weight:2,fillColor:'#f5a623',fillOpacity:0.09,dashArray:'5 6'}}).addTo(layer);
    if(map.getZoom()<=13 && dentroZona([-46.6333,-23.5505],dados.zone)) {
      L.marker([-23.5505,-46.6333],{icon:L.divIcon({className:'',html:'<span style="background:#a34d16;color:white;padding:3px 6px;border-radius:4px;font-weight:bold">ZMRC</span>',iconSize:[52,22]})}).bindPopup(popup('Zona de Máxima Restrição de Circulação')).addTo(layer);
    }
    if(map.getZoom()<13)return;
    const view=map.getBounds().pad(.1);
    for(const road of dados.roads) {
      const lines=road.lines.filter(line=>line.some(p=>view.contains([p[1],p[0]])));
      if(!lines.length)continue;
      const latlngs=lines.map(line=>line.map(p=>[p[1],p[0]]));
      L.polyline(latlngs,{color:'#b53d29',weight:5,opacity:.8,dashArray:'7 5'}).bindPopup(popup(road.name+' · Via Estrutural Restrita')).addTo(layer);
    }
  }
  root.RestricoesCaminhoesSP={carregar,desenhar,avaliarRota,analisarRota,proximaLiberacao,horarioAtivo,dentroZona};
})(globalThis);
