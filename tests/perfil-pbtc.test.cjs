const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const values={truckName:'DAF XF530',truckHeight:'3',truckWidth:'2.80',truckLength:'26',
  truckAxles:'9',truckVehicleType:'articulated',truckPbtc:'74000',truckPbtcUnit:'kg',
  truckMargin:'0.50',truckSpeedLimit:'88',radarWarningDistance:'1000'};
function context(unit='kg',raw='74000',confirm=true,online=false){
  const fields=Object.fromEntries(Object.entries({...values,truckPbtcUnit:unit,truckPbtc:raw})
    .map(([k,v])=>[k,{value:v,focus(){this.focused=true}}]));
  fields.radarSoundEnabled={checked:true};
  const data={}, notices=[],writes=[];
  const ctx=vm.createContext({
    document:{getElementById:id=>fields[id],body:{classList:{contains:()=>false}}},
    localStorage:{setItem:(k,v)=>data[k]=v,getItem:k=>data[k]},
    confirm:()=>confirm,aviso:(...args)=>notices.push(args),routeAlternatives:[],currentRoute:null,
    currentUser:online?{uid:'test'}:null,sincronizarMonitoramentoNativo(){},renderizarViadutosOficiais(){},
    firebase:{firestore:{FieldValue:{delete:()=>'<delete>',serverTimestamp:()=>'<timestamp>'}}},
    db:{collection:()=>({doc:()=>({set:async(p)=>{writes.push(p)}})})},
    margemAltura:p=>p.margin_m??0.15,erroDeRota:code=>new Error(code)
  });
  for(const file of ['fontes/js/motor-caminhao.js','fontes/js/caminhao-e-conta.js'])vm.runInContext(read(file),ctx);
  return {ctx,fields,data,notices,writes};
}
test('rodotrem 74.000 kg: perfil local, web e motor truck mantêm 74 t e 9 eixos',async()=>{
  const {ctx,data,writes,fields}=context('kg','74000',true,true);
  await ctx.salvarCaminhao();
  const p=JSON.parse(data.truckProfile), options=ctx.parametrosDoCaminhao(p);
  assert.equal(p.pbtc_t,74);assert.equal(writes[0].pbtc_t,74);assert.equal(options.weight,74);
  assert.equal(options.axle_count,9);assert.equal(options.height,3.5);assert.equal(options.width,2.8);
  assert.equal(fields.truckPbtcUnit.value,'t');
  assert.equal(ctx.pedidoDeCaminhao([[0,0],[1,1]],options).costing,'truck');
  assert.equal(options.ignore_restrictions,false);
});
test('valor inicialmente em toneladas exige confirmação, cancelar não salva',async()=>{
  const rejected=context('t','74000',false);
  await rejected.ctx.salvarCaminhao();
  assert.equal(rejected.data.truckProfile,undefined);
  const accepted=context('t','74000',true);
  await accepted.ctx.salvarCaminhao();
  assert.equal(JSON.parse(accepted.data.truckProfile).pbtc_t,74);
  assert.equal(String(accepted.fields.truckPbtc.value),'74');
});
test('peso real acima do limite não é reduzido; kg mal digitado não é tratado como tonelada',async()=>{
  for(const [unit,raw] of [['kg','110000'],['t','110'],['kg','74']]){
    const {ctx,data}=context(unit,raw);await ctx.salvarCaminhao();assert.equal(data.truckProfile,undefined);
  }
  const {ctx,data}=context('t','74');await ctx.salvarCaminhao();
  assert.equal(JSON.parse(data.truckProfile).pbtc_t,74);
});
test('PBTC opcional vazio não é sincronizado como null incompatível com Firestore',async()=>{
  const {ctx,data,writes}=context('t','',true,true);await ctx.salvarCaminhao();
  assert.equal(JSON.parse(data.truckProfile).pbtc_t,null);
  assert.equal(writes[0].pbtc_t,'<delete>');
});
test('bundle contém fonte atualizada e HTML dispõe de seletor de unidade versionado',()=>{
  assert(read('js/modular/app-legado.js').includes(read('fontes/js/caminhao-e-conta.js')));
  assert(read('index.html').includes('id="truckPbtcUnit"'));
  assert(read('service-worker.js').includes('app-legado.js?v=104'));
});
