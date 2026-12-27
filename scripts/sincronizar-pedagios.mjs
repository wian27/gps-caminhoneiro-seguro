import { readFile, rename, rm, writeFile } from 'node:fs/promises';

import tarifas from '../js/tarifas-pedagios.js';

const fonte = 'https://dados.antt.gov.br/dataset/a7e1e12d-f8e8-40cd-bc1f-57973a4a4a6d/resource/d400debd-8058-4971-9625-8b614b08cf9c/download/dados-dos-praas-de-pedgio.json';
const destino = new URL('../dados/pedagios-antt.json', import.meta.url);
const temporario = new URL(`pedagios-antt.${process.pid}.tmp`, destino);

async function baixarPracas() {
  const resposta = await fetch(fonte, {signal: AbortSignal.timeout(30_000)});
  if (!resposta.ok) throw new Error(`ANTT respondeu com HTTP ${resposta.status}.`);
  return resposta.json();
}

const arquivo = process.argv[2];
const dados = arquivo ? JSON.parse(await readFile(arquivo, 'utf8')) : await baixarPracas();
const linhas = dados['praca-de-pedagio'];
if (!Array.isArray(linhas) || linhas.length < 200) throw new Error('Catálogo da ANTT incompleto.');

const pracas = linhas.filter(row => row.situacao === 'Ativo' && !(row.uf === 'RS' && /^(ECOSUL|ECOVIAS SUL)$/i.test(String(row.concessionaria).trim()))).map(row => {
  const {praca_de_pedagio: nome, concessionaria, rodovia, uf, km_m, municipio, sentido} = row;
  const latitude = Number(row.latitude);
  const longitude = Number(row.longitude);
  const km = Number(km_m);
  if (![nome, concessionaria, rodovia, uf, municipio].every(valor => typeof valor === 'string' && valor.trim()) ||
      !String(km_m ?? '').trim() || !Number.isFinite(km) || km < 0 ||
      !(latitude >= -34 && latitude <= 6 && longitude >= -74 && longitude <= -28)) {
    throw new Error(`Registro sem identificação ou posição válida: ${nome}.`);
  }
  return {nome, concessionaria, rodovia, uf, km, municipio, sentido, latitude, longitude};
});
if (pracas.length < 200) throw new Error('Catálogo de praças ativas da ANTT incompleto.');

const anteriores = JSON.parse(await readFile(destino,'utf8'));
const manifesto = JSON.parse(await readFile(new URL('../dados/tarifas-pedagios-br.json',import.meta.url),'utf8'));
const preservadas = tarifas.preservarMetadados(anteriores,pracas,manifesto);

try {
  await writeFile(temporario, `[\n${preservadas.map(row => JSON.stringify(row)).join(',\n')}\n]\n`);
  await rename(temporario, destino);
} finally {
  await rm(temporario, {force: true});
}
console.log(`${pracas.length} registros ativos da ANTT.`);
