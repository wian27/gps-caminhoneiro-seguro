const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function ambiente(){
  const eventos={}, base=new URL('https://example.org/gps/service-worker.js');
  const cache=new Map();
  const ctx=vm.createContext({
    self:{location:base,addEventListener:(nome,fn)=>eventos[nome]=fn},
    caches:{open:async()=>({
      match:async req=>cache.get(req.url)?.clone(),
      put:async(req,res)=>cache.set(req.url,res)
    })},URL,Response,AbortController,setTimeout,clearTimeout
  });
  vm.runInContext(fs.readFileSync('service-worker.js','utf8'),ctx);
  function requisitar(path){
    let resposta;
    eventos.fetch({request:{url:new URL(path,base).href,method:'GET'},respondWith:r=>resposta=r});
    return resposta;
  }
  return {ctx,requisitar,urls:vm.runInContext('[...CATALOGOS]',ctx)};
}

test('catálogos do mapa consultam a rede e mantêm o último JSON válido offline',async()=>{
  const {ctx,requisitar,urls}=ambiente();
  for(const nome of ['radares-der-sp','radares-prf','bases-policiais-mt','postos-anp-br-adicionais','pedagios-antt']){
    assert(urls.some(u=>u.endsWith('/'+nome+'.json')));
  }
  for(const url of urls){
    const arquivo=new URL(url).pathname.slice('/gps/'.length);
    const dados=JSON.parse(fs.readFileSync(arquivo,'utf8'));
    ctx.fetch=async(req,opts)=>opts.cache==='no-cache'?Response.json(dados):Response.error();
    const online=await requisitar(url);
    assert.equal(online.status,200,arquivo);
    const novo=Array.isArray(dados)?[{id:'novo'}]:{...dados,versao:'nova'};
    ctx.fetch=async()=>Response.json(novo);
    assert.deepEqual(await (await requisitar(url)).json(),novo);
    for(const falha of [()=>{throw Error('offline')},()=>new Response('erro',{status:503}),()=>new Response('<html>')]){
      ctx.fetch=falha;
      assert.deepEqual(await (await requisitar(url)).json(),novo);
    }
  }
  assert.equal(requisitar('https://outro.example/dados/radares-prf.json'),undefined);
});
