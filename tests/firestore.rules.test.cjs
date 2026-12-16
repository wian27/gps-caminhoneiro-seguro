const { before, after, beforeEach, test } = require('node:test');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, GeoPoint } = require('firebase/firestore');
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
