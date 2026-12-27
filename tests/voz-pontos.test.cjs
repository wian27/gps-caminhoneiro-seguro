const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../fontes/js/cadastro-por-voz.js','utf8');
async function ditar(...parts){
  const fields={}, opened=[], recognition={start(){}};
  const getElementById=id=>fields[id]??={value:'',classList:{add(){}},querySelectorAll:()=>[],reset(){},scrollIntoView(){}};
  const context={document:{getElementById},currentAdminRole:'master',adminRecordEdit:null,
    criarReconhecimentoVoz:()=>recognition,ultimaPosicaoGps:null,navigator:{},
    normalizarTextoDeBusca:s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),
    encerrarEdicaoRegistroAdmin(){},abrirPainel(){},abrirSecaoAdmin:s=>opened.push(s)};
  vm.runInNewContext(source,context);
  context.atualizarCamposAdmin=()=>{};
  context.iniciarAssistenteVozAdmin();
  const event={results:parts.map(transcript=>[{transcript},{transcript:'outra alternativa'}])};
  await recognition.onresult(event);
  await recognition.onresult(event);
  assert.equal(opened.length,1);
  return opened[0]==='fuel'?fields.adminFuelName.value:fields.adminRecordType.value;
}
test('uma gravação abre um cadastro',async()=>{
  assert.equal(await ditar('Posto','São José'),'São José');
  assert.equal(await ditar('Posto de gasolina Sol'),'Sol');
  assert.equal(await ditar('posto policial'),'police_base');
  assert.equal(await ditar('posto de pesagem'),'weigh_station');
});
test('tipos de ponto por voz',async()=>{
  for(const [type,label] of Object.entries({farm:'Fazenda',warehouse:'Armazém',mill:'Usina',radar:'Radar fixo',speed_bump:'Lombada',viaduto:'Viaduto',restriction:'Restrição rodoviária',dirt:'Trecho sem pavimento',mountain_pass:'Trecho de serra',truck_gate:'Portaria',toll:'Pedágio',restaurant:'Restaurante',snack_bar:'Lanchonete',cabana:'Cabana',dealership:'Concessionária',tire_shop:'Borracharia',truck_workshop:'Oficina para caminhões',auto_electrician:'Autoelétrico',truck_accessories:'Acessórios',road_support_base:'Base de apoio',parking:'Estacionamento'}))
    assert.equal(await ditar(label),type,label);
});
