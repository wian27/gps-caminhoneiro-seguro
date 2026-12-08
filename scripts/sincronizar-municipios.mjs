import { readFile, rename, rm, writeFile } from 'node:fs/promises';

const fonte = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado';
const destino = new URL('../dados/municipios.json', import.meta.url);
const temporario = new URL(`municipios.${process.pid}.tmp`, destino);
const arquivo = process.argv[2];

async function baixarMunicipios() {
  const resposta = await fetch(fonte, { signal: AbortSignal.timeout(30_000) });
  if (!resposta.ok) throw new Error(`IBGE respondeu com HTTP ${resposta.status}.`);
  return resposta.json();
}

const dados = arquivo ? JSON.parse(await readFile(arquivo, 'utf8')) : await baixarMunicipios();
if (!Array.isArray(dados) || dados.length < 5500) {
  throw new Error('O catálogo do IBGE está incompleto.');
}

const municipios = dados.map(item => {
  const codigo_ibge = String(item['municipio-id']);
  const nome = item['municipio-nome'];
  const uf = item['UF-sigla'];
  if (!/^\d{7}$/.test(codigo_ibge) || typeof nome !== 'string' || !nome.trim() ||
      typeof uf !== 'string' || !/^[A-Z]{2}$/.test(uf)) {
    throw new Error(`Município inválido: ${codigo_ibge}.`);
  }
  return { codigo_ibge, nome, uf };
}).sort((a, b) => a.codigo_ibge.localeCompare(b.codigo_ibge));

if (new Set(municipios.map(item => item.codigo_ibge)).size !== municipios.length ||
    new Set(municipios.map(item => item.uf)).size !== 27) {
  throw new Error('O catálogo contém códigos duplicados ou falta uma UF.');
}

try {
  await writeFile(temporario, `[\n${municipios.map(item => JSON.stringify(item)).join(',\n')}\n]\n`);
  await rename(temporario, destino);
} finally {
  await rm(temporario, { force: true });
}
console.log(`${municipios.length} municípios sincronizados.`);
