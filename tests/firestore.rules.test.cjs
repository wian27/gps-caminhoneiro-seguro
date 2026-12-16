const { before, after, beforeEach, test } = require('node:test');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, deleteDoc, serverTimestamp, GeoPoint } = require('firebase/firestore');
const fs = require('node:fs');

const PROJECT_ID = 'gps-caminhoneiro-seguro-rules-test';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') }
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

test('usuário não autenticado não lê nem grava perfil', async () => {
  const ref = doc(env.unauthenticatedContext().firestore(), 'vehicle_profiles/user-a');
  await assertFails(getDoc(ref));
  await assertFails(setDoc(ref, { name: 'Carreta' }));
});

test('dono grava perfil permitido, mas não injeta campos ou valores fora do limite', async () => {
  const db = env.authenticatedContext('user-a').firestore();
  await assertSucceeds(setDoc(doc(db, 'vehicle_profiles/user-a'), {
    name: 'Carreta', height_m: 4.4, axles: 9,
    radar_audio_enabled: true, updated_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'vehicle_profiles/user-a'), {
    name: 'Carreta', is_admin: true, updated_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'vehicle_profiles/user-a'), {
    name: 'Carreta', height_m: 99, updated_at: serverTimestamp()
  }));
});

test('perfil e histórico não podem ser lidos por outro usuário', async () => {
  const owner = env.authenticatedContext('user-a').firestore();
  await assertSucceeds(setDoc(doc(owner, 'vehicle_profiles/user-a'), {
    name: 'Carreta', updated_at: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(owner, 'vehicle_profiles/user-a/trip_history/trip-1'), {
    origin: 'Paranaíba/MS', destination: 'Cuiabá/MT',
    distance_m: 600000, duration_s: 36000, created_at: serverTimestamp()
  }));

  const other = env.authenticatedContext('user-b').firestore();
  await assertFails(getDoc(doc(other, 'vehicle_profiles/user-a')));
  await assertFails(getDoc(doc(other, 'vehicle_profiles/user-a/trip_history/trip-1')));
});

test('histórico aceita criação válida, rejeita dados excessivos e atualização, e só o dono pode excluir', async () => {
  const db = env.authenticatedContext('user-a').firestore();
  const ref = doc(db, 'vehicle_profiles/user-a/trip_history/trip-1');
  await assertSucceeds(setDoc(ref, {
    origin: 'Paranaíba/MS', destination: 'Cuiabá/MT',
    distance_m: 600000, duration_s: 36000, created_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'vehicle_profiles/user-a/trip_history/bad'), {
    origin: 'X'.repeat(161), destination: 'Cuiabá/MT',
    distance_m: 600000, duration_s: 36000, created_at: serverTimestamp()
  }));
  await assertFails(updateDoc(ref, { destination: 'Brasília/DF' }));
  await assertFails(deleteDoc(doc(env.authenticatedContext('user-b').firestore(), 'vehicle_profiles/user-a/trip_history/trip-1')));
  await assertSucceeds(deleteDoc(ref));
});

test('alerta compartilhado só pode ser criado com UID do usuário e campos permitidos', async () => {
  const db = env.authenticatedContext('user-a').firestore();
  const good = {
    user_id: 'user-a', kind: 'buraco',
    location: new GeoPoint(-20.0, -51.0),
    created_at: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'gps_road_reports/report-1'), good));
  await assertFails(setDoc(doc(db, 'gps_road_reports/report-2'), { ...good, user_id: 'user-b' }));
  await assertFails(setDoc(doc(db, 'gps_road_reports/report-3'), { ...good, extra: 'unexpected' }));
});

test('relatos de balança exigem observação recente e autenticação', async () => {
  const db=env.authenticatedContext('user-a').firestore();
  const good={user_id:'user-a',kind:'balanca_movel',location:new GeoPoint(-23.55,-46.63),
    created_at:serverTimestamp(),observed_at:new Date()};
  await assertSucceeds(setDoc(doc(db,'gps_road_reports/scale-1'),good));
  await assertSucceeds(setDoc(doc(db,'gps_road_reports/scale-2'),{...good,kind:'balanca_encerrada'}));
  await assertFails(setDoc(doc(db,'gps_road_reports/scale-old'),{...good,observed_at:new Date(Date.now()-31*60000)}));
  await assertFails(setDoc(doc(db,'gps_road_reports/scale-future'),{...good,observed_at:new Date(Date.now()+5*60000)}));
  const {observed_at,...missing}=good;
  await assertFails(setDoc(doc(db,'gps_road_reports/scale-missing'),missing));
  await assertFails(setDoc(doc(db,'gps_road_reports/other-kind'),{...good,kind:'buraco'}));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(),'gps_road_reports/anon-scale'),good));
});


