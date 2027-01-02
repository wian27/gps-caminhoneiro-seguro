const { test, expect } = require('@playwright/test');
const appScript = require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/modular/app-legado.js'), 'utf8');

function trackAppErrors(page, errors) {
  page.on('pageerror', error => {
    // Hosted CI can block the app's external Leaflet CDN; keep application errors visible.
    if (!/^(L is not defined|Cannot read properties of undefined \(reading 'version'\))$/.test(error.message)) errors.push(error.message);
  });
}

function cityResult() {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-51.1908, -19.6753] },
      properties: {
        name: 'Paranaíba',
        city: 'Paranaíba',
        state: 'Mato Grosso do Sul',
        country: 'Brasil',
        countrycode: 'BR',
        type: 'city',
        osm_key: 'place',
        osm_value: 'city'
      }
    }]
  };
}

function originResult() {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [-46.42, -23.89] },
      properties: {
        name: 'Cubatão',
        city: 'Cubatão',
        state: 'São Paulo',
        country: 'Brasil',
        countrycode: 'BR',
        type: 'city',
        osm_key: 'place',
        osm_value: 'city'
      }
    }]
  };
}

async function mockServices(page, comCurvas = false) {
  await page.route(/https:\/\/photon\.komoot\.io\/api\//, async route => {
    const query = new URL(route.request().url()).searchParams.get('q') || '';
    const result = /cubat/i.test(query) ? originResult() : cityResult();
    await route.fulfill({ status: 200, contentType: 'application/geo+json', body: JSON.stringify(result) });
  });
  await page.route('https://valhalla1.openstreetmap.de/route', async route => {
    const pedido = route.request().postDataJSON();
    expect(pedido.costing).toBe('truck');
    const points = pedido.locations.map(({lat,lon}) => [lon,lat]);
    const start = points[0] || [-46.42, -23.89];
    const end = points[points.length - 1] || [-51.19, -19.67];
    const geometry = { type: 'LineString', coordinates: [start, end] };
    const makeRoute = (distance, duration, offset) => ({
      weight_name: "truck",
      geometry: { type: 'LineString', coordinates: [start, [((start[0] + end[0]) / 2) + offset, ((start[1] + end[1]) / 2) + offset], end] },
      distance,
      duration,
      legs: [{ steps: comCurvas ? [{
        name:offset ? 'Avenida' : 'Rua das Flores',
        maneuver:{type:'turn',modifier:'right',bearing_before:350,bearing_after:offset ? 25 : 110,location:start}
      }] : [] }]
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'Ok', routes: [makeRoute(1002300, 45480, 0), makeRoute(1119300, 50700, 0.15)], waypoints: [] })
    });
  });
}

async function prepareRoute(page) {
  await page.goto('/');
  await expect(page.locator('#destinationInput')).toBeVisible();
  await page.locator('#destinationInput').fill('Paranaiba');
  const suggestion = page.locator('#destinationSuggestions .suggestion-item').filter({ hasText: 'Paranaíba, Mato Grosso do Sul' }).first();
  await expect(suggestion).toBeVisible();
  await expect(suggestion.locator('.suggestion-label')).toHaveText('Paranaíba, Mato Grosso do Sul');
  await suggestion.click();
  await expect(page.locator('#destinationInput')).toHaveValue('Paranaíba, Mato Grosso do Sul');
  await page.locator('#originInput').fill('Cubatão');
  const originSuggestion = page.locator('#originSuggestions .suggestion-item').filter({ hasText: 'Cubatão, São Paulo' }).first();
  await expect(originSuggestion).toBeVisible();
  await originSuggestion.click();
  await expect(page.locator('#originInput')).toHaveValue('Cubatão, São Paulo');
  await page.getByRole('button', { name: 'Traçar rotas' }).click();
  await expect(page.locator('#routePreviewDock')).toBeVisible();
  await expect(page.locator('#routePreviewOptions .route-preview-option')).toHaveCount(2);
}

