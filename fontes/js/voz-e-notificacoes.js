/* VOZ E NOTIFICACOES */
/** voz e notificacoes — atualizar botao voz. Operações: atualiza o conteúdo da tela. Elementos: #voiceButton. */
function atualizarBotaoVoz() {
      const botao = document.getElementById('voiceButton');

      if (!botao) return;

      if (vozAtiva) {
        botao.textContent = '🔊 Voz ativa';
        botao.classList.remove('voice-off');
      } else {
        botao.textContent = '🔇 Voz desativada';
        botao.classList.add('voice-off');
      }
    }

    /** voz e notificacoes — alternar voz. Operações: grava dados locais, pode exibir avisos. */
    function alternarVoz() {
      vozAtiva = !vozAtiva;
      localStorage.setItem('voiceEnabled', vozAtiva ? 'true' : 'false');

      if (!vozAtiva) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        try { window.AndroidNavigation?.stopSpeech?.(); } catch {}

        aviso('Comandos por voz desativados.', 'warn');
      } else {
        aviso('Comandos por voz ativados.', 'ok');
        falar('Comandos por voz ativados.', true);
        exibirBasesNaNavegacao();
      }

      atualizarBotaoVoz();
    }

    /** Reproduz a instrução de navegação por voz. */
    function falar(texto, prioridade = false) {
      if (!vozAtiva) return;

      const agora = Date.now();
      if (!prioridade && texto === ultimaMensagemVoz && agora - ultimoAvisoVozEm < 12000) return;

      const android = window.AndroidNavigation;
      const falaNativaDisponivel = isNativeAndroidApp()
        && typeof android?.speakGuidance === 'function'
        && android.isSpeechAvailable?.() === true;

      if (prioridade) {
        try { android?.stopSpeech?.(); } catch {}
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      }

      if (falaNativaDisponivel) {
        android.speakGuidance(String(texto));
        ultimaMensagemVoz = texto;
        ultimoAvisoVozEm = agora;
        return;
      }

      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      const mensagem = new SpeechSynthesisUtterance(texto);
      mensagem.lang = 'pt-BR';
      mensagem.rate = 1;
      mensagem.pitch = 1;
      mensagem.volume = 1;
      window.speechSynthesis.speak(mensagem);
      ultimaMensagemVoz = texto;
      ultimoAvisoVozEm = agora;
    }

    /** voz e notificacoes — preferencias alertas. Operações: lê dados locais. */
    function preferenciasAlertas() {
      const profile = obterPerfilCaminhao();
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem('gpsAlertSettings') || '{}') || {}; } catch {}
      return { enabled:true, background:true, radar:true, speed_bump:true, policia:true, restriction:true, balanca:true,
        volumes:[25,55,85], ...saved,
        audio:profile.radar_audio_enabled !== false,
        distance:Number(profile.radar_warning_distance_m) || 1000 };
    }
    /** voz e notificacoes — alerta habilitado. */
    function alertaHabilitado(tipo) {
      const p = preferenciasAlertas();
      return p.enabled && p[tipo] !== false && (!document.hidden || p.background);
    }
    /** voz e notificacoes — distancias toque radar. */
    function distanciasToqueRadar(distance) {
      return [distance, Math.round(distance * .5), Math.round(distance * .2)];
    }
    /** voz e notificacoes — atualizar indicadores som. Operações: atualiza o conteúdo da tela. Elementos: #settingsRadarDistance. */
    function atualizarIndicadoresSom() {
      const distance = Number(document.getElementById('settingsRadarDistance').value) || 1000;
      distanciasToqueRadar(distance).forEach((d,i) => {
        document.getElementById('settingsLevelDistance'+i).textContent = d+' m';
        document.getElementById('settingsLevelValue'+i).textContent = document.getElementById('settingsLevel'+i).value+'%';
      });
    }
    /** voz e notificacoes — carregar preferencias alertas. Elementos: #settingsRadarDistance, #settingsVoice. */
    function carregarPreferenciasAlertas() {
      const p = preferenciasAlertas();
      for (const [id,key] of Object.entries({settingsAlerts:'enabled',settingsBackground:'background',settingsRadar:'radar',settingsBump:'speed_bump',settingsPolice:'policia',settingsRestriction:'restriction',settingsWeigh:'balanca',settingsRadarAudio:'audio'})) {
        document.getElementById(id).checked = p[key] !== false;
      }
      document.getElementById('settingsRadarDistance').value = String(p.distance);
      p.volumes.forEach((v,i) => { document.getElementById('settingsLevel'+i).value = v; });
      document.getElementById('settingsVoice').checked = vozAtiva;
      atualizarIndicadoresSom();
      atualizarBotaoNotificacoesNavegacao();
    }
    /** voz e notificacoes — salvar preferencias alertas. Operações: grava dados locais, atualiza o conteúdo da tela, lê dados locais. Elementos: #settingsRadarDistance, #settingsSavedStatus. */
    function salvarPreferenciasAlertas() {
      /** voz e notificacoes — checked. */
      const checked = id => document.getElementById(id).checked;
      const p = {enabled:checked('settingsAlerts'),background:checked('settingsBackground'),
        radar:checked('settingsRadar'),speed_bump:checked('settingsBump'),policia:checked('settingsPolice'),restriction:checked('settingsRestriction'),balanca:checked('settingsWeigh'),
        volumes:[0,1,2].map(i => Number(document.getElementById('settingsLevel'+i).value))};
      localStorage.setItem('gpsAlertSettings', JSON.stringify(p));
      const profile = obterPerfilCaminhao();
      profile.radar_audio_enabled = checked('settingsRadarAudio');
      profile.radar_warning_distance_m = Number(document.getElementById('settingsRadarDistance').value) || 1000;
      localStorage.setItem('truckProfile', JSON.stringify(profile));
      carregarPerfilCaminhao();
      atualizarIndicadoresSom();
      document.getElementById('settingsSavedStatus').textContent = 'Preferências salvas neste aparelho.';
      if (p.enabled && p.background && window.AndroidNavigation?.startSafetyMonitoring) {
        if (localStorage.getItem('gpsSafetyBackgroundConsent') !== 'yes') {
          localStorage.removeItem('gpsSafetyBackgroundConsent');
          confirmarMonitoramentoSegundoPlano();
          carregarPreferenciasAlertas();
        }
      }
      if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
      else { if (p.enabled) iniciarAcompanhamentoMapa(); sincronizarMonitoramentoNativo(true); }
      if (currentUser && db) void db.collection('vehicle_profiles').doc(currentUser.uid).set({
        radar_audio_enabled:profile.radar_audio_enabled, radar_warning_distance_m:profile.radar_warning_distance_m
      }, {merge:true}).catch(() => {});
    }
    /** voz e notificacoes — usa alertas nativos. */
    function usaAlertasNativos() {
      return preferenciasAlertas().background && (document.body.classList.contains('navigation-mode')
        ? typeof window.AndroidNavigation?.openNotificationSettings === 'function'
        : monitoramentoNativoAtivo && window.AndroidNavigation?.notificationsEnabled?.() !== false);
    }
    /** voz e notificacoes — atualizar botao notificacoes navegacao. Operações: atualiza o conteúdo da tela. Elementos: #navigationNotificationsButton, #settingsPermissionStatus. */
    function atualizarBotaoNotificacoesNavegacao() {
      const botao = document.getElementById('navigationNotificationsButton');
      if (botao) { botao.disabled = false; botao.textContent = '⚙️ Configurações'; }
      const status = document.getElementById('settingsPermissionStatus');
      if (!status) return;
      if (typeof window.AndroidNavigation?.notificationsEnabled === 'function') {
        status.textContent = window.AndroidNavigation.notificationsEnabled() ? 'Notificações permitidas pelo Android.' : 'Notificações bloqueadas pelo Android.';
      } else if (window.AndroidNavigation) {
        status.textContent = 'Atualize o APK para controlar os avisos em segundo plano.';
      } else {
        status.textContent = ('Notification' in window && Notification.permission === 'granted')
          ? 'Notificações permitidas no navegador. Avisos com o app fechado exigem o APK Android.'
          : 'Permita notificações no navegador. Avisos com o app fechado exigem o APK Android.';
      }
    }
    /** voz e notificacoes — ativar notificacoes navegacao. Operações: pode exibir avisos. */
    async function ativarNotificacoesNavegacao() {
      if (typeof window.AndroidNavigation?.openNotificationSettings === 'function') {
        window.AndroidNavigation.openNotificationSettings(); return;
      }
      if (!('Notification' in window)) { aviso('Notificações indisponíveis neste navegador.', 'warn'); return; }
      try { if (Notification.permission === 'default') await Notification.requestPermission();
        if (Notification.permission !== 'granted') aviso('Permita notificações nas configurações do aparelho.', 'warn');
      } catch { aviso('Não foi possível solicitar a permissão.', 'warn'); }
      atualizarBotaoNotificacoesNavegacao();
    }

    /** voz e notificacoes — notificar alerta navegacao. */
    async function notificarAlertaNavegacao(titulo, corpo, tag = 'gps-navigation-alert', renotify = false) {
      if (usaAlertasNativos() || document.hidden) return;
      if (typeof window.AndroidNavigation?.showRoadAlert === 'function') {
        window.AndroidNavigation.showRoadAlert(titulo, corpo, tag, tag.startsWith('gps-road-alert-')); return;
      }
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const opcoes = {
        body: corpo,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag,
        renotify,
        data: {url: './'}
      };
      try {
        if ('serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification(titulo, opcoes);
        } else {
          new Notification(titulo, opcoes);
        }
      } catch (error) {
        console.warn('Não foi possível mostrar a notificação:', error);
      }
    }

    