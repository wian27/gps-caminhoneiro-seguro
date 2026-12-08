import { readFile, rename, rm, writeFile } from 'node:fs/promises';

const fonte = 'https://script.google.com/macros/s/AKfycbwnuoKDXO_3-d5hp-FSLBDRxZQhsC-WHTPIEKthAUNEDA6xsWH6EWZiE6HDz2vDZQOS2g/exec';
const destino = new URL('../dados/radares-prf.json', import.meta.url);
const temporario = new URL(`radares-prf.${process.pid}.tmp`, destino);

async function baixar() {
  const resposta = await fetch(fonte, {signal: AbortSignal.timeout(45_000)});
  if (!resposta.ok) throw new Error(`Fonte da PRF respondeu com HTTP ${resposta.status}.`);
  return resposta.json();
}

const arquivo = process.argv[2];
const {records} = arquivo ? JSON.parse(await readFile(arquivo, 'utf8')) : await baixar();
if (!Array.isArray(records) || records.length < 500) throw new Error('Base da PRF incompleta.');

const radares = records.flatMap(row => {
  const latitude = row.LATITUDE;
  const longitude = row.LONGITUDE;
  const codigo = String(row.IDENTIFICADOR ?? '').trim();
  const br = Number(row.BR);
  const km = row.LOCAL;
  const uf = String(row.UF ?? '').trim().toUpperCase();
  if (String(row.ESTADO).trim().toUpperCase() !== 'ATIVO' ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -34 || latitude > 6 || longitude < -74 || longitude > -28 ||
      !codigo || !/^[A-Z]{2}$/.test(uf) || !Number.isInteger(br) || br < 1 || br > 999) return [];
  const velocidade = Number(row['VELOCIDADE PESADO']);
  return [{
    codigo, latitude, longitude, uf, rodovia: `BR-${String(br).padStart(3, '0')}`,
    km: typeof km === 'number' && km >= 0 ? km : null,
    municipio: String(row['MUNICÍPIO'] ?? '').trim(),
    sentido: String(row.SENTIDO ?? '').trim(),
    concessionaria: String(row['CONCESSIONÁRIA'] ?? '').trim(),
    limite_pesado_kmh: velocidade > 0 && velocidade <= 200 ? velocidade : null
  }];
});
if (radares.length < 400) throw new Error('Quantidade insuficiente de radares ativos válidos.');

try {
  await writeFile(temporario, `[\n${radares.map(row => JSON.stringify(row)).join(',\n')}\n]\n`);
  await rename(temporario, destino);
} finally {
  await rm(temporario, {force: true});
}
console.log(`${radares.length} radares ativos com localização válida.`);