test('autocomplete mostra cidade e estado e seleciona a coordenada sugerida', async ({ page }) => {
  const pageErrors = [];
  trackAppErrors(page, pageErrors);
  await mockServices(page);
  await page.goto('/');
  await page.locator('#destinationInput').fill('Paranaiba');
  const suggestion = page.locator('#destinationSuggestions .suggestion-item').filter({ hasText: 'Paranaíba, Mato Grosso do Sul' }).first();
  await expect(suggestion).toBeVisible();
  await expect(suggestion.locator('.suggestion-label')).toHaveText('Paranaíba, Mato Grosso do Sul');
  await suggestion.click();
  await expect(page.locator('#destinationInput')).toHaveValue('Paranaíba, Mato Grosso do Sul');
  await expect(page.locator('#clearDestinationButton')).toBeVisible();
  await page.locator('#clearDestinationButton').click();
  await expect(page.locator('#destinationInput')).toHaveValue('');
  expect(pageErrors).toEqual([]);
});

test('recolher e reabrir mantém a rota e nunca sobrepõe formulário e opções', async ({ page }) => {
  const pageErrors = [];
  trackAppErrors(page, pageErrors);
  await mockServices(page);
  await prepareRoute(page);

  await expect(page.locator('.route-box')).toBeHidden();
  await expect(page.locator('#restoreRoutePreviewButton')).toBeHidden();
  await expect(page.locator('#routePreviewDock')).toBeVisible();
  await page.locator('#map').click({ position: { x: 5, y: 300 } });
  await expect(page.locator('#routePreviewDock')).toBeHidden();
  await expect(page.locator('.route-box')).toBeHidden();
  await expect(page.locator('#restoreRoutePreviewButton')).toBeVisible();

  const header = await page.locator('.topbar').boundingBox();
  const restore = await page.locator('#restoreRoutePreviewButton').boundingBox();
  expect(restore.y).toBeGreaterThanOrEqual(header.y + header.height);
  await page.locator('#restoreRoutePreviewButton').click();
  await expect(page.locator('#routePreviewDock')).toBeVisible();
  await expect(page.locator('.route-box')).toBeHidden();

  await page.locator('#routePreviewDock .route-preview-edit').click();
  await expect(page.locator('.route-box')).toBeVisible();
  await expect(page.locator('#routePreviewDock')).toBeHidden();
  await expect(page.locator('#restoreRoutePreviewButton')).toBeHidden();
  const routeBox = await page.locator('.route-box').boundingBox();
  const bottomNav = await page.locator('.bottom-nav').boundingBox();
  expect(routeBox.y + routeBox.height).toBeLessThanOrEqual(bottomNav.y + 3);

  await page.locator('#map').click({ position: { x: 5, y: 300 } });
  await expect(page.locator('#routePreviewDock')).toBeHidden();
  await expect(page.locator('.route-box')).toBeHidden();
  await page.locator('#restoreRoutePreviewButton').click();
  await expect(page.locator('#routePreviewOptions .route-preview-option')).toHaveCount(2);
  await expect(page.locator('#routePreviewSummary')).toContainText('rota principal');
  await page.locator('#routePreviewOptions .route-preview-option').nth(1).click();
  await expect(page.locator('#routePreviewSummary')).toContainText('alternativa 1');
  expect(pageErrors).toEqual([]);
});

test('iniciar viagem troca para navegação sem deixar quadros de pesquisa sobrepostos', async ({ page }) => {
  const pageErrors = [];
  trackAppErrors(page, pageErrors);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: success => success({ coords: { latitude: -23.89, longitude: -46.42, accuracy: 15 } }),
        watchPosition: () => 1,
        clearWatch: () => {}
      }
    });
  });
  await mockServices(page);
  await prepareRoute(page);
  const dialogos = [];
  page.on('dialog', async dialog => {
    dialogos.push(dialog.message());
    await dialog.dismiss();
  });
  await page.evaluate(() => { restricoesCarregadas = false; });
  await page.locator('#routePreviewStartButton').click();
  await expect(page.locator('body')).toHaveClass(/navigation-mode/);
  expect(dialogos).toEqual([]);
  await expect(page.locator('#notice')).toContainText('Não foi possível verificar todas as restrições');
  await expect(page.locator('#notice')).toBeVisible();
  await expect(page.locator('.route-box')).toBeHidden();
  await expect(page.locator('#routePreviewDock')).toBeHidden();
  await expect(page.locator('#restoreRoutePreviewButton')).toBeHidden();
  expect(pageErrors).toEqual([]);
});

