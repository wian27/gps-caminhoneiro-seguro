const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fonte = fs.readFileSync(path.join(__dirname, '..', 'fontes', 'js', 'filtros-admin.js'), 'utf8');
const code = fonte.split('// BEGIN ADMIN REGION FILTER')[1].split('// END ADMIN REGION FILTER')[0];
const { adminRegioes, adminUfs, correspondeFiltroLocalAdmin: matches } = new Function(code + '\nreturn {adminRegioes, adminUfs, correspondeFiltroLocalAdmin};')();

test('as cinco regiões cobrem as 27 UFs sem duplicidade', () => {
  assert.equal(Object.keys(adminRegioes).length, 5);
  assert.equal(adminUfs.length, 27);
  assert.equal(new Set(adminUfs).size, 27);
});
test('filtro por região e UF, incluindo normalização', () => {
  assert.equal(matches({state_code:' go '}, {regiao:'Centro-Oeste',uf:''}), true);
  assert.equal(matches({state_code:'SP'}, {regiao:'Centro-Oeste',uf:''}), false);
  assert.equal(matches({uf:'SP'}, {regiao:'Sudeste',uf:'SP'}), true);
  assert.equal(matches({uf:'MG'}, {regiao:'Sudeste',uf:'SP'}), false);
});
test('trechos interestaduais aparecem nos dois estados', () => {
  const row = {state_code:'MS',end_state_code:'SP'};
  assert.equal(matches(row, {regiao:'Centro-Oeste',uf:'MS'}), true);
  assert.equal(matches(row, {regiao:'Sudeste',uf:'SP'}), true);
});
test('dados legados sem UF continuam acessíveis', () => {
  assert.equal(matches({}, {regiao:'sem-uf',uf:''}), true);
  assert.equal(matches({state_code:'XX'}, {regiao:'sem-uf',uf:''}), true);
  assert.equal(matches({state_code:'DF'}, {regiao:'sem-uf',uf:''}), false);
  assert.equal(matches({}, {regiao:'',uf:''}), true);
});
