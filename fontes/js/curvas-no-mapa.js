/* CURVAS NA PRÉVIA • somente a alternativa selecionada */
let camadaCurvas = null;
let curvasMarcadas = [];
const municipiosCurvas = new Map();
let filaMunicipiosCurvas = Promise.resolve();
function consultarMunicipioCurva(curva, botao) {
  const {lat,lng}=curva.centro;
  const chave=lat.toFixed(5)+','+lng.toFixed(5);
  const aplicar=local=>{
    if (!curvasMarcadas.includes(curva)) return;
    curva.rotulo.textContent=curva.textoBase+' · '+local;
    if(botao) botao.textContent=curva.rotulo.textContent;
  };
  if(municipiosCurvas.has(chave)) {aplicar(municipiosCurvas.get(chave));return;}
  if(!navigator.onLine) {aplicar('Município não identificado');return;}
  if(!curva.consultaMunicipio) {
    curva.consultaMunicipio=filaMunicipiosCurvas.then(async()=>{
      if(!curvasMarcadas.includes(curva)) return 'Município não identificado';
      try {
        const p=new URLSearchParams({lat:String(lat),lon:String(lng),lang:'pt',limit:'1'});
        const r=await fetch('https://photon.komoot.io/reverse?'+p,{signal:AbortSignal.timeout(8000)});
        if(!r.ok) throw Error();
        const a=(await r.json()).features?.[0]?.properties;
        if(String(a?.countrycode||'').toLowerCase()!=='br') return 'Município não identificado';
        const uf=siglaUfAdmin(a);
        if(!uf) return 'Município não identificado';
        const catalogo=await carregarCatalogoMunicipios();
        const nomes=[a.city,a.town,a.municipality,a.county].filter(Boolean).map(normalizarTextoDeBusca);
        const municipio=catalogo.find(m=>m.uf===uf&&nomes.includes(m.busca));
        if(!municipio) return 'Município não identificado';
        const local='Município de referência: '+municipio.nome+' / '+uf;
        if(municipiosCurvas.size>=200) municipiosCurvas.delete(municipiosCurvas.keys().next().value);
        municipiosCurvas.set(chave,local);return local;
      } catch {return 'Município não identificado';}
    });
    filaMunicipiosCurvas=curva.consultaMunicipio.then(local=>{
      if(local==='Município não identificado') curva.consultaMunicipio=null;
      return new Promise(resolve=>setTimeout(resolve,1100));
    });
  }
  void curva.consultaMunicipio.then(aplicar);
}

function limparCurvasDaRota() {
  if (camadaCurvas && map?.hasLayer(camadaCurvas)) map.removeLayer(camadaCurvas);
  camadaCurvas = null;
  curvasMarcadas = [];
  const botao = document.getElementById('previewBends');
  if (botao) botao.hidden = true;
}

/** No mapa os pares são [latitude, longitude]. A geometria GeoJSON usa a ordem inversa. */
function marcarCurvasDaRota(rota) {
  limparCurvasDaRota();
  if (!map || document.body.classList.contains('navigation-mode')) return;
  const curvas = globalThis.GPSSelecaoRotas?.analisarCurvas(rota)?.destaques || [];
  const linha = rota.geometry?.type === 'LineString' ? rota.geometry.coordinates : [];
  let inicio = 0;
  camadaCurvas = L.layerGroup();
  for (const curva of curvas) {
    if (!curva.local) continue;
    const centro = L.latLng(curva.local[1], curva.local[0]);
    // Percorra o traçado na ordem da viagem para distinguir passagens repetidas.
    let vertice = -1;
    for (let i = inicio; i < linha.length; i++) {
      if (Math.abs(linha[i][1]-centro.lat)<0.00002 && Math.abs(linha[i][0]-centro.lng)<0.00002) {
        vertice = i;
        inicio = i+1;
        break;
      }
    }
    function lado(passo) {
      const pontos = [];
      let anterior = centro, sobra = 32;
      if (vertice < 0) return pontos;
      for (let i = vertice+passo; linha[i] && sobra>0; i+=passo) {
        const proximo = L.latLng(linha[i][1], linha[i][0]);
        const distancia = anterior.distanceTo(proximo);
        if (distancia > sobra) {
          const f = sobra/distancia;
          pontos.push(L.latLng(anterior.lat+(proximo.lat-anterior.lat)*f, anterior.lng+(proximo.lng-anterior.lng)*f));
          break;
        }
        pontos.push(proximo);
        sobra -= distancia;
        anterior = proximo;
      }
      return pontos;
    }
    const trecho = [...lado(-1).reverse(), centro, ...lado(1)];
    if (trecho.length>1) L.polyline(trecho,{color:'#f26000',weight:10,opacity:1,interactive:false}).addTo(camadaCurvas);
    const rotulo = document.createElement('span');
    rotulo.textContent = [curva.critica ? 'Manobra crítica — confira sentido e espaço' : curva.retorno ? 'Retorno' : 'Curva fechada',
      curva.graus == null ? '' : Math.round(curva.graus)+'°', curva.via,
      curva.metros == null ? '' : formatarDistancia(curva.metros)+' da partida',
      curva.metros == null || !Number.isFinite(rota.distance) ? '' :
        formatarDistancia(Math.max(0,rota.distance-curva.metros))+' até o destino'].filter(Boolean).join(' · ');
    const marcador = L.circleMarker(centro,{radius:8,fillColor:'#cc4300',color:'#fff',weight:2,fillOpacity:1,
      className:'curva-fechada',bubblingMouseEvents:false}).bindPopup(rotulo).addTo(camadaCurvas);
    const item={centro,marcador,rotulo,textoBase:rotulo.textContent};
    rotulo.textContent += ' · Município não identificado';
    marcador.on('popupopen',()=>consultarMunicipioCurva(item));
    curvasMarcadas.push(item);
  }
  if (!curvasMarcadas.length) return;
  camadaCurvas.addTo(map);
  const botao = document.getElementById('previewBends');
  botao.textContent = 'Ver curvas em laranja ('+curvasMarcadas.length+')';
  botao.hidden = false;
}

/** Mantém a escolha de rota ao aproximar uma das manobras. */
function verCurvasDaRota() {
  function focar(curva) {
    if (!curvasMarcadas.includes(curva)) return;
    recolherPainelDeRotasNoMapa();
    mapFollowEnabled = false;
    map.setView(curva.centro,17,{animate:false});
    curva.marcador.openPopup();
  }
  if (curvasMarcadas.length===1) return focar(curvasMarcadas[0]);
  const menu = document.getElementById('pointActions');
  menu.querySelector('h2').textContent = 'Curvas em laranja';
  const lista = menu.querySelector('.point-actions');
  lista.replaceChildren();
  for (const curva of curvasMarcadas) {
    const botao = document.createElement('button');
    botao.className = 'btn secondary full';
    botao.textContent = curva.rotulo.textContent;
    botao.onclick = () => { menu.close(); focar(curva); };
    lista.append(botao);
    consultarMunicipioCurva(curva,botao);
  }
  menu.showModal();
}