test('menu inferior e painel de alertas abrem sem erro de JavaScript', async ({ page }) => {
  const pageErrors = [];
  trackAppErrors(page, pageErrors);
  await mockServices(page);
  await page.goto('/');
  for (const label of ['Explorar', 'Salvos', 'Postos', 'Caminhão']) {
    await expect(page.getByRole('button', { name: new RegExp(label, 'i') }).first()).toBeVisible();
  }
  await expect(page.locator('.bottom-nav-alert')).toBeVisible();
  await page.locator('#reportAlertButton').click();
  await expect(page.locator('#panelBackdrop')).toHaveClass(/open/);
  await expect(page.locator('#roadAlertPanel')).toBeVisible();
  await page.locator('#roadAlertPanel .close-btn').click();
  await expect(page.locator('#panelBackdrop')).not.toHaveClass(/open/);
  expect(pageErrors).toEqual([]);
});

test('catálogo IBGE sugere municípios sem acento e distingue municípios homônimos', async ({ page }) => {
  await page.route(/https:\/\/photon\.komoot\.io\/api\//, route => route.abort());
  await page.goto('/');

  const destino = page.locator('#destinationInput');
  const sugestoes = page.locator('#destinationSuggestions');
  await destino.fill('Paranaiba');
  await sugestoes.getByRole('option', { name: /Paranaíba – MS.*IBGE/ }).click();
  await expect(destino).toHaveValue('Paranaíba, MS, Brasil');

  await destino.fill('Bom Jesus');
  await expect(sugestoes.getByRole('option', { name: /Bom Jesus – PI.*IBGE/ })).toBeVisible();
  await expect(sugestoes.getByRole('option', { name: /Bom Jesus – RS.*IBGE/ })).toBeVisible();

  await destino.fill('Bom Jesus, RS');
  await expect(sugestoes.getByRole('option', { name: /Bom Jesus – RS.*IBGE/ })).toBeVisible();
  await expect(sugestoes.getByRole('option', { name: /Bom Jesus – PI.*IBGE/ })).toHaveCount(0);
});

test('busca prioriza o nome exato antes de locais que apenas mencionam a cidade', async ({ page }) => {
  await page.route(/https:\/\/photon\.komoot\.io\/api\//, route => {
    const consulta = new URL(route.request().url()).searchParams.get('q');
    const cidade = /cubat/i.test(consulta) ? 'Cubatão' : 'Paranaíba';
    return route.fulfill({json: {features: [{
      geometry: {coordinates: [-50, -20]},
      properties: {name: 'PRF de ' + cidade, city: cidade, osm_value: 'police'}
    }]}});
  });
  await page.goto('/');

  const destino = page.locator('#destinationInput');
  const sugestoes = page.locator('#destinationSuggestions .suggestion-label');
  for (const [consulta, cidade] of [['Paranaiba', 'Paranaíba – MS'], ['Cubatao', 'Cubatão – SP']]) {
    await destino.fill(consulta);
    await expect(sugestoes.first()).toHaveText(cidade);
    await expect(sugestoes.filter({hasText: 'PRF de ' + cidade.split(' – ')[0]})).toHaveCount(1);
  }

  await destino.fill('PRF Paranaíba');
  await expect(sugestoes.first()).toHaveText(/PRF.*Paranaíba/);
});

