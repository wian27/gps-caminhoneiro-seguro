/* CAMINHAO E CONTA */
/** caminhao e conta — obter perfil caminhao. Operações: lê dados locais. */
function obterPerfilCaminhao() {
      try {
        return JSON.parse(localStorage.getItem('truckProfile')) || {};
      } catch {
        return {};
      }
    }

    /** caminhao e conta — carregar perfil caminhao. Operações: atualiza o conteúdo da tela. Elementos: #truckName, #truckHeight, #truckWidth. */
    function carregarPerfilCaminhao() {
      const perfil = obterPerfilCaminhao();
      document.getElementById('truckName').value = perfil.name || '';
      document.getElementById('truckHeight').value = perfil.height_m || '';
      document.getElementById('truckWidth').value = perfil.width_m || '';
      document.getElementById('truckLength').value = perfil.length_m || '';
      document.getElementById('truckAxles').value = perfil.axles || '';
      document.getElementById('truckVehicleType').value = perfil.vehicle_type || '';
      document.getElementById('truckPbtc').value = perfil.pbtc_t ?? '';
      const unidadePeso = document.getElementById('truckPbtcUnit');
      if (unidadePeso) {
        unidadePeso.value = 't';
        const unidadeSection = document.getElementById('truckPbtcUnitSection');
        if (unidadeSection) unidadeSection.hidden = false;
        const label = document.getElementById('truckPbtcLabel');
        if (label) label.textContent = 'PBTC do conjunto — opcional';
        const help = document.getElementById('truckPbtcHelp');
        if (help) help.textContent = 'Escolha a unidade e digite sem separador de milhar: 74 t = 74000 kg. O motor usa toneladas.';
      }
      document.getElementById('truckMargin').value = perfil.margin_m ?? 0.15;
      document.getElementById('truckSpeedLimit').value = perfil.speed_limit_kmh ?? '';
      document.getElementById('radarWarningDistance').value = String(perfil.radar_warning_distance_m || 1000);
      document.getElementById('radarSoundEnabled').checked = perfil.radar_audio_enabled !== false;
      const titulo = document.getElementById('vehicleSummaryTitle');
      const detalhe = document.getElementById('vehicleSummaryDetail');
      if (titulo && detalhe) {
        const altura = Number(perfil.height_m);
        const comprimento = Number(perfil.length_m);
        titulo.textContent = perfil.name || (altura ? 'Perfil do caminhão salvo' : 'Configure seu caminhão');
        detalhe.textContent = altura
          ? `Altura ${altura.toFixed(2)} m${comprimento ? ` · Comprimento ${comprimento.toFixed(0)} m` : ''}`
          : 'Informe altura, largura e comprimento para alertas personalizados';
      }
    }

    /** Converte somente a unidade escolhida. Um valor em toneladas acima do limite nunca é enviado ao motor. */
    function interpretarPbtc(valor, unidade = 't') {
      if (valor === '') return {toneladas:null};
      const numero = Number(valor);
      if (!Number.isFinite(numero) || numero <= 0 || !['t','kg'].includes(unidade)) return {erro:'Informe um peso positivo.'};
      const toneladas = unidade === 'kg' ? numero / 1000 : numero;
      if (unidade === 'kg' && toneladas < 1) return {erro:'Para kg, digite sem separador de milhar (ex.: 74000).'};
      if (toneladas <= 100) return {toneladas};
      if (unidade === 't' && numero >= 1000 && numero <= 100000) return {sugestaoKg:numero / 1000};
      return {erro:'O motor aceita até 100 toneladas. Não reduza o peso real para calcular a rota.'};
    }

    /** Grava o perfil usado para avaliar as restrições da rota. Operações: pode exibir avisos, grava dados locais. Elementos: #truckName, #truckHeight, #truckWidth. */
    async function salvarCaminhao() {
      const campoPeso = document.getElementById('truckPbtc');
      const unidadePeso = document.getElementById('truckPbtcUnit');
      if (campoPeso.validity?.badInput) { campoPeso.focus(); aviso('Digite o peso sem separador de milhar.', 'warn'); return; }
      let peso = interpretarPbtc(campoPeso.value, unidadePeso?.value ?? 't');
      if (peso.sugestaoKg != null) {
        if (!confirm('O peso informado parece estar em quilogramas. Confirma '+campoPeso.value+' kg = '+peso.sugestaoKg+' t de PBTC real?')) {
          campoPeso.focus();
          aviso('Confira a unidade do PBTC (kg ou t). Nenhum peso foi alterado.', 'warn');
          return;
        }
        peso = {toneladas:peso.sugestaoKg};
        if (unidadePeso) unidadePeso.value = 't';
        campoPeso.value = String(peso.toneladas);
      }
      if (peso.erro) { campoPeso.focus(); aviso(peso.erro, 'warn', 10000); return; }
      const perfil = {
        name: document.getElementById('truckName').value.trim(),
        height_m: Number(document.getElementById('truckHeight').value),
        width_m: Number(document.getElementById('truckWidth').value),
        length_m: Number(document.getElementById('truckLength').value) || null,
        axles: Number(document.getElementById('truckAxles').value) || null,
        vehicle_type: document.getElementById('truckVehicleType').value || null,
        pbtc_t: peso.toneladas,
        margin_m: Number(document.getElementById('truckMargin').value || 0.15),
        speed_limit_kmh: Number(document.getElementById('truckSpeedLimit').value) || null,
        radar_warning_distance_m: Number(document.getElementById('radarWarningDistance').value) || 1000,
        radar_audio_enabled: document.getElementById('radarSoundEnabled').checked
      };

      if (perfil.name.length > 80) { aviso('O nome do veículo deve ter até 80 caracteres.', 'warn'); return; }
      if (perfil.width_m < 0 || perfil.width_m > 5 || !Number.isFinite(perfil.width_m)) { aviso('Confira a largura em metros (até 5 m) ou deixe vazia.', 'warn'); return; }
      if (perfil.length_m != null && (perfil.length_m <= 0 || perfil.length_m > 40 || !Number.isFinite(perfil.length_m))) { aviso('Confira o comprimento em metros (até 40 m) ou deixe vazio.', 'warn'); return; }
      if (perfil.axles != null && (!Number.isInteger(perfil.axles) || perfil.axles < 2 || perfil.axles > 9)) { aviso('Informe de 2 a 9 eixos para calcular pedágios.', 'warn'); return; }
      if (!perfil.height_m || perfil.height_m <= 0) {
        aviso('Informe uma altura válida para o caminhão.', 'warn');
        return;
      }

      const limiteConfigurado = document.getElementById('truckSpeedLimit').value.trim();
      if (limiteConfigurado && (!Number.isInteger(perfil.speed_limit_kmh) || perfil.speed_limit_kmh < 1 || perfil.speed_limit_kmh > 200)) {
        aviso('Informe um limite entre 1 e 200 km/h ou deixe o campo vazio.', 'warn');
        return;
      }
      if (perfil.margin_m < 0 || perfil.margin_m > 2 || !Number.isFinite(perfil.margin_m)) {
        aviso('Informe uma margem de altura entre 0 e 2 metros.', 'warn');
        return;
      }
      try { parametrosDoCaminhao(perfil); }
      catch {
        aviso('Limites do motor em Meu caminhão: altura com margem e largura até 10 m, comprimento até 50 m e PBTC até 100 t.', 'warn', 10000);
        return;
      }
      localStorage.setItem('truckProfile', JSON.stringify(perfil));
      if (routeAlternatives.length) {
        avaliarAlternativasRotas();
        if (!document.getElementById('routePreviewDock').hidden) exibirAlternativasDeRota();
      }
      carregarPerfilCaminhao();
      if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
      else sincronizarMonitoramentoNativo(true);

      if (currentUser) {
        try {
          const apagar = () => firebase.firestore.FieldValue.delete();
          await db.collection("vehicle_profiles").doc(currentUser.uid).set({
            name: perfil.name, height_m: perfil.height_m, width_m: perfil.width_m || apagar(),
            length_m: perfil.length_m ?? apagar(), axles: perfil.axles ?? apagar(), safety_margin_m: perfil.margin_m,
            vehicle_type: perfil.vehicle_type ?? apagar(), pbtc_t: perfil.pbtc_t ?? apagar(),
            speed_limit_kmh: perfil.speed_limit_kmh ?? apagar(),
            radar_warning_distance_m: perfil.radar_warning_distance_m,
            radar_audio_enabled: perfil.radar_audio_enabled,
            updated_at: firebase.firestore.FieldValue.serverTimestamp()
          }, {merge: true});
        } catch {
          aviso("Perfil salvo neste aparelho. Falha ao sincronizar com Firebase.", "warn");
          return;
        }
      }
      renderizarViadutosOficiais();
      if (currentRoute && situacaoDoMotor(currentRoute, perfil)) {
        aviso('Perfil salvo. Recalcule o trajeto para usar os dados atuais.', 'warn', 9000);
      } else aviso('Perfil salvo.');
    }

    let loginGoogleEmAndamento = false;

    function definirSenhaVisivel(visivel) {
      const campo = document.getElementById('passwordInput');
      const botao = document.getElementById('passwordVisibility');
      if (!campo || !botao) return;
      campo.type = visivel ? 'text' : 'password';
      const rotulo = visivel ? 'Ocultar senha' : 'Mostrar senha';
      botao.setAttribute('aria-label', rotulo);
      botao.setAttribute('aria-pressed', String(visivel));
      botao.title = rotulo;
    }

    function alternarVisibilidadeSenha() {
      const campo = document.getElementById('passwordInput');
      const inicio = campo.selectionStart, fim = campo.selectionEnd;
      definirSenhaVisivel(campo.type === 'password');
      if (inicio !== null && fim !== null) campo.setSelectionRange(inicio, fim);
    }

    /** Inicia a autenticação da conta. Operações: pode exibir avisos. Elementos: #emailInput, #passwordInput. */
    async function entrar(criar = false) {
      if (loginGoogleEmAndamento) return;
      const email = document.getElementById("emailInput").value.trim();
      const password = document.getElementById("passwordInput").value;
      if (!email || !password) return aviso("Informe e-mail e senha.", "warn");
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        if (criar) await auth.createUserWithEmailAndPassword(email, password);
        else await auth.signInWithEmailAndPassword(email, password);
        document.getElementById("passwordInput").value = "";
        definirSenhaVisivel(false);
        aviso(criar ? "Conta criada." : "Login realizado.");
      } catch (error) {
        aviso(mensagemErroUsuario(error, criar ? 'signup' : 'login'), "error");
      }
    }

    /** caminhao e conta — recuperar senha. Operações: pode exibir avisos. Elementos: #emailInput. */
    async function recuperarSenha() {
      const email = document.getElementById("emailInput").value.trim();
      if (!email) {
        document.getElementById("emailInput").focus();
        return aviso("Digite seu e-mail para receber o link de recuperação.", "warn");
      }
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        await auth.sendPasswordResetEmail(email);
        aviso("Se houver uma conta vinculada a esse e-mail, enviaremos um link de recuperação. Confira também o spam.");
      } catch (error) {
        aviso(mensagemErroUsuario(error, 'reset'), "error");
      }
    }

    /** Solicita a credencial apenas ao bridge nativo restrito à origem oficial. */
    function solicitarCredencialGoogleAndroid() {
      const bridge = window.GpsGoogleAuth;
      if (!bridge || typeof bridge.postMessage !== 'function') {
        return Promise.reject({code:'native/update-required'});
      }
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      return new Promise((resolve, reject) => {
        const finalizar = (erro, token) => {
          clearTimeout(timer);
          bridge.onmessage = null;
          if (erro) reject(erro); else resolve(token);
        };
        const timer = setTimeout(() => finalizar({code:'native/timeout'}), 120000);
        bridge.onmessage = (event) => {
          try {
            const resposta = JSON.parse(event.data);
            if (resposta.requestId !== requestId) return;
            if (resposta.status === 'ok' && typeof resposta.idToken === 'string' && resposta.idToken) {
              finalizar(null, resposta.idToken);
            } else finalizar({code:resposta.status === 'cancelled' ? 'native/cancelled' : 'native/unavailable'});
          } catch { finalizar({code:'native/unavailable'}); }
        };
        try { bridge.postMessage(JSON.stringify({action:'sign-in',requestId})); } catch { finalizar({code:'native/unavailable'}); }
      });
    }

    /** O navegador mantém seu fluxo; o APK usa o seletor Google do Android. */
    async function entrarComGoogle() {
      if (loginGoogleEmAndamento) return;
      loginGoogleEmAndamento = true;
      const botao = document.querySelector('#loginArea .login-google');
      if (botao) botao.disabled = true;
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        if (isNativeAndroidApp()) {
          const token = await solicitarCredencialGoogleAndroid();
          await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(token));
        } else {
          const provider = new firebase.auth.GoogleAuthProvider();
          provider.setCustomParameters({prompt: "select_account"});
          await auth.signInWithPopup(provider);
        }
        document.getElementById("passwordInput").value = "";
        definirSenhaVisivel(false);
        aviso("Login com Google realizado.");
      } catch (error) {
        const erros = {
          'native/update-required':'Atualize o APK para entrar com Google. Você ainda pode usar e-mail e senha.',
          'native/cancelled':'Login Google cancelado.',
          'native/timeout':'O login Google demorou demais. Tente novamente.',
          'native/unavailable':'Não foi possível abrir o Google. Confira o Google Play Services e a conexão; ou entre com e-mail e senha.'
        };
        aviso(erros[error?.code] || mensagemErroUsuario(error, 'google'), error?.code?.startsWith('native/') ? 'warn' : 'error');
      } finally {
        loginGoogleEmAndamento = false;
        if (botao) botao.disabled = false;
      }
    }

    /** Encerra a sessão do usuário. Operações: pode exibir avisos. */
    async function sair() {
      try {
        await firebase.auth().signOut();
        try { window.GpsGoogleAuth?.postMessage(JSON.stringify({action:"clear"})); } catch {}
        aviso("Sessão encerrada.");
      } catch {
        aviso("Não foi possível sair.", "error");
      }
    }

    /** caminhao e conta — carregar preferencia whats app business. Operações: atualiza o conteúdo da tela. Elementos: #whatsappBusinessStatus, #whatsappPreferenceDetails, #whatsappPreferenceSummary. */
    async function carregarPreferenciaWhatsAppBusiness() {
      const status = document.getElementById('whatsappBusinessStatus');
      if (!currentUser || !db) return;
      try {
        const snapshot = await db.collection('vehicle_profiles').doc(currentUser.uid).get();
        if (currentUser?.uid !== snapshot.ref.id) return;
        const profile = snapshot.exists ? snapshot.data() : {};
        const configured = Boolean(profile.whatsapp_preference_updated_at);
        document.getElementById('whatsappPreferenceDetails').open = !configured;
        document.getElementById('whatsappPreferenceSummary').textContent = profile.whatsapp_police_alerts_opt_in ? 'WhatsApp configurado · editar preferência' : 'Configurar alertas pelo WhatsApp';
        document.getElementById('whatsappBusinessNumber').value = profile.whatsapp_business_number || '';
        document.getElementById('whatsappPoliceAlertsOptIn').checked = profile.whatsapp_police_alerts_opt_in === true;
        if (status) status.textContent = profile.whatsapp_police_alerts_opt_in
          ? 'Preferência salva. Os alertas automáticos ainda aguardam a integração oficial.'
          : '';
      } catch (error) {
        console.warn('Preferência de WhatsApp indisponível:', error.code || error.message);
        if (status) status.textContent = 'Não foi possível carregar a preferência agora.';
      }
    }

    /** caminhao e conta — normalizar numero whats app business. */
    function normalizarNumeroWhatsAppBusiness(valor) {
      const digitos = String(valor || '').replace(/\D/g, '');
      const nacional = (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55') ? digitos.slice(2) : digitos;
      if (!/^\d{10,11}$/.test(nacional)) return null;
      return '+55' + nacional;
    }

    /** caminhao e conta — salvar preferencia whats app business. Operações: atualiza o conteúdo da tela. Elementos: #whatsappBusinessStatus, #whatsappBusinessNumber, #whatsappPoliceAlertsOptIn. */
    async function salvarPreferenciaWhatsAppBusiness() {
      const status = document.getElementById('whatsappBusinessStatus');
      if (!currentUser || !db) {
        if (status) status.textContent = 'Entre na sua conta para salvar esta preferência.';
        return;
      }
      const campo = document.getElementById('whatsappBusinessNumber');
      const optIn = document.getElementById('whatsappPoliceAlertsOptIn').checked;
      const digitado = campo.value.trim();
      const numero = digitado ? normalizarNumeroWhatsAppBusiness(digitado) : null;
      if (digitado && !numero) {
        if (status) status.textContent = 'Informe um número brasileiro com DDD, por exemplo +55 (11) 91234-5678.';
        campo.focus();
        return;
      }
      if (numero && !optIn) {
        if (status) status.textContent = 'Autorize guardar o número e a preferência para continuar.';
        return;
      }
      try {
        await db.collection('vehicle_profiles').doc(currentUser.uid).set({
          whatsapp_business_number: numero || '',
          whatsapp_police_alerts_opt_in: Boolean(numero && optIn),
          whatsapp_alerts_status: numero && optIn ? 'pending_official_integration' : 'not_opted_in',
          whatsapp_preference_updated_at: firebase.firestore.FieldValue.serverTimestamp()
        }, {merge: true});
        campo.value = numero || '';
        document.getElementById('whatsappPreferenceDetails').open = false;
        document.getElementById('whatsappPreferenceSummary').textContent = numero ? 'WhatsApp configurado · editar preferência' : 'Preferência cancelada · configurar novamente';
        if (status) status.textContent = numero
          ? 'Preferência salva para o futuro. Nenhuma mensagem será enviada até a integração oficial ser ativada.'
          : 'Número removido e preferência cancelada.';
      } catch (error) {
        console.error('Falha ao salvar preferência de WhatsApp:', error);
        if (status) status.textContent = 'Não foi possível salvar agora. Confira a conexão e tente novamente.';
      }
    }

    /** caminhao e conta — limpar preferencia whats app business. Elementos: #whatsappBusinessNumber, #whatsappPoliceAlertsOptIn. */
    async function limparPreferenciaWhatsAppBusiness() {
      document.getElementById('whatsappBusinessNumber').value = '';
      document.getElementById('whatsappPoliceAlertsOptIn').checked = false;
      await salvarPreferenciaWhatsAppBusiness();
    }

    /** caminhao e conta — atualizar conta. Operações: atualiza o conteúdo da tela. Elementos: #loggedArea, #loginArea, #menuAccountInitial. */
    function atualizarConta() {
      const logged = document.getElementById('loggedArea');
      const login = document.getElementById('loginArea');
      const accountInitial = document.getElementById('menuAccountInitial');
      document.getElementById('accountMenuButton').textContent = currentUser ? '👤 Meu perfil' : '👤 Entrar / Criar conta';
      const menuButton = document.getElementById('menuButton');

      if (currentUser) {
        const nome = String(currentUser.displayName || currentUser.email || 'Usuário').trim();
        const inicial = (nome.includes('@') ? nome.split('@')[0] : nome).trim().charAt(0).toLocaleUpperCase('pt-BR') || 'U';
        accountInitial.textContent = inicial;
        accountInitial.hidden = false;
        menuButton.title = 'Menu · conta de ' + nome;
        menuButton.setAttribute('aria-label', 'Abrir menu. Conta conectada: ' + nome);
        document.getElementById('loggedEmail').textContent =
          currentUser.email || 'Usuário conectado';

        document.getElementById('passwordInput').value = '';
        definirSenhaVisivel(false);
        logged.style.display = 'block';
        login.style.display = 'none';
      } else {
        logged.style.display = 'none';
        login.style.display = 'block';
        accountInitial.textContent = '';
        accountInitial.hidden = true;
        menuButton.title = 'Abrir menu';
        menuButton.setAttribute('aria-label', 'Abrir menu');
      }
    }

    