test('somente master pode excluir registros rodoviários e postos', async () => {
  const collections = ['road_clearances','road_restrictions','road_segments','fuel_stations'];
  await env.withSecurityRulesDisabled(async ctx => {
    const db=ctx.firestore();
    await setDoc(doc(db,'admin_users/admin-a'),{role:'admin'});
    await setDoc(doc(db,'admin_users/master-a'),{role:'master'});
    for (const collection of collections) await setDoc(doc(db,collection,'point-a'),{location:new GeoPoint(-19.67,-51.19),verification_status:'verified'});
  });
  for (const collection of collections) {
    await assertFails(deleteDoc(doc(env.authenticatedContext('admin-a').firestore(),collection,'point-a')));
    await assertFails(deleteDoc(doc(env.authenticatedContext('user-a').firestore(),collection,'point-a')));
    await assertSucceeds(deleteDoc(doc(env.authenticatedContext('master-a').firestore(),collection,'point-a')));
  }
});


test('somente master pode corrigir ou ocultar ponto de catálogo externo', async () => {
  await env.withSecurityRulesDisabled(async ctx=>{
    await setDoc(doc(ctx.firestore(),'admin_users/admin-a'),{role:'admin'});
    await setDoc(doc(ctx.firestore(),'admin_users/master-a'),{role:'master'});
  });
  const master=env.authenticatedContext('master-a').firestore();
  const admin=env.authenticatedContext('admin-a').firestore();
  const ref=doc(master,'catalog_point_overrides/radar-test');
  const patch={name:'Radar teste',road_name:'BR-158',city:'Teste',state_code:'MS',description:'',latitude:-19,longitude:-51,speed_limit_kmh:80};
  await assertFails(setDoc(doc(admin,'catalog_point_overrides/radar-test'),{removed:false,patch,updated_at:serverTimestamp()}));
  await assertSucceeds(setDoc(ref,{removed:false,patch,updated_at:serverTimestamp()}));
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(),'catalog_point_overrides/radar-test')));
  await assertFails(setDoc(ref,{removed:false,patch:{...patch,speed_limit_kmh:999},updated_at:serverTimestamp()}));
  await assertSucceeds(setDoc(ref,{removed:true,patch:{},updated_at:serverTimestamp()}));
  await assertFails(deleteDoc(ref));
});

test('visitante consulta somente postos verificados; avaliações e gravações exigem autorização', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db,'fuel_stations/publico'),{location:new GeoPoint(-17.8,-50.9),verification_status:'verified',name:'Posto teste'});
    await setDoc(doc(db,'fuel_stations/pendente'),{location:new GeoPoint(-17.9,-50.9),verification_status:'pending'});
    await setDoc(doc(db,'fuel_station_reviews/test'),{station_id:'publico',rating:5});
  });
  const guest = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(guest,'fuel_stations/publico')));
  await assertSucceeds(getDocs(query(collection(guest,'fuel_stations'),where('verification_status','==','verified'))));
  await assertFails(getDoc(doc(guest,'fuel_stations/pendente')));
  await assertFails(getDocs(collection(guest,'fuel_stations')));
  await assertFails(getDoc(doc(guest,'fuel_station_reviews/test')));
  await assertFails(setDoc(doc(guest,'fuel_stations/new'),{verification_status:'verified'}));
});
test('preferência WhatsApp e perfil podem ser editados separadamente, sem acesso de terceiros', async () => {
  const db = env.authenticatedContext('owner').firestore();
  const ref = doc(db,'vehicle_profiles/owner');
  await assertSucceeds(setDoc(ref,{name:'Carreta',updated_at:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref,{whatsapp_business_number:'+5511999999999',whatsapp_police_alerts_opt_in:true,whatsapp_alerts_status:'pending_official_integration',whatsapp_preference_updated_at:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref,{name:'Carreta 2',updated_at:serverTimestamp()}));
  await assertFails(getDoc(doc(env.authenticatedContext('other').firestore(),'vehicle_profiles/owner')));
});

test('relatos de teste nativo são privados e limitados', async () => {
  const db=env.authenticatedContext('user-a').firestore();
  const other=env.authenticatedContext('user-b').firestore();
  const anon=env.unauthenticatedContext().firestore();
  const id='01234567-89ab-4cde-8123-456789abcdef';
  const good={user_id:'user-a',category:'gps',description:'Posição não atualizou',app_version:'1.4.3-native-preview',
    android_api:36,monitoring:true,gnss_recent:false,created_at:serverTimestamp()};
  const ref=doc(db,'native_issue_reports',id);
  await assertFails(setDoc(doc(anon,'native_issue_reports',id),good));
  await assertFails(setDoc(ref,{...good,user_id:'user-b'}));
  await assertFails(setDoc(ref,{...good,description:'X'.repeat(1001)}));
  await assertFails(setDoc(ref,{...good,location:'not a point'}));
  await assertFails(setDoc(ref,{...good,token:'secret'}));
  await assertSucceeds(setDoc(ref,good));
  await assertSucceeds(getDoc(ref));
  await assertFails(getDoc(doc(other,'native_issue_reports',id)));
  await assertFails(getDocs(collection(other,'native_issue_reports')));
  await assertFails(updateDoc(ref,{description:'changed'}));
  await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'admin_users/admin-a'),{role:'admin'}));
  const admin=env.authenticatedContext('admin-a').firestore();
  await assertSucceeds(getDoc(doc(admin,'native_issue_reports',id)));
  await assertSucceeds(deleteDoc(ref));
});