test('regras rodoviárias combinam veículo, eixos e PBTC sem presumir dados ausentes', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const path = require('node:path');
  const script = appScript;
  // Compila todo o JavaScript da página sem executar dependências externas.
  new vm.Script(script);
  const start = script.indexOf('  function criteriosRestricaoVeiculo(');
  const end = script.indexOf('  function verificarRestricoesDaRota(', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  const ctx = vm.createContext({});
  vm.runInContext(script.slice(start, end), ctx);
  const match = ctx.criteriosRestricaoVeiculo;
  const truck = {vehicle_type:'articulated', axles:9, pbtc_t:74};
  expect(match({restricted_vehicle_type:'all'}, {})).toBe('yes');
  expect(match({restricted_vehicle_type:'articulated'}, truck)).toBe('yes');
  expect(match({restricted_vehicle_type:'articulated'}, {vehicle_type:'rigid'})).toBe('no');
  expect(match({restricted_axles:9}, {axles:6})).toBe('no');
  expect(match({restricted_axles:9}, {axles:9})).toBe('yes');
  expect(match({restricted_pbtc_above_t:57}, {pbtc_t:57})).toBe('no');
  expect(match({restricted_pbtc_above_t:57}, {pbtc_t:57.01})).toBe('yes');
  expect(match({restricted_pbtc_above_t:57}, {})).toBe('unknown');
  expect(match({restricted_vehicle_type:'articulated', restricted_axles:9, restricted_pbtc_above_t:57}, truck)).toBe('yes');
  expect(match({restricted_vehicle_type:'articulated', restricted_axles:9, restricted_pbtc_above_t:57}, {...truck, axles:6})).toBe('no');
  expect(match({}, truck)).toBe('unspecified');
  const scheduled = {blocked_hours_start:'22:00',blocked_hours_end:'06:00'};
  ctx.estimarChegadaRestricao = () => new Date(2026,11,10,23,0);
  expect(ctx.horarioDentroDaRestricao(scheduled, {})).toBe(true);
  ctx.estimarChegadaRestricao = () => new Date(2026,11,11,3,0);
  expect(ctx.horarioDentroDaRestricao(scheduled, {})).toBe(true);
  ctx.estimarChegadaRestricao = () => new Date(2026,11,11,12,0);
  expect(ctx.horarioDentroDaRestricao(scheduled, {})).toBe(false);
});


test('menu closes on outside tap without opening underlying controls', async ({page}) => {
  await page.goto('/');
  const menu = page.locator('#menu');
  await page.locator('#menuButton').click();
  await expect(menu).toBeVisible();
  await expect(page.locator('#menuButton')).toHaveAttribute('aria-expanded','true');
  await page.locator('#settingsButton').click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#settingsPanel')).toBeHidden();
  await expect(page.locator('#menuButton')).toHaveAttribute('aria-expanded','false');
  await expect.poll(() => page.evaluate(() => history.state?.gpsView || '')).not.toBe('menu');
  await page.locator('#menuButton').click();
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('sound gallery follows explicit dark and light themes', async ({page}) => {
  await page.goto('/');
  await page.locator('#settingsButton').click();
  const card = page.locator('.ws-sound-card');
  await expect(card).toBeVisible();
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  await expect(card).toHaveCSS('background-color','rgb(32, 45, 38)');
  await expect(card.locator('h3')).toHaveCSS('color','rgb(241, 245, 242)');
  await expect(card.locator('.ws-sound-note')).toHaveCSS('color','rgb(195, 208, 199)');
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await expect(card).toHaveCSS('background-color','rgb(249, 252, 250)');
  await expect(card).toHaveCSS('color','rgb(24, 49, 38)');
});


test('mobile route form only expands when destination is entered and matches destination width', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await mockServices(page);
  await page.goto('/');
  const field = page.locator('#destinationInput');
  const box = page.locator('.route-box');
  await expect(box).toBeHidden();
  await field.click();
  await expect(box).toBeHidden();
  await field.fill('P');
  await expect(box).toBeVisible();
  await expect.poll(async () => {
    const a = await field.boundingBox(), b = await box.boundingBox();
    return a && b ? Math.max(Math.abs(a.x-b.x),Math.abs(a.width-b.width),Math.abs(a.y+a.height-b.y)) : 999;
  }).toBeLessThan(3);
  const b = await box.boundingBox();
  expect(b.height).toBeLessThan(300);
  await expect(box.locator('#locateButton')).toBeVisible();
  await expect(box.locator('.origin-search #locateButton')).toHaveCount(1);
  await expect(box.locator('#homeVoiceHelp')).toHaveCount(0);
  await page.getByRole('button',{name:'+ Adicionar parada',exact:true}).click();
  await expect(box.locator('.stop-row')).toHaveCount(1);
  await page.locator('#clearDestinationButton').click();
  await expect(box).toBeHidden();
});


test('vehicle anchor stays in lower visible map area for phone, desktop and PiP', async ({page}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable:true,
      value:{
        getCurrentPosition: success => success({coords:{latitude:-23.89,longitude:-46.42,accuracy:15}}),
        watchPosition: () => 1,
        clearWatch: () => {}
      }
    });
  });
  await page.setViewportSize({width:390,height:844});
  await mockServices(page);
  await prepareRoute(page);
  await page.locator('#routePreviewStartButton').click();
  await expect(page.locator('body')).toHaveClass(/navigation-mode/);
  for (const [width,height,pip] of [[390,844,false],[1100,740,false],[360,230,true]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(pip => {
      document.body.classList.toggle('native-pip-mode',pip);
      map.invalidateSize({pan:false});
    },pip);
    for (const bearing of [0,90,220]) {
      await expect.poll(async () => page.evaluate(bearing => {
        if (typeof map.setBearing === 'function' && Math.abs(map.getBearing()-bearing)>1) map.setBearing(bearing);
        const pos = L.latLng(-23.89,-46.42);
        centralizarPosicao(pos,17);
        const target = pontoAncoraVeiculo(), actual = map.latLngToContainerPoint(pos);
        return Math.max(Math.abs(actual.x-target.x),Math.abs(actual.y-target.y));
      },bearing)).toBeLessThan(5);
      const anchor = await page.evaluate(() => {
        const p=pontoAncoraVeiculo();
        return p.y/map.getSize().y;
      });
      expect(anchor).toBeGreaterThan(0.55);
      expect(anchor).toBeLessThan(1);
    }
  }
});


