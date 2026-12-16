const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const source=fs.readFileSync('index.html','utf8');
const css=source.match(/<style>([\s\S]*?)<\/style>/)[1];
const hud=source.slice(source.indexOf('  <div id="navigationHud"'),source.indexOf('  <script>\n    const firebaseConfig'));
const logic=source.slice(source.indexOf('    const filaAlertasVisuais'),source.indexOf('    async function notificarAlertaNavegacao'));
test('cartão de alerta preserva próxima manobra, evita repetição e é ocultado ao encerrar',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.setContent('<html data-theme="dark"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body class="navigation-mode">'+hud+'<script>function preferenciasAlertas(){return {enabled:true}};'+logic+'</script></body></html>');
  await page.evaluate(()=>document.getElementById('navigationHud').style.display='flex');
  await expect(page.locator('#navigationLiveAlert')).toBeHidden();
  await page.evaluate(()=>mostrarAlertaVisual('Radar próximo','Relato comunitário','radar-1'));
  await expect(page.locator('#navigationLiveAlert')).toBeVisible();
  await expect(page.locator('#navigationTurn')).toBeVisible();
  await expect(page.locator('#navigationLiveAlertTitle')).toHaveText('Radar próximo');
  await page.evaluate(()=>mostrarAlertaVisual('Duplicado','Não repetir','radar-1'));
  await expect(page.locator('#navigationLiveAlertTitle')).toHaveText('Radar próximo');
  await page.evaluate(()=>mostrarAlertaVisual('Acidente','Relato comunitário','risk-1',true));
  await expect(page.locator('#navigationLiveAlertTitle')).toHaveText('Acidente');
  const card=await page.locator('#navigationLiveAlert').boundingBox(),eta=await page.locator('#navigationEta').boundingBox();
  expect(card.y+card.height).toBeLessThan(eta.y);
  await page.evaluate(()=>{document.body.classList.remove('navigation-mode');limparAlertasVisuais()});
  await expect(page.locator('#navigationLiveAlert')).toBeHidden();
});

test('relato comunitário exige GPS recente, caminho inequívoco, confirmação de dados e sentido compatível',async({page})=>{
  const candidateLogic=source.slice(source.indexOf('  let ultimaBuscaVisualRiscos=0;'),source.indexOf('  function verificarAlertasPoliciaisNaRota(posicao)'));
  await page.setContent('<body class="navigation-mode"><script>let currentRoute={geometry:{type:"LineString"}},indiceProgressoRotaPolicial={route:currentRoute},relatosAoVivoConfirmados=true;let ultimoAlertaVisualPorId=new Map(),communityRoadReports=[{kind:"acidente",id:"1",location:{latitude:2,longitude:2},ts:Date.now()}],PENDING_REPORT_MAX_AGE=3600000,reportLabels={acidente:"Acidente"},result=[];function preferenciasAlertas(){return {enabled:true}};function rumoDaRota(){return 0};function pontosDeProgressoDaRota(p){return p[0]===1?[100]:[1000]};function distanciaEntrePontos(){return 900};function horarioDoRelato(r){return r.ts};function mostrarAlertaVisual(...args){result.push(args)};'+candidateLogic+'</script></body>');
  await page.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});verificarRelatosDeRiscoNoHud({timestamp:Date.now(),coords:{latitude:1,longitude:1,accuracy:10,speed:10,heading:180}})});
  expect(await page.evaluate(()=>result)).toEqual([]);
  await page.evaluate(()=>verificarRelatosDeRiscoNoHud({timestamp:Date.now(),coords:{latitude:1,longitude:1,accuracy:10,speed:10,heading:0}}));
  expect(await page.evaluate(()=>result[0][0])).toBe('Acidente');
  await page.evaluate(()=>{result=[];ultimaBuscaVisualRiscos=0;relatosAoVivoConfirmados=false;verificarRelatosDeRiscoNoHud({timestamp:Date.now(),coords:{latitude:1,longitude:1,accuracy:10,speed:10,heading:0}})});
  expect(await page.evaluate(()=>result)).toEqual([]);
});
