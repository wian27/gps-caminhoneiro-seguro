// Monte os arquivos da interface com Node.js, sem dependências externas.
const fs = require('node:fs');
const { Script } = require('node:vm');
const ordem = require('./fontes/ordem.json');
process.chdir(__dirname);
const verificar = process.argv.includes('--verificar');
const ler = arquivo => fs.readFileSync(arquivo, 'utf8');

// A ordem preserva o escopo das funções e a precedência das regras CSS.
const arquivos = Object.entries(ordem).map(([destino, partes]) => {
  const texto = '/* Gerado por montar.cjs. Edite fontes/ conforme MANUTENCAO.md. */\n' +
    partes.map(ler).join('');
  if (destino.endsWith('.js')) new Script(texto, { filename: destino });
  return [destino, texto];
});

for (const [destino, texto] of arquivos) {
  if (fs.existsSync(destino) && ler(destino) === texto) continue;
  if (verificar) {
    console.error('Arquivo desatualizado:', destino);
    process.exitCode = 1;
  } else {
    fs.mkdirSync(require('node:path').dirname(destino), { recursive: true });
    fs.writeFileSync(destino, texto);
    console.log('Atualizado', destino);
  }
}
if (!process.exitCode) console.log('Interface sincronizada.');
