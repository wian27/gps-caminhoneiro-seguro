const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../js/pre-perfis.js');
const root = path.resolve(__dirname,'..');
const ler = p => fs.readFileSync(path.join(root,p),'utf8');
const empresas = JSON.parse(ler('dados/empresas.json'));
const postosMT = JSON.parse(ler('dados/postos-anp-mt.json'));
const {perfis} = JSON.parse(ler('dados/pre-perfis-locais.json'));
const cadastro = new Map([...empresas,...postosMT].map(p=>[p.id,p]));
const norm = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

test('identificadores e fichas MT sem duplicatas; novos IDs não contornam regra de sugestões',()=>{
  assert.equal(new Set(empresas.map(e=>e.id)).size,empresas.length);
  assert.equal(new Set(empresas.map(e=>[e.nome,e.cidade,e.uf,e.unidade].map(norm).join('|'))).size,empresas.length);
  const lote=empresas.filter(e=>Number(e.id.slice(4))>=52 && Number(e.id.slice(4))<=81);
  assert.equal(lote.length,30);
  assert(lote.every(e=>e.uf==='MT' && e.fonte.startsWith('https://') && !('p' in e) && !('lat' in e) && !('lng' in e)));
  const texto=ler('firestore.rules');
  const regra=texto.match(/target\.matches\('(\^gps-[^']+)'\)/);
  assert(regra,'Regra de ID de empresa não encontrada');
  const regex=new RegExp(regra[1]);
  for(let i=0;i<=999;i++){
    const id='gps-'+String(i).padStart(3,'0');
    assert.equal(regex.test(id),i>=1&&i<=51,id);
  }
  const js=ler('js/empresas.js');
  assert(js.includes("const podeEnviar=podeSugerir(e)&&Boolean(currentUser)"));
  assert(js.includes("if(!podeSugerir(e)) return msg.textContent='Envio ainda não habilitado.'"));
});

test('contatos têm identidade, fonte, data e canais válidos',()=>{
  assert(Object.keys(perfis).length>=23);
  for(const [id,perfil] of Object.entries(perfis)){
    const local=cadastro.get(id);
    if(id.startsWith('gps-')||id.startsWith('anp-mt-')) {
      assert(local,'ID sem ponto original: '+id);
      assert.equal(norm(perfil.cidade),norm(local.cidade||local.city));
      assert.equal(perfil.uf,local.uf||local.state_code);
    }
    assert(perfil.contatos.length>0);
    assert.equal(new Set(perfil.contatos.map(c=>c.tipo+'|'+c.valor)).size,perfil.contatos.length);
    for(const c of perfil.contatos) assert(api.validarContato(c),id+' '+c.tipo);
  }
  assert.equal(api.idDoLocal({id:'manual-x',company_id:'gps-052'}),'gps-052');
  assert.equal(api.idDoLocal({id:'__proto__'}),'');
});

test('links não executam URL arbitrária e WhatsApp só aparece quando explicitamente publicado',()=>{
  const fonte='https://exemplo.org/contato';
  const base={rotulo:'Comercial',consultado_em:'2026-12-26',fonte};
  assert.equal(api.validarContato({...base,tipo:'telefone',valor:'+5565993602350'}).href,'tel:+5565993602350');
  assert.equal(api.validarContato({...base,tipo:'whatsapp',valor:'+5565993602350'}).href,'https://wa.me/5565993602350');
  assert.equal(api.validarContato({...base,tipo:'email',valor:'atendimento@exemplo.org'}).href,'mailto:atendimento@exemplo.org');
  for(const c of [
    {...base,tipo:'whatsapp',valor:'javascript:alert(1)'},
    {...base,tipo:'email',valor:'x@y.org?body=spam'},
    {...base,tipo:'telefone',valor:'+5565993602350',fonte:'javascript:alert(1)'},
    {...base,tipo:'telefone',valor:'9999999'},
    {...base,tipo:'telefone',valor:'+5565993602350',consultado_em:''}
  ]) assert.equal(api.validarContato(c),null);
  assert(perfis['anp-mt-1257847'].contatos.some(c=>c.tipo==='whatsapp'));
  assert(!perfis['gps-037'].contatos.some(c=>c.tipo==='whatsapp'));
});

test('módulo e catálogo são carregados e distribuídos no cache offline',()=>{
  const index=ler('index.html'), sw=ler('service-worker.js');
  assert(index.indexOf('src="./js/pre-perfis.js"')<index.indexOf('src="./js/modular/app-legado.js?v=111"'));
  assert(sw.includes("'./js/pre-perfis.js'") && sw.includes("'./dados/pre-perfis-locais.json'"));
  assert(ler('js/empresas.js').includes('prePerfisGPS?.montar(dialog,e'));
  const bundle=ler('js/modular/app-legado.js');
  for(const p of ['fontes/js/postos.js','fontes/js/catalogos.js','fontes/js/avaliacoes-e-associacoes.js']){
    const src=ler(p); assert(src.includes('prePerfisGPS?.montar')); assert(bundle.includes(src),p+' divergiu do bundle');
  }
});

test('ficha renderiza canais reais e mantém campos pendentes quando não há dados',async()=>{
  const old={document:global.document,fetch:global.fetch};
  class Elemento {
    constructor(tag){this.tag=tag;this.children=[];this.textContent='';}
    append(...els){this.children.push(...els);}
    replaceChildren(){this.children=[];this.textContent='';}
    setAttribute(){}
    addEventListener(){}
  }
  global.document={createElement:t=>new Elemento(t)};
  global.fetch=async()=>({ok:true,json:async()=>({versao:1,perfis})});
  const walk = e => [e,...e.children.flatMap(walk)];
  try {
    const el=new Elemento('div');
    api.montar(el,{id:'anp-mt-1257847'},{expandido:true});
    await new Promise(setImmediate);
    const nodes=walk(el);
    assert(nodes.some(n=>n.href==='https://wa.me/5566999614384'));
    assert(nodes.some(n=>n.href==='mailto:caixa.sinop@gruporodobras.com.br'));
    const vazio=new Elemento('div');
    api.montar(vazio,{id:'gps-sem-contato'},{expandido:true});
    await new Promise(setImmediate);
    assert.equal(walk(vazio).filter(n=>n.textContent==='Não confirmado').length,3);
    assert(!walk(vazio).some(n=>n.href?.startsWith('tel:')||n.href?.startsWith('mailto:')||n.href?.includes('wa.me')));
  } finally {global.document=old.document; global.fetch=old.fetch;}
});
