const {test,expect}=require('@playwright/test');

// Perfis simulados localmente. Não realiza gravações no Firebase.
async function perfil(page, role) {
  await page.goto('/');
  await page.waitForFunction(()=>typeof map!=='undefined' && !!map && typeof menuDePontos==='function');
  // A primeira notificação do Firebase pode apagar o perfil simulado.
  await page.waitForFunction(()=> !window.firebase?.apps?.length || document.getElementById("adminAccessStatus").textContent.startsWith("Entre com sua conta"));
  await page.evaluate(role=>{
    currentUser={uid:'teste-local'};
    currentAdminUid=currentUser.uid;
    currentAdminRole=role;
    document.getElementById('adminWorkspace').hidden=false;
    document.getElementById('homeVoiceAssistant').hidden=false;
    document.querySelectorAll('[data-point-admin]').forEach(el=>el.hidden=false);
    preencherCidadeUfPorCoordenadas=async()=>true;
  },role);
}
test('toque longo abre cadastro de posto no local para administrador',async({page})=>{
  await perfil(page,'admin');
  await expect(page.getByText('Gravar voz',{exact:true}).first()).toBeVisible();
  await expect(page.locator('#homeAddPoint')).toBeVisible();
  await page.evaluate(()=>{
    const container=map.getContainer();
    container.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'touch',isPrimary:true,button:0,clientX:187,clientY:441,bubbles:true}));
  });
  await expect(page.locator('#pointActions')).toBeVisible();
  await page.getByRole('button',{name:'Cadastrar posto de combustível',exact:true}).click();
  await expect(page.locator('#adminFuelStationForm')).toBeVisible();
  expect(await page.locator('#adminFuelLat').inputValue()).toMatch(/^-?\d+\.\d{6}$/);
  await page.locator('#adminFuelStationForm [onclick="marcarPontoPostoAdmin()"]').click();
  await page.evaluate(()=>map.fire('click',{latlng:L.latLng(-19.6789,-51.19)}));
  await expect(page.locator('#adminFuelStationForm')).toBeVisible();
  await expect(page.locator('#adminFuelLat')).toHaveValue('-19.678900');
});
test('Master pode marcar portaria, motorista usa o destino verificado',async({page})=>{
  await perfil(page,'master');
  await page.locator('#homeAddPoint').click();
  await page.getByRole('button',{name:'Cadastrar portaria de carga ou descarga'}).click();
  await expect(page.locator('#adminRecordType')).toHaveValue('truck_gate');
  await expect(page.locator('#adminPickPoint')).toBeVisible();
  await page.locator('#adminPickPoint').click();
  await page.evaluate(()=>map.fire('click',{latlng:L.latLng(-19.6789,-51.19)}));
  await expect(page.locator('#adminLat')).toHaveValue('-19.678900');
  await page.evaluate(()=>{
    fecharPaineis();
    currentAdminRole=null;
    currentUser=null;
    roadsidePlaceRows=[{name:'Pátio',city:'Paranaíba',record_type:'truck_gate',verification_status:'verified',location:{latitude:-19.6789,longitude:-51.19}}];
    menuDePontos();
    escolherPortaria();
  });
  await expect(page.locator('#pointActions')).not.toBeVisible();
  await page.locator('#gateOptions .point-actions button').click();
  await expect(page.locator('#destinationInput')).toHaveValue('Pátio · Paranaíba');
  expect(await page.evaluate(()=>selectedRoutePointCoordinates.get('destinationInput'))).toEqual([-19.6789,-51.19]);
});
test('curvas em laranja podem ser aproximadas e removidas na troca do traçado',async({page})=>{
  await page.goto('/');
  await page.waitForFunction(()=>typeof map!=='undefined' && !!map && typeof marcarCurvasDaRota==='function');
  const info=await page.evaluate(()=>{
    const coords=[[-51.2,-19.67],[-51.19,-19.67],[-51.19,-19.66]];
    marcarCurvasDaRota({distance:2000,geometry:{type:'LineString',coordinates:coords},legs:[{steps:[
      {distance:1000,maneuver:{type:'depart'}},
      {name:'Rua A',distance:1000,maneuver:{type:'turn',bearing_before:0,bearing_after:95,location:coords[1]}}
    ]}]});
    verCurvasDaRota();
    return [map.getZoom(),curvasMarcadas[0].rotulo.textContent,camadaCurvas.getLayers().length];
  });
  expect(info[0]).toBe(17);
  expect(info[1]).toContain('95°');
  expect(info[1]).toContain('até o destino');
  expect(info[2]).toBe(2);
  await page.evaluate(()=>marcarCurvasDaRota({geometry:{type:'LineString',coordinates:[]},legs:[]}));
  await expect(page.locator('#previewBends')).toBeHidden();
  await expect(page.locator('.curva-fechada')).toHaveCount(0);
});

