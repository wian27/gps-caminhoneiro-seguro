const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const style = src.match(/<style>([\s\S]*?)<\/style>/)[1];
const hud = src.slice(src.indexOf('  <div id="navigationHud"'),src.indexOf('  <script>\n    const firebaseConfig'));
const markup = (theme) => `<!doctype html><html data-theme="${theme}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${style}</style></head><body class="navigation-mode"><div id="map"></div>${hud}<button id="reportAlertButton" class="alert-fab">!</button></body></html>`;
for (const [width,height] of [[360,640],[412,850],[800,1000]]) {
  for(const theme of ['light','dark']) {
    test(`cockpit ${width}x${height} ${theme}: controles visíveis e sem sobreposição`, async ({page}) => {
      await page.setViewportSize({width,height});
      await page.setContent(markup(theme));
      await page.evaluate(() => {
        document.getElementById('navigationHud').style.display='flex';
        document.getElementById('navigationTurnIcon').hidden=false;
        document.getElementById('navigationTurnText').textContent='Vire à direita em 800 m';
        document.getElementById('navigationRouteAlert').textContent='Primeira base policial à frente: 12,4 km.';
        document.getElementById('navigationEta').textContent='Chegada est. 17:42 · 2 h 38 min · Rota 186,4 km';
        document.getElementById('currentSpeed').textContent='76';
        document.getElementById('navigationProfileLimit').textContent='90 km/h';
        document.getElementById('navigationProfileDimensions').textContent='4,40 m · 57 t · 7 eixos';
      });
      const sels=['#navigationHud','#navigationTurn','.nav-metrics','#navigationEta','.navigation-actions','#recenterButton','#reportAlertButton'];
      const boxes = {};
      for(const selector of sels) {
        await expect(page.locator(selector)).toBeVisible();
        const b = await page.locator(selector).boundingBox();
        expect(b.x).toBeGreaterThanOrEqual(-1);
        expect(b.y).toBeGreaterThanOrEqual(-1);
        expect(b.x+b.width).toBeLessThanOrEqual(width+1);
        expect(b.y+b.height).toBeLessThanOrEqual(height+1);
        boxes[selector]=b;
      }
      const intersects=(a,b)=>a.x<b.x+b.width-1&&a.x+a.width>b.x+1&&a.y<b.y+b.height-1&&a.y+a.height>b.y+1;
      for(const a of ['#navigationHud','.nav-metrics','#navigationEta','.navigation-actions','#recenterButton','#reportAlertButton'])
        for(const b of ['.nav-metrics','#navigationEta','.navigation-actions','#recenterButton','#reportAlertButton'])
          if(a!==b) expect(intersects(boxes[a],boxes[b]),a+' e '+b).toBe(false);
      await expect(page.locator('.navigation-actions button')).toHaveCount(5);
      await page.evaluate(()=>document.body.classList.add('panel-open'));
      await expect(page.locator('#navigationHud')).toBeHidden();
    });
  }
}
test('PiP compacto preserva manobra e velocidade, sem cartão do perfil', async ({page})=>{
  await page.setViewportSize({width:400,height:300});
  await page.setContent(markup('dark'));
  await page.evaluate(()=>{
    document.body.classList.add('native-pip-mode');
    document.getElementById('navigationHud').style.display='flex';
  });
  await expect(page.locator('#navigationTurn')).toBeVisible();
  await expect(page.locator('#currentSpeed')).toBeVisible();
  await expect(page.locator('.nav-profile')).toBeHidden();
  await expect(page.locator('.navigation-actions')).toBeHidden();
});
