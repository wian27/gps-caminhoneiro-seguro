const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function motor(fetch) {
  const ctx = vm.createContext({fetch, navigator:{onLine:true}, AbortController, setTimeout, clearTimeout});
  for (const arquivo of ['viadutos-e-paradas','restricoes','motor-caminhao','manobras-e-legenda']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../fontes/js',arquivo+'.js'),'utf8'),ctx);
  }
  return ctx;
}

const perfil = {height_m:4.4,margin_m:0.15,width_m:2.6,length_m:25,pbtc_t:74,axles:9,speed_limit_kmh:90,name:'ABC1D23'};
const pontos = [[-23.55,-46.63],[-23.61,-46.68]];
const exemplo = () => ({code:'Ok',routes:[{weight_name:'truck',duration:90,distance:1200,legs:[{steps:[]}],
  geometry:{type:'LineString',coordinates:[[-46.63,-23.55],[-46.68,-23.61]]}}]});

test('envia perfil de caminhão sem nome ou placa e mantém a margem', async () => {
  const m = motor(async (url, op) => {
    const pedido = JSON.parse(op.body);
    assert.equal(op.method,'POST');
    assert.equal(op.credentials,'omit');
    assert.ok(op.headers['X-Client-Id']);
    assert.equal(pedido.costing,'truck');
    assert.equal(pedido.alternates,2);
    assert.deepEqual(pedido.locations[0],{lat:-23.55,lon:-46.63,type:'break',search_filter:{exclude_restricted:true}});
    assert.equal(pedido.locations[1].preferred_side,'same');
    assert.equal(pedido.locations[1].search_filter.exclude_restricted,true);
    assert.ok(!op.body.includes(perfil.name));
    const t=pedido.costing_options.truck;
    assert.deepEqual([t.height,t.width,t.length,t.weight,t.axle_count,t.top_speed],[4.55,2.6,25,74,9,90]);
    assert.ok(!('axle_load' in t));
    assert.equal(t.hgv_no_access_penalty,43200);
    assert.equal(t.ignore_oneways,false);
    assert.equal(t.ignore_restrictions,false);
    return {ok:true,json:async()=>exemplo()};
  });
  const d=await m.consultarCaminhao(pontos,m.parametrosDoCaminhao(perfil));
  assert.equal(m.situacaoDoMotor(d.routes[0],perfil),'');
  assert.match(m.situacaoDoMotor(d.routes[0],{...perfil,length_m:30}),/mudou/);
});

test('distingue desvio de parada e conserva o perfil em ambos', () => {
  const m=motor(), t=m.parametrosDoCaminhao(perfil);
  for (const desvio of [false,true]) {
    const d=m.pedidoDeCaminhao([pontos[0],[-23.58,-46.64],pontos[1]],t,desvio);
    assert.equal(d.costing,'truck');
    assert.equal(d.costing_options.truck,t);
    assert.equal(d.alternates,0);
    assert.equal(d.locations[1].type,desvio?'through':'break');
  }
});

test('não troca silenciosamente para carro em erro, limite de serviço ou rota ausente',async () => {
  for (const [resposta, codigo] of [
    [{ok:true,json:async()=>({code:'NoRoute'})},'no-route'],
    [{status:429},'truck-limit'],
    [{ok:true,json:async()=>{const r=exemplo();r.routes[0].weight_name='auto';return r;}},'route-service'],
    [null,'route-network']
  ]) {
    const chamadas=[];
    const m=motor(async url=>{chamadas.push(url);if(!resposta)throw Error();return resposta;});
    await assert.rejects(m.consultarCaminhao(pontos,m.parametrosDoCaminhao({})),e=>e.routeErrorCode===codigo);
    assert.equal(chamadas.length,1);
    assert.ok(!chamadas[0].includes('project-osrm'));
  }
});

test('avisa sobre dados parciais, antigos e limites do provedor', () => {
  const m=motor();
  const parcial=m.parametrosDoCaminhao({height_m:4,margin_m:0});
  assert.equal(parcial.height,4);
  assert.ok(!('weight' in parcial));
  const r=m.validarRotasCaminhao(exemplo(),parcial).routes[0];
  assert.match(m.situacaoDoMotor(r,{height_m:4,margin_m:0}),/padrão.*peso/);
  assert.match(m.situacaoDoMotor({},perfil),/antiga/);
  assert.throws(()=>m.parametrosDoCaminhao({...perfil,pbtc_t:105}),/truck-profile/);
  assert.throws(()=>m.parametrosDoCaminhao({...perfil,height_m:10}),/truck-profile/);
  assert.equal(m.textoCurtoDaManobra({maneuver:{type:'end of road',modifier:'right'}}),'vire à direita');
});

test('tentativa adicional exclui apenas junção identificada, preservando destino e perfil',()=>{
  const m=motor(), t=m.parametrosDoCaminhao(perfil);
  const d=JSON.parse(JSON.stringify(m.pedidoDeCaminhao(pontos,t,false,[-23.57,-46.65])));
  assert.deepEqual(d.exclude_locations,[{lat:-23.57,lon:-46.65}]);
  assert.deepEqual(d.locations.map(x=>[x.lat,x.lon]),pontos);
  assert.equal(d.costing,'truck');
  assert.equal(d.costing_options.truck.ignore_oneways,false);
  assert.equal(d.locations[1].preferred_side,'same');
});
