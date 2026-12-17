const { before, after, beforeEach, test } = require('node:test');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, deleteDoc, serverTimestamp, GeoPoint, runTransaction } = require('firebase/firestore');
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

test('Android e web compartilham o veículo sem alterar WhatsApp, áudio ou histórico', async () => {
  const db = env.authenticatedContext('motorista').firestore();
  const ref = doc(db,'vehicle_profiles/motorista');
  await assertSucceeds(setDoc(ref, {
    name:'Carreta', whatsapp_business_number:'+5511000000000', whatsapp_police_alerts_opt_in:true,
    whatsapp_preference_updated_at:serverTimestamp(), radar_audio_enabled:false, updated_at:serverTimestamp()
  }));
  const patch = {name:'Carreta azul', vehicle_type:'articulated', height_m:4.4, width_m:2.6, length_m:25,
    pbtc_t:57, axles:7, speed_limit_kmh:80, safety_margin_m:0.25, updated_at:serverTimestamp()};
  await assertSucceeds(setDoc(ref,patch,{merge:true}));
  const data = (await getDoc(ref)).data();
  require('node:assert/strict').equal(data.whatsapp_police_alerts_opt_in,true);
  require('node:assert/strict').equal(data.radar_audio_enabled,false);
  require('node:assert/strict').equal(data.safety_margin_m,0.25);
  await assertFails(setDoc(doc(env.authenticatedContext('outra-conta').firestore(),ref.path),patch,{merge:true}));
});

test('áudio nativo precisa pertencer ao autor e ao ID da mensagem', async () => {
  const db = env.authenticatedContext('motorista').firestore();
  const expires_at = new Date(Date.now()+3600000);
  const voice = doc(db,'road_community_audio/test-audio');
  const message = doc(db,'road_community_messages/test-audio');
  const payload = {user_id:'motorista', display_name:'Motorista', text:'', audio_id:'test-audio',
    audio_mime:'audio/mp4', latitude:-25, longitude:-49, geohash:'6g00000000', road:'BR-116',
    direction:'', scope:'radius', route_active:false, created_at:serverTimestamp(),expires_at};
  await assertFails(setDoc(message,payload));
  await assertSucceeds(setDoc(voice,{user_id:'motorista',audio_data:'YQ==',audio_mime:'audio/mp4',expires_at}));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),voice.path)));
  await assertFails(setDoc(doc(env.authenticatedContext('outro').firestore(),message.path),{...payload,user_id:'outro'}));
  await assertSucceeds(setDoc(message,payload));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('outro').firestore(),voice.path)));
});

test('avaliações de postos e serviços mantêm autoria e data de criação', async () => {
  const db=env.authenticatedContext('user-a').firestore();
  for(const [name,key] of [['fuel_station_reviews','station_id'],['roadside_place_reviews','place_id']]){
    const ref=doc(db,name,'local_user-a');
    const values={[key]:'local',user_id:'user-a',rating:5,comment:'Bom',created_at:serverTimestamp(),updated_at:serverTimestamp()};
    await assertSucceeds(setDoc(ref,values));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),ref.path)));
    await assertFails(updateDoc(doc(env.authenticatedContext('other').firestore(),ref.path),{rating:2,updated_at:serverTimestamp()}));
    await assertSucceeds(setDoc(ref,{...values,created_at:(await getDoc(ref)).data().created_at,rating:4}));
    await assertFails(updateDoc(ref,{rating:6,updated_at:serverTimestamp()}));
  }
});

test('diretório compartilhado aceita o próprio cadastro e protege dados de outros motoristas', async () => {
  const db = env.authenticatedContext('motorista').firestore();
  const ref = doc(db,'registered_users/motorista');
  const profile = {uid:'motorista', email:'teste@example.com', display_name:'Teste',
    last_seen_at:serverTimestamp(),updated_at:serverTimestamp()};
  await assertSucceeds(setDoc(ref,{...profile,created_at:serverTimestamp()}));
  await assertSucceeds(setDoc(ref,profile,{merge:true}));
  const other = doc(env.authenticatedContext('outra-conta').firestore(),ref.path);
  await assertFails(getDoc(other));
  await assertFails(setDoc(other,profile,{merge:true}));
  await assertFails(setDoc(ref,{...profile,role:'master'},{merge:true}));
});

test('cadastro nativo e auditoria exigem função válida e são atômicos', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    for (const role of ['admin','master']) await setDoc(doc(ctx.firestore(),'admin_users',role),{role});
  });
  const location=new GeoPoint(-23.5,-46.6);
  async function publish(uid,id,actor=uid) {
    const db=env.authenticatedContext(uid).firestore();
    return runTransaction(db, async tx=>{
      await tx.get(doc(db,'admin_users',uid));
      tx.set(doc(db,'road_restrictions',id),{
        location,name:'Radar de teste',state_code:'SP',alert_type:'radar',speed_limit_kmh:60,
        verification_status:'verified',created_by:uid,created_at:serverTimestamp(),updated_at:serverTimestamp()
      });
      tx.set(doc(db,'admin_audit_logs',id),{
        actor_uid:actor,actor_name:'Teste',actor_email:'',action:'insert',entity_collection:'road_restrictions',
        record_id:id,record_type:'radar',record_name:'Radar de teste',location,created_at:serverTimestamp()
      });
    });
  }
  await assertSucceeds(publish('master','a'));
  await assertSucceeds(publish('admin','b'));
  await assertFails(publish('driver','c'));
  await assertFails(publish('admin','d','master'));
  const db=env.authenticatedContext('master').firestore();
  for (const id of ['a','b','c','d']) {
    const saved=id==='a'||id==='b';
    for (const path of ['road_restrictions','admin_audit_logs']) {
      const snapshot=await getDoc(doc(db,path,id));
      require('node:assert/strict').equal(snapshot.exists(),saved);
    }
  }
});