test('road point pictograms use one shared offline-safe mapping', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8') + '\n' + appScript;
  const start = html.indexOf('  function roadPointEmoji(');
  const end = html.indexOf('  const reportMarkerStyles', start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const {roadPointEmoji, roadPointIconHtml} = new Function(html.slice(start,end) +
    '\nfunction textoSeguro(s){return String(s)}\nreturn {roadPointEmoji,roadPointIconHtml};')();
  const expected = {"toll":"🛣️","speed_camera":"📷","local_gas_station":"⛽","warning":"🚧","alt_route":"🌉","mountain_pass":"⛰️","escape_area":"🚛","local_police":"👮","dirt":"🏜️"};
  for (const [kind, emoji] of Object.entries(expected)) {
    expect(roadPointEmoji(kind)).toBe(emoji);
    expect(roadPointIconHtml(kind)).toContain('class="point-emoji"');
    expect(roadPointIconHtml(kind)).toContain(emoji);
  }
  for (const kind of ['animal_crossing','slippery_road','tire_repair','cabin','truck_prohibited','speed_bump','work_maintenance','generic_warning_triangle']) {
    const pictogram = roadPointIconHtml(kind);
    expect(pictogram).toContain('class="road-pictogram"');
    expect(pictogram).toContain('data-road-pictogram="' + kind + '"');
    expect(pictogram).toContain('viewBox="0 0 24 24"');
    expect(pictogram).not.toContain('material-symbol');
  }
  expect(html).toContain('pista_escorregadia:["slippery_road"');
  expect(html).toContain('animal:["animal_crossing"');
  expect(html).toContain("roadPointIconHtml('truck_prohibited')");
  expect(roadPointEmoji('unknown')).toBeNull();
  expect(roadPointIconHtml('location_on')).toContain('material-symbol');
  expect(html).toContain('<option value="radar">📷 Radar fixo');
  expect(html).toContain('<option value="toll">🛣️ Pedágio');
});


