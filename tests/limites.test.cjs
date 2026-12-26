const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = vm.createContext({aviso(){}, obterPerfilCaminhao:()=>ctx.perfil});
vm.runInContext(fs.readFileSync('fontes/js/motor-caminhao.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('fontes/js/restricoes.js','utf8'),ctx);
ctx.estimarChegadaRestricao=()=>new Date();
ctx.restricaoVigente=()=>true;
for (const [campo, limite] of [['height_m',4],['width_m',2.5],['length_m',17]]) {
  test('limite cadastrado de '+campo, () => {
    ctx.restrictionRows=[{verification_status:'official',['max_'+campo]:limite}];
    ctx.perfil={[campo]:limite+0.1,margin_m:0};
    assert.equal(ctx.impedirRotaIncompativel(ctx.avaliarRestricoesOpcao({})),true);
    ctx.perfil[campo]=limite;
    assert.equal(ctx.impedirRotaIncompativel(ctx.avaliarRestricoesOpcao({})),false);
    ctx.perfil={};
    assert.equal(ctx.avaliarRestricoesOpcao({}).incertezas.length,1);
  });
}