test('atalho de voz inicia a escuta e a portaria aceita o GPS do administrador',async({page})=>{
  await perfil(page,'admin');
  await page.evaluate(()=>{
    window.escutas=0;
    criarReconhecimentoVoz=()=>({start(){window.escutas++;this.onend?.()}});
  });
  await page.locator('#homeVoiceAssistant').click();
  expect(await page.evaluate(()=>window.escutas)).toBe(1);
  await page.evaluate(()=>abrirCadastroDireto('truck_gate'));
  // Nova posição do mapa depois da gravação, com precisão de cinco metros.
  await page.evaluate(()=>{ultimaPosicaoGps={coords:{latitude:-23.891,longitude:-46.42,accuracy:5},timestamp:Date.now()}});
  await page.locator('#adminPointLocation .admin-action-location').click();
  await expect(page.locator('#adminLat')).toHaveValue('-23.891000');
  await expect(page.locator('#adminLng')).toHaveValue('-46.420000');
});

test('Fazenda, armazém e usina usam o ponto indicado e exigem uma entrada',async({page})=>{
  await perfil(page,'admin');
  for (const [tipo,label] of [['farm','Fazenda'],['warehouse','Armazém / Silo'],['mill','Usina']]) {
    await page.evaluate(()=>{document.getElementById('adminRoadForm').reset();menuDePontos({lat:-12.1,lng:-55.2})});
    await page.getByRole('button',{name:'Cadastrar '+label,exact:true}).click();
    await expect(page.locator('#adminRecordType')).toHaveValue(tipo);
    await expect(page.locator('#adminLat')).toHaveValue('-12.100000');
    await expect(page.locator('#adminRoadForm')).toHaveClass(/gate-form/);
  }
});
test('link recebido usa destino, ignora centro da câmera e URL não confiável',async({page})=>{
  await perfil(page,'master');
  const pontos=await page.evaluate(()=>[
    'https://www.google.com/maps/place/A/@-15,-47,15z/data=!3d-12.1!4d-55.2',
    'https://www.google.com/maps/dir/?api=1&destination=-12.1%2C-55.2',
    'https://www.google.com/maps/@-15,-47,12z','https://example.org/?q=-12,-55',
    'geo:0,0?q=-12.1,-55.2','https://www.google.com/maps/dir/-15,-50/-12.1,-55.2/@-15,-50,8z'
  ].map(coordenadaCompartilhada));
  expect(pontos).toEqual([[-12.1,-55.2],[-12.1,-55.2],null,null,[-12.1,-55.2],[-12.1,-55.2]]);
});

test('categoria e portaria persistem juntas no lote de gravação simulado',async({page})=>{
  await perfil(page,'master');
  await page.evaluate(()=>{
    abrirCadastroDireto('warehouse',{lat:-12.1,lng:-55.2});
    window.registroTeste=null;
    db={collection:collection=>({doc:()=>({id:'simulado',collection})}),batch:()=>({
      set(ref,data){if(ref.collection==='road_restrictions')window.registroTeste=data},
      commit(){return new Promise(()=>{})}
    })};
    for(const [id,value] of Object.entries({adminName:'Unidade A',adminCity:'Sorriso',adminState:'MT',adminDescription:'Portão 2'})) document.getElementById(id).value=value;
    document.getElementById('adminRoadForm').dispatchEvent(new Event('submit',{cancelable:true}));
  });
  await expect.poll(()=>page.evaluate(()=>window.registroTeste)).toMatchObject({record_type:'truck_gate',facility_type:'warehouse',description:'Armazém / Silo • Portão 2'});
});