test('areas de escape aparecem apenas na rota selecionada ou com zoom proximo', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8') + '\n' + appScript;
  const start = html.indexOf('  function areaDeEscapeVisivel(');
  const end = html.indexOf('  function renderizarAreasDeEscape(', start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const constants = html.match(/const (?:ZOOM_AREAS_DE_ESCAPE|DISTANCIA_AREA_DE_ESCAPE_ROTA_METROS) = \d+;/g);
  expect(constants).toHaveLength(2);
  const visible = new Function(constants.join('\n') +
    '\nfunction pontosDeProgressoDaRota(ponto, limite, indice) { if (limite !== 150) throw Error("limite inesperado"); return indice.proxima ? [0] : []; }\n' +
    html.slice(start,end) + '\nreturn areaDeEscapeVisivel;')();
  const point = [-23.9, -46.4];
  expect(visible(null, 15, null)).toBe(false);
  expect(visible(point, 4, null)).toBe(false);
  expect(visible(point, 13, null)).toBe(false);
  expect(visible(point, 14, null)).toBe(true);
  expect(visible(point, 4, {proxima:true})).toBe(true);
  expect(visible(point, 4, {proxima:false})).toBe(false);
  expect(visible(point, 14, {proxima:false})).toBe(true);
  expect(html).toMatch(/map\.on\('zoomend', \(\) => \{\s*renderizarAreasDeEscape\(\);/);
  expect(html).toMatch(/currentRoute = null;\s*renderizarAreasDeEscape\(\);/);
  expect(html).toMatch(/limitesRotas\.extend\(routeLayer\.getBounds\(\)\);\s*renderizarAreasDeEscape\(\);/);
});


test('gerenciador localiza ponto e extremidades do trecho sem perder geometria', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8') + '\n' + appScript;
  const extract = (start,end) => {
    const a=html.indexOf(start), b=html.indexOf(end,a);
    expect(a).toBeGreaterThan(-1); expect(b).toBeGreaterThan(a);
    return html.slice(a,b);
  };
  const coordinates = new Function(extract('  function pontoParaCampoAdmin(', '  function dataParaCampoAdmin(') +
    extract('  function coordenadasRegistroAdmin(', '  function limparDestaqueRegistroAdmin(') +
    'return coordenadasRegistroAdmin;')();
  const start={lat:-19,lng:-51}, middle={lat:-19.5,lng:-51.5}, end={lat:-20,lng:-52};
  expect(coordinates({location:{latitude:-19,longitude:-51}})).toEqual([start]);
  expect(coordinates({start_location:start,end_location:end})).toEqual([start,end]);
  expect(coordinates({geometry:[start,middle,end]})).toEqual([start,middle,end]);
  expect(coordinates({start_location:start,end_location:end,geometry:[start,middle,end]})).toEqual([start,middle,end]);
  expect(coordinates({location:{latitude:91,longitude:0}})).toEqual([]);
  expect(coordinates({})).toEqual([]);
  expect(coordinates({latitude:0,longitude:0})).toEqual([{lat:0,lng:0}]);
  expect(html).toContain("link.addEventListener('click', () => localizarRegistroAdmin(row, title.textContent))");
  expect(html).toContain("if (!stillAllowed() || !masterPodeEditarMapa()) return;");
  expect(html).toContain("adminRecordEdit.masterMapEditUid = uid;");
  expect(html).toContain("...coordenadasRegistroAdmin(original || {}).slice(1,-1)");
});


test('selecionar destino localiza o lugar antes de calcular qualquer rota', async ({page}) => {
  await mockServices(page);
  await page.goto('/');
  await page.locator('#destinationInput').fill('Paranaiba');
  const suggestion=page.locator('#destinationSuggestions .suggestion-item').filter({hasText:'Paranaíba, Mato Grosso do Sul'}).first();
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await expect.poll(() => page.evaluate(() => ({
    point: selectedRoutePointCoordinates.get('destinationInput'),
    marker: marcadorDestinoPesquisa?.getLatLng(),
    zoom:map.getZoom(),
    route:!!currentRoute
  }))).toMatchObject({point:[-19.6753,-51.1908],marker:{lat:-19.6753,lng:-51.1908},zoom:12,route:false});
  await expect(page.locator('#originInput')).toBeVisible();
  await expect(page.locator('#originInput')).toHaveValue('');
  await page.locator('#clearDestinationButton').click();
  await expect.poll(() => page.evaluate(() => marcadorDestinoPesquisa === null && !selectedRoutePointCoordinates.has('destinationInput'))).toBe(true);
});


test('busca GPS não aceita preenchimento de e-mail e mantém login separado', async ({page}) => {
  await mockServices(page);
  await page.goto('/');
  const dest=page.locator('#destinationInput');
  await dest.fill('conta@example.com');
  await expect(dest).toHaveValue('');
  await dest.fill('Paranaiba');
  await expect(dest).toHaveValue('Paranaiba');
  const origin=page.locator('#originInput');
  await origin.fill('conta@example.com');
  await expect(origin).toHaveValue('');
  await origin.fill('Cubatão');
  await expect(origin).toHaveValue('Cubatão');
  await page.getByRole('button',{name:'+ Adicionar parada',exact:true}).click();
  const stop=page.locator('#stopsContainer input').first();
  await stop.fill('conta@example.com');
  await expect(stop).toHaveValue('');
  await stop.fill('Jales');
  await expect(stop).toHaveValue('Jales');
  const owners=await page.evaluate(() => ({
    route:[...document.querySelectorAll('input[data-gps-location-search]')].map(e=>({form:e.form?.id,autocomplete:e.autocomplete,type:e.type})),
    login:document.getElementById('emailInput').form?.id,
    password:document.getElementById('passwordInput').form?.id
  }));
  expect(owners.route).toEqual(Array(3).fill({form:'gpsLocationSearchForm',autocomplete:'off',type:'search'}));
  expect(owners.login).toBe('loginArea');
  expect(owners.password).toBe('loginArea');
  await page.evaluate(() => {
    const email=document.getElementById('emailInput');
    email.value='conta@example.com'; email.dispatchEvent(new Event('input',{bubbles:true}));
    const destination=document.getElementById('destinationInput');
    destination.value='conta@example.com';
    destination.dispatchEvent(new AnimationEvent('animationstart',{animationName:'gpsLocationAutofillDetected',bubbles:true}));
  });
  await expect(dest).toHaveValue('');
  await expect(page.locator('#emailInput')).toHaveValue('conta@example.com');
});


test('auditoria da exclusão converte coordenadas importadas em GeoPoint', () => {
  const fs=require('node:fs'), path=require('node:path');
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8') + '\n' + appScript;
  const cut=(a,b)=>{const start=html.indexOf(a), end=html.indexOf(b,start+1); expect(start).toBeGreaterThan(-1); expect(end).toBeGreaterThan(start);return html.slice(start,end);};
  const prefix="const currentUser={uid:'master-test',email:'test@example.com'};const firebase={firestore:{GeoPoint:class GeoPoint{constructor(latitude,longitude){this.latitude=latitude;this.longitude=longitude}},FieldValue:{serverTimestamp:()=>123}}};";
  const audit=new Function(prefix+cut('  function pontoParaCampoAdmin(','  function dataParaCampoAdmin(')+cut('  function coordenadasRegistroAdmin(','  function limparDestaqueRegistroAdmin(')+cut('function criarRegistroAuditoria(','  const definicoesCategoriasAuditoria')+'return criarRegistroAuditoria;')();
  for(const record of [{location:{latitude:-19,longitude:-51}},{location:{lat:-19,lng:-51}},{latitude:-19,longitude:-51},{start_location:{lat:-19,lng:-51},end_location:{lat:-20,lng:-52}},{geometry:[[-19,-51],[-20,-52]]}]) {
    const result=audit('delete','road_restrictions','test-point',record,'police_base');
    expect(result.location.constructor.name).toBe('GeoPoint');
    expect(result.location.latitude).toBe(-19);
    expect(result.record_type).toBe('police_base');
    if(record.end_location||record.geometry) expect(result.end_location.longitude).toBe(-52);
  }
  expect(()=>audit('delete','road_restrictions','test-point',{},'police_base')).toThrow(/localização válida/);
});


test('toque longo identifica radar importado e respeita correções de catálogo', () => {
  const fs=require('node:fs'), path=require('node:path');
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8') + '\n' + appScript;
  const cut=(a,b)=>{let i=html.indexOf(a),j=html.indexOf(b,i+1);expect(i).toBeGreaterThan(-1);expect(j).toBeGreaterThan(i);return html.slice(i,j);};
  const api=new Function(cut('function restrictionCoordinates(','  function criteriosRestricaoVeiculo(')+cut('  const correcoesCatalogoMapa =','  async function carregarCorrecoesCatalogo(')+cut('  function dadosPontoEditavel(','  async function abrirEdicaoCatalogoMapa(')+'return {chavePontoCatalogo,aplicarCorrecaoCatalogo,correcoesCatalogoMapa,dadosPontoEditavel};')();
  const original={id:'prf:MS:BR-158:123',latitude:-19,longitude:-51,record_type:'radar',speed_limit_kmh:80};
  const row=api.aplicarCorrecaoCatalogo(original,'radar');
  expect(api.dadosPontoEditavel(row,{}).catalog).toBe(true);
  const key=row._gpsCatalogKey;
  api.correcoesCatalogoMapa.set(key,{removed:false,patch:{latitude:-20,longitude:-52,speed_limit_kmh:60}});
  expect(api.aplicarCorrecaoCatalogo(original,'radar')).toMatchObject({speed_limit_kmh:60,location:{latitude:-20,longitude:-52},_gpsCatalogKey:key});
  api.correcoesCatalogoMapa.set(key,{removed:true,patch:{}});
  expect(api.aplicarCorrecaoCatalogo(original,'radar')).toBeNull();
  expect(api.aplicarCorrecaoCatalogo(original,'policia')).not.toBeNull();
  expect(api.dadosPontoEditavel({...row,id:'manual',_gpsEditCollection:'road_restrictions'},{}).collection).toBe('road_restrictions');
  expect(api.dadosPontoEditavel({id:'unknown'},{})).toBeNull();
});


test('menu com rolagem não encobre opções e legenda usa os símbolos do mapa', async ({page}) => {
  await page.setViewportSize({width:1024,height:600});
  await mockServices(page);
  await page.goto('/');
  await page.locator('#menuButton').click();
  const menu=page.locator('#menu');
  await expect(menu).toBeVisible();
  const sizes=await menu.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,nav:document.querySelector('.bottom-nav').getBoundingClientRect().top,overflow:getComputedStyle(el).overflowY}));
  expect(sizes.bottom).toBeLessThanOrEqual(sizes.nav);
  expect(sizes.overflow).toBe('auto');
  await page.locator('#mapLegendMenuButton').click();
  const legend=page.locator('#mapLegendPanel');
  await expect(legend).toBeVisible();
  await expect(legend.getByText('Radar fixo',{exact:true})).toBeVisible();
  await expect(legend.locator('.road-asset-marker--radar .point-emoji')).toHaveText('📷');
  await expect(legend.getByText('Balança móvel em operação',{exact:true})).toBeAttached();
  await expect(legend.getByText('Área de escape',{exact:true})).toBeAttached();
  await expect(legend.getByText('Sua localização',{exact:true})).toBeAttached();
  const count=await legend.locator('.map-legend-row').count();
  expect(count).toBeGreaterThan(40);
  await legend.getByRole('button',{name:'Fechar legenda'}).click();
  await expect(legend).toBeHidden();
});

