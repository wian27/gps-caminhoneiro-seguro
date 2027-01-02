const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const source = fs.readFileSync('fontes/js/caminhao-e-conta.js','utf8');
const bundle = fs.readFileSync('js/modular/app-legado.js','utf8');

function ambiente(native, bridge) {
  const calls = [], notices = [];
  const input = {type:'password', value:'teste-local', selectionStart:2, selectionEnd:4, setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}};
  const toggle = {setAttribute(k,v){this[k]=v;}};
  const button = {disabled:false};
  const auth = {useDeviceLanguage(){}, async signInWithPopup(){calls.push('popup');}, async signInWithCredential(c){calls.push(c);}};
  const GoogleAuthProvider = class {setCustomParameters(){} static credential(t){return {googleIdToken:t};}};
  const firebase = {auth:Object.assign(()=>auth,{GoogleAuthProvider})};
  const ctx = vm.createContext({
    window:{GpsGoogleAuth:bridge}, crypto:webcrypto, setTimeout, clearTimeout,
    firebase, isNativeAndroidApp:()=>native, aviso:(...a)=>notices.push(a),
    mensagemErroUsuario:()=> 'erro firebase',
    document:{getElementById(id){return id==='passwordInput'?input:toggle;},querySelector(){return button;}}
  });
  vm.runInContext(source,ctx);
  return {ctx,calls,notices,input,toggle,button};
}

test('botão olho alterna a senha sem apagar ou mover a seleção',()=>{
  const {ctx,input,toggle}=ambiente(false);
  ctx.alternarVisibilidadeSenha();
  assert.equal(input.type,'text');
  assert.equal(input.value,'teste-local');
  assert.equal(toggle['aria-label'],'Ocultar senha');
  assert.equal(input.selectionStart,2);
  ctx.alternarVisibilidadeSenha();
  assert.equal(input.type,'password');
  assert.equal(toggle['aria-pressed'],'false');
});

test('web continua com popup Google e limpa senha no sucesso',async()=>{
  const {ctx,calls,input}=ambiente(false);
  await ctx.entrarComGoogle();
  assert.deepEqual(calls,['popup']);
  assert.equal(input.value,'');
});

test('Android recebe somente a resposta do pedido atual e autentica no Firebase',async()=>{
  const bridge={postMessage(data){
    const req=JSON.parse(data);
    assert.equal(req.action,'sign-in');
    this.onmessage({data:JSON.stringify({requestId:'anterior',status:'ok',idToken:'errado'})});
    this.onmessage({data:JSON.stringify({requestId:req.requestId,status:'ok',idToken:'token-ficticio'})});
  }};
  const {ctx,calls,button}=ambiente(true,bridge);
  await ctx.entrarComGoogle();
  assert.equal(calls.length,1);
  assert.equal(calls[0].googleIdToken,'token-ficticio');
  assert.equal(bridge.onmessage,null);
  assert.equal(button.disabled,false);
});

test('APK antigo não tenta popup bloqueado; cancelamento não cria sessão',async()=>{
  let a=ambiente(true);
  await a.ctx.entrarComGoogle();
  assert.equal(a.calls.length,0);
  assert.match(a.notices[0][0],/Atualize o APK/);
  const bridge={postMessage(data){const {requestId}=JSON.parse(data);this.onmessage({data:JSON.stringify({requestId,status:'cancelled'})});}};
  a=ambiente(true,bridge);
  await a.ctx.entrarComGoogle();
  assert.equal(a.calls.length,0);
  assert.match(a.notices[0][0],/cancelado/);
  assert.equal(a.button.disabled,false);
});

test('a versão distribuída contém as funções novas e o cache atualizado',()=>{
  for (const name of ['definirSenhaVisivel','solicitarCredencialGoogleAndroid','entrarComGoogle']) {
    assert.ok(bundle.includes(source.slice(source.indexOf('function '+name),source.indexOf('function '+name)+100)));
  }
  const html=fs.readFileSync('index.html','utf8');
  const sw=fs.readFileSync('service-worker.js','utf8');
  assert.match(html,/id="passwordVisibility"[^>]*type="button"/);
  assert.match(html,/app-legado\.js\?v=108/);
  assert.match(sw,/app-legado\.js\?v=108/);
});
