const test=require('node:test');
const assert=require('node:assert/strict');
require('../balancas.js');
require('../selecao-rotas.js');
const b=globalThis.GPSBalancas, r=globalThis.GPSSelecaoRotas;
const agora=Date.parse('2026-12-15T12:00:00Z');
const p={latitude:-23.55,longitude:-46.63};
const relato=(id,kind,min,location=p)=>({id,kind,location,observed_at:new Date(agora-min*60000)});
test('balanças móveis expiram em 30 minutos e fixas em 60',()=>{
  assert.deepEqual(b.ativos([relato('m','balanca_movel',30)],agora),[]);
  assert.equal(b.ativos([relato('f','balanca_fixa',59)],agora).length,1);
  assert.deepEqual(b.ativos([relato('f','balanca_fixa',60)],agora),[]);
});
test('encerramento suprime relato anterior e reabertura prevalece',()=>{
  const old=relato('m','balanca_movel',10), closed=relato('c','balanca_encerrada',5), reopened=relato('n','balanca_movel',1);
  assert.deepEqual(b.ativos([old,closed],agora),[]);
  assert.deepEqual(b.ativos([old,closed,reopened],agora).map(x=>x.id),['n']);
});
test('pontos distantes permanecem e horários futuros são rejeitados',()=>{
  assert.equal(b.ativos([relato('a','balanca_fixa',2),relato('b','balanca_movel',3,{latitude:-23.56,longitude:-46.63})],agora).length,2);
  assert.equal(b.ativos([relato('f','balanca_fixa',-3)],agora).length,0);
  assert.equal(b.idade(relato('a','balanca_fixa',7),agora),7);
});
test('prioriza alternativas sem bloqueios e sem incertezas',()=>{
  const o=(bloqueios,incertezas,duracao,dadosDisponiveis=true)=>({bloqueios,incertezas,duracao,dadosDisponiveis});
  assert.equal(r.recomendada([o([{}],[],100),o([],[],200),o([],[{}],80)]),1);
  assert.equal(r.recomendada([o([],[],200),o([],[],100)]),1);
  assert.equal(r.esperaEstimada([{chegada:10,liberacao:50}]),40);
  assert.equal(r.esperaEstimada([{chegada:10,liberacao:null}]),null);
});
test('pontos de desvio ficam em lados opostos da rota',()=>{
  const ps=r.pontosDeDesvio({geometry:{coordinates:[[-46.7,-23.55],[-46.6,-23.55]]}},0.5);
  assert.equal(ps.length,2);
  assert.ok(ps[0][0]>-23.55 && ps[1][0]<-23.55);
});

test('balança móvel avisa a 10 km, 5 km, 2 km e 500 m sem repetir',()=>{
  assert.equal(b.etapaMovel(10001),null);
  assert.equal(b.etapaMovel(10000),0);
  assert.equal(b.etapaMovel(8000,0),null);
  assert.equal(b.etapaMovel(5000,0),1);
  assert.equal(b.etapaMovel(2000,1),2);
  assert.equal(b.etapaMovel(500,2),3);
  assert.equal(b.etapaMovel(100,3),null);
  assert.equal(b.etapaMovel(49),null);
  assert.equal(b.etapaMovel(1900),2);
  assert.equal(b.textoDistancia(9950),'aproximadamente 10 quilômetros');
  assert.equal(b.textoDistancia(500),'aproximadamente 500 metros');
});

test('conversões medem a mudança de rumo e ignoram partida e rotatória', () => {
  const angulo = (antes,depois,type='turn') => r.anguloConversao({type,bearing_before:antes,bearing_after:depois});
  assert.equal(angulo(359,1),2);
  assert.equal(angulo(10,280),90);
  assert.equal(angulo(90,270),180);
  assert.equal(angulo(null,90),null);
  assert.equal(angulo(0,210,'depart'),null);
  assert.equal(angulo(0,210,'roundabout'),null);
  assert.equal(r.analisarCurvas({legs:[{steps:[]}]}).incompleta,true);
});

test('prioriza menos curvas fechadas sem sobrepor limites, incertezas ou tempo máximo', () => {
  const curva = graus => {
    // Inclua um traçado coerente: a análise atual também verifica a geometria.
    const centro=[-46.63,-23.55], rad=(graus??0)*Math.PI/180;
    const fim=[centro[0]+0.002*Math.sin(rad)/Math.cos(centro[1]*Math.PI/180),centro[1]+0.002*Math.cos(rad)];
    return r.analisarCurvas({geometry:{type:'LineString',coordinates:[[centro[0],centro[1]-0.002],centro,fim]},
      legs:[{steps:[{name:'Rua A',distance:200,maneuver:{type:'turn',location:centro,bearing_before:0,bearing_after:graus}}]}]});
  };
  const base = {duracao:100,dadosDisponiveis:true,bloqueios:[],incertezas:[],curvas:curva(135)};
  const suave = {...base,duracao:115,curvas:curva(25)};
  assert.equal(base.curvas.destaques[0].via,'Rua A');
  assert.equal(base.curvas.peso,2);
  assert.equal(r.recomendada([base,suave]),1);
  assert.equal(r.recomendada([base,{...suave,duracao:116}]),0);
  assert.equal(r.recomendada([base,{...suave,bloqueios:[{excedeDimensao:true}]}]),0);
  assert.equal(r.recomendada([base,{...suave,incertezas:[{}]}]),0);
  assert.equal(r.recomendada([base,{...suave,curvas:curva(undefined)}]),0);
});