test('excesso de altura impede iniciar a alternativa mesmo com GPS disponível', async ({page}) => {
  await mockServices(page);
  await prepareRoute(page);
  await page.evaluate(() => {
    localStorage.setItem('truckProfile', JSON.stringify({height_m:4.5,width_m:2.5,length_m:17}));
    restrictionRows = [{name:'Viaduto de teste', verification_status:'official',
      latitude:-23.89,longitude:-46.42,max_height_m:4}];
  });
  await page.locator('#routePreviewStartButton').click();
  await expect(page.locator('#notice')).toContainText('Dimensões incompatíveis');
  await expect(page.locator('body')).not.toHaveClass(/navigation-mode/);
});

test('prévia identifica o ângulo e escolhe a alternativa mais suave', async ({page}) => {
  // Domingo, sem a restrição horária de SP na segunda alternativa.
  await page.clock.setFixedTime(new Date("2026-12-27T13:32:00Z"));
  await mockServices(page,true);
  await prepareRoute(page);
  const opcoes = page.locator('#routePreviewOptions .route-preview-option');
  await expect(opcoes.first()).toContainText('120° em Rua das Flores');
  await expect(opcoes.nth(1)).toHaveAttribute('aria-pressed','true');
  await opcoes.first().click();
  await expect(opcoes.first()).toHaveAttribute('aria-pressed','true');
});

test('curva suave não supera restrição ativa no horário de chegada', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-12-29T13:32:00Z'));
  await mockServices(page,true);
  await prepareRoute(page);
  expect(await page.evaluate(()=>avaliacoesRotas[1].bloqueios.map(x=>x.nome))).toContain('Av. Jornalista Roberto Marinho');
  await expect(page.locator('#routePreviewOptions .route-preview-option').first()).toHaveAttribute('aria-pressed','true');
});
