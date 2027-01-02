const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const ler=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const contexto=(extra={})=>{
  const c=vm.createContext({...extra});
  vm.runInContext(ler('selecao-rotas.js'),c);
  return c;
};
// Geometria sintética inspirada no desenho BR-163/marginal (não são coordenadas reais).
const p=[-56,-13], q=[-55.999,-13], fim=[-55.9998,-13.00008];
const partida=[-55.9999,-13];
const step=(type,antes,depois,local,modifier='right')=>({distance:100,name:'Rodovia de teste',maneuver:{type,modifier,bearing_before:antes,bearing_after:depois,location:local}});
const route=(coords,steps,duration=100)=>({weight_name:'truck',geometry:{type:'LineString',coordinates:coords},legs:[{steps}],distance:300,duration});
const agulha=()=>route([p,q,fim],[step('depart',90,90,p),step('turn',90,263,q,'sharp right'),step('arrive',263,0,fim)]);
const geometrica=()=>route([p,q,fim],[step('depart',90,90,p),step('arrive',263,0,fim)]);
const marginal=()=>route([p,[-55.99992,-13.00005],fim],[step('depart',90,90,p),step('turn',90,130,[-55.99992,-13.00005]),step('arrive',90,0,fim)],180);
const avaliacao=(api,r,extra={})=>({curvas:api.analisarCurvas(r),bloqueios:[],incertezas:[],dadosDisponiveis:true,duracao:r.duration,...extra});
const json=x=>JSON.parse(JSON.stringify(x));
test('reversão da tangente alerta mesmo quando o motor não cria instrução',()=>{
  const a=contexto().GPSSelecaoRotas;
  assert.equal(a.analisarCurvas(agulha()).criticas.length,1);
  const c=a.analisarCurvas(geometrica());
  assert.equal(c.criticas.length,1);
  assert.equal(c.criticas[0].origem,'geometria');
  assert(c.criticas[0].graus>150);
  assert.equal(a.analisarCurvas(marginal()).criticas.length,0);
  assert(a.manobraCritica({type:'turn',modifier:'uturn'}));
});
test('curva larga em arco não vira agulha de raio curto; duplicatas não criam falso retorno',()=>{
  const a=contexto().GPSSelecaoRotas;
  const arco=Array.from({length:37},(_,i)=>{
    const t=Math.PI*i/36;return [p[0]+0.001*Math.sin(t),p[1]+0.001*(1-Math.cos(t))];
  });
  assert.equal(a.analisarCurvas(route(arco,[step('depart',90,90,p),step('arrive',270,0,arco.at(-1))])).criticas.length,0);
  assert.equal(a.analisarCurvas(route([p,p,q,q],[step('depart',90,90,p),step('arrive',90,0,q)])).criticas.length,0);
  assert(a.analisarCurvas({legs:[]}).incompleta);
});
test('marginal sem agulha ganha mesmo sendo 80% mais longa; limite físico conhecido ainda tem prioridade',()=>{
  const a=contexto().GPSSelecaoRotas;
  const risco=avaliacao(a,agulha()), longa=avaliacao(a,marginal());
  assert.equal(a.recomendada([risco,longa]),1);
  assert.equal(a.recomendada([risco,{...longa,bloqueios:[{excedeDimensao:true}]}]),0);
  assert.equal(a.recomendada([risco]),0); // não impede a viagem
  assert.equal(a.recomendada([{...risco,dadosDisponiveis:false},{...longa,dadosDisponiveis:false}]),1);
});
test('evita junção derivada da resposta e rejeita desvio que termina em outro ponto',()=>{
  const a=contexto().GPSSelecaoRotas;
  assert.deepEqual(json(a.pontoParaEvitar([agulha()])),[q[1],q[0]]);
  assert.equal(a.pontoParaEvitar([agulha(),marginal()]),null);
  const pontos=[[p[1],p[0]],[fim[1],fim[0]]];
  assert(a.destinoPreservado(marginal(),agulha(),pontos));
  const distante=route([p,[-55.98,-13]],[],180);
  assert.equal(a.destinoPreservado(distante,agulha(),pontos),false);
});
test('aviso crítico não bloqueia início; instrução de curva é aviso, não ordem para virar',()=>{
  const avisos=[];
  const ctx=contexto({aviso:(...x)=>avisos.push(x)});
  vm.runInContext(ler('fontes/js/restricoes.js'),ctx);
  vm.runInContext(ler('fontes/js/manobras-e-legenda.js'),ctx);
  const a=avaliacao(ctx.GPSSelecaoRotas,agulha());
  assert.equal(ctx.impedirRotaIncompativel(a),false);
  assert.match(ctx.avisoDaViagem(a),/Nunca entre na contramão/);
  assert.match(ctx.textoCurtoDaManobra(agulha().legs[0].steps[1]),/confira o sentido/);
  assert.match(ctx.criarTextoDaManobra(agulha().legs[0].steps[1]),/confira o sentido/);
  assert.equal(ctx.impedirRotaIncompativel({...a,bloqueios:[{excedeDimensao:true,nome:'Viaduto'}]}),true);
});
async function simularCalculo(retornoExtra) {
  const chamadas=[], avisos=[], campos=new Map();
  campos.set('originInput',{value:'Origem'});
  campos.set('destinationInput',{value:'Destino'});
  const ctx=contexto({
    console:{warn(){}},setTimeout,clearTimeout,
    document:{getElementById:id=>{if(!campos.has(id))campos.set(id,{style:{},textContent:''});return campos.get(id)},body:{classList:{contains:()=>false}}},
    revisarPreenchimentoAutomaticoGps(){},obterParadasInformadas:()=>[],
    selectedRoutePointCoordinates:new Map([['originInput',[p[1],p[0]]],['destinationInput',[fim[1],fim[0]]]]),
    selectedFixedRouteDestination:null,obterPerfilCaminhao:()=>({}),parametrosDoCaminhao:()=>({}),
    consultarCaminhao:async(...args)=>{chamadas.push(args);if(chamadas.length===1)return {routes:[agulha()]};if(retornoExtra instanceof Error)throw retornoExtra;return {routes:retornoExtra};},
    aviso:(msg,t)=>avisos.push({msg,t}),mensagemErroDeRota:e=>e.message,RestriçõesCaminhoesSP:null,
    RestricoesCaminhoesSP:{carregar:async()=>true},stopsLayer:{clearLayers(){}},
    routeAlternatives:[],avaliacoesRotas:[],catalogoSPPronto:false,etapasFaladas:null,selectedRouteIndex:0,tripStartedForCurrentRoute:false
  });
  vm.runInContext(ler('fontes/js/calculo-de-rota.js'),ctx);
  ctx.avaliarAlternativasRotas=()=>{ctx.avaliacoesRotas=ctx.routeAlternatives.map(r=>avaliacao(ctx.GPSSelecaoRotas,r))};
  ctx.exibirAlternativasDeRota=()=>{};
  ctx.selecionarRota=i=>{ctx.selectedRouteIndex=i};
  assert(await ctx.calcularRota());
  return {ctx,chamadas,avisos,campos};
}
test('fluxo real de cálculo: única rota ruim provoca nova consulta, seleciona caminho sem agulha',async()=>{
  const {ctx,chamadas,campos}=await simularCalculo([marginal()]);
  assert.equal(chamadas.length,2);
  assert.deepEqual(json(chamadas[0][0]),json(chamadas[1][0]));
  assert.deepEqual(json(chamadas[1][3]),[q[1],q[0]]);
  assert.equal(ctx.routeAlternatives[ctx.selectedRouteIndex].duration,180);
  assert.equal(campos.get('startTripButton').style.display,'block');
});
test('falha no desvio conserva a rota e avisa sem impedir início',async()=>{
  const {ctx,chamadas,avisos,campos}=await simularCalculo(new Error('NoRoute'));
  assert.equal(chamadas.length,2);
  assert.equal(ctx.routeAlternatives.length,1);
  assert.match(avisos.at(-1).msg,/Nenhuma alternativa sem manobra crítica/);
  assert.equal(campos.get('startTripButton').style.display,'block');
});
test('busca exata de Inpasa precede resultados não relacionados',()=>{
  const c=contexto();
  vm.runInContext(ler('fontes/js/busca-de-destino.js'),c);
  const rank=c.prioridadeDaSugestao;
  assert(rank('inpasa',{name:'Inpasa Brasil',detail:'Nova Mutum MT'})<rank('inpasa',{name:'Base da Polícia Rodoviária Federal',detail:'BR-163 Nova Mutum'}));
  assert.equal(c.termoDeBuscaAproximado('inpasa','in'),false);
  assert.equal(c.termoDeBuscaAproximado('inpasa','inpasa'),true);
});
test('registro de Nova Mutum documenta revisão sem inventar portaria nem coordenada de acesso',()=>{
  const e=JSON.parse(ler('dados/empresas.json')).find(e=>e.id==='gps-044');
  assert.equal(e.acesso_viario.status,'revisao_pendente');
  assert.match(e.acesso_viario.fonte,/novarotadooeste\.com\.br/);
  assert.equal(e.localizacao_referencia.status,'referencia');
  assert(!('lat' in e.acesso_viario));
  assert(!('lng' in e.acesso_viario));
  assert(!e.gate);
});

test('scripts de busca e catálogo usam URL versionada para evitar mistura de versões do PWA',()=>{
  const index=ler('index.html'),sw=ler('service-worker.js'),empresa=ler('js/empresas.js');
  for(const asset of ['./js/modular/app-legado.js?v=108','./js/empresas.js?v=102']){
    assert(index.includes('src="'+asset+'"'));
    assert(sw.includes("'"+asset+"'"));
  }
  assert(sw.includes("'./dados/empresas.json?v=102'"));
  assert(empresa.includes("fetch('./dados/empresas.json?v=102')"));
});

test('inversão a 9 m da portaria é detectada também no sentido inverso',()=>{
  const api=contexto().GPSSelecaoRotas;
  const coords=[p,q,[-55.99908,-13.00001]];
  for(const linha of [coords,[...coords].reverse()]){
    const r=route(linha,[step('depart',90,90,linha[0]),step('arrive',270,0,linha.at(-1))]);
    assert.equal(api.analisarCurvas(r).criticas.length,1);
    assert.equal(api.recomendada([avaliacao(api,r),avaliacao(api,marginal())]),1);
  }
});
