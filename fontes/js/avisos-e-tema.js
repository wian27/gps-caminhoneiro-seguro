/* AVISOS E TEMA */
/** Mostra uma mensagem na interface. Operações: atualiza o conteúdo da tela, agenda uma ação. Elementos: #notice. */
function aviso(texto, tipo = 'ok', duracaoMs = 5000) {
      const box = document.getElementById('notice');
      box.textContent = texto;
      box.className = `notice show ${tipo}`;

      clearTimeout(aviso.temporizador);
      aviso.temporizador = setTimeout(() => {
        box.classList.remove('show');
      }, duracaoMs);
    }

    /** avisos e tema — aviso localizacao com acao. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos, insere elementos na página. Elementos: #notice. */
    function avisoLocalizacaoComAcao(erro) {
      const semPermissao = erro?.code === 1;
      const bridge = window.AndroidNavigation;
      const metodo = semPermissao ? 'openAppLocationSettings' : 'openLocationSettings';
      const podeAbrirConfiguracao = bridge && typeof bridge[metodo] === 'function';
      const mensagem = semPermissao
        ? (podeAbrirConfiguracao
          ? 'O aplicativo precisa de permissão para acessar sua localização.'
          : 'O Chrome está bloqueando a localização deste site.')
        : erro?.code === 3
          ? 'O aparelho demorou para fornecer sua localização. Tente novamente em local aberto.'
          : 'Não foi possível obter sua posição. Confira o sinal e as permissões de localização.';
      aviso(mensagem, 'error', 30000);
      const notice = document.getElementById('notice');

      if (podeAbrirConfiguracao) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'notice-action';
        button.textContent = semPermissao ? 'Abrir permissões do app' : 'Ver configurações de localização';
        button.addEventListener('click', () => {
          try { bridge[metodo](); }
          catch (error) { console.warn('Não foi possível abrir as configurações de localização:', error); }
        }, {once:true});
        notice.appendChild(button);
        return;
      }

      if (semPermissao) {
        const instructions = document.createElement('p');
        instructions.textContent = 'No Chrome, clique no ícone à esquerda do endereço do site, abra Configurações do site, mude Localização para Permitir e recarregue a página. Confira também se a localização do notebook está ativada.';
        notice.appendChild(instructions);
      }
      {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'notice-action';
        button.textContent = 'Tentar novamente';
        button.addEventListener('click', localizarMinhaPosicao, {once:true});
        notice.appendChild(button);
      }
    }

    /** avisos e tema — solicitar localizacao ao abrir. Operações: pode exibir avisos. */
    async function solicitarLocalizacaoAoAbrir() {
      if (!navigator.geolocation) {
        aviso('Este navegador não disponibiliza localização. Ative o GPS e confira as permissões do site.', 'error', 15000);
        return;
      }

      if (navigator.permissions?.query) {
        try {
          const permissao = await navigator.permissions.query({name:'geolocation'});
          if (permissao.state === 'denied') {
            avisoLocalizacaoComAcao({code:1});
            return;
          }
        } catch (error) {
          console.debug('Não foi possível consultar a permissão de localização:', error.name || error.message);
        }
      }

      // No estado "prompt", esta chamada faz o navegador apresentar o pedido de permissão.
      localizarMinhaPosicao();
    }

    /** Verifica se a página está no aplicativo Android. */
    function isNativeAndroidApp() {
      try { return window.AndroidNavigation?.isNativeAndroidApp?.() === true; }
      catch { return false; }
    }

    /** avisos e tema — sincronizar bloqueio de tela. Operações: registra eventos. */
    async function sincronizarBloqueioDeTela() {
      if (isNativeAndroidApp()) return;
      if (document.visibilityState !== 'visible') {
        const bloqueio = browserScreenWakeLock;
        browserScreenWakeLock = null;
        try { await bloqueio?.release(); } catch {}
        return;
      }
      if (!navigator.wakeLock?.request || browserScreenWakeLock) return;
      try {
        const bloqueio = await navigator.wakeLock.request('screen');
        browserScreenWakeLock = bloqueio;
        bloqueio.addEventListener('release', () => {
          if (browserScreenWakeLock === bloqueio) browserScreenWakeLock = null;
        }, {once:true});
      } catch (error) {
        console.debug('O navegador não permitiu manter a tela acesa:', error.name || error.message);
      }
    }

    /** avisos e tema — idioma do telefone. */
    function idiomaDoTelefone() {
      const raw = navigator.languages?.[0] || navigator.language || 'pt-BR';
      const normalized = String(raw).toLowerCase();
      if (normalized.startsWith('pt')) return 'pt';
      if (normalized.startsWith('es')) return 'es';
      return 'en';
    }

    /** avisos e tema — mensagem erro usuario. */
    function mensagemErroUsuario(error, contexto = 'login') {
      const idioma = idiomaDoTelefone();
      const mensagens = {
        pt: {
          'auth/invalid-credential': 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
          'auth/wrong-password': 'Senha incorreta. Confira e tente novamente.',
          'auth/user-not-found': 'Não encontramos uma conta com esse e-mail.',
          'auth/user-disabled': 'Esta conta está desativada. Entre em contato com o suporte.',
          'auth/invalid-email': 'Digite um endereço de e-mail válido.',
          'auth/email-already-in-use': 'Este e-mail já está cadastrado. Tente entrar na sua conta.',
          'auth/weak-password': 'A senha é muito fraca. Escolha uma senha mais segura.',
          'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
          'auth/network-request-failed': 'Sem conexão. Verifique a internet e tente novamente.',
          'auth/operation-not-allowed': 'Este método de acesso ainda não está ativado.',
          'auth/unauthorized-domain': 'Este endereço do aplicativo ainda não está autorizado no Firebase.',
          'auth/popup-blocked': 'O navegador bloqueou a janela de acesso. Permita pop-ups e tente novamente.',
          'auth/popup-closed-by-user': 'A janela de acesso foi fechada antes da conclusão.',
          'auth/account-exists-with-different-credential': 'Já existe uma conta com este e-mail. Entre pelo método usado no cadastro.',
          'route-error': 'Não foi possível calcular a rota. Confira a conexão e tente novamente.',
          'storage-error': 'Não foi possível salvar a rota offline. Libere espaço no navegador e tente novamente.'
        },
        en: {
          'auth/invalid-credential': 'The email or password is incorrect. Check your details and try again.',
          'auth/wrong-password': 'The password is incorrect. Check it and try again.',
          'auth/user-not-found': 'We could not find an account with this email.',
          'auth/user-disabled': 'This account is disabled. Contact support.',
          'auth/invalid-email': 'Enter a valid email address.',
          'auth/email-already-in-use': 'This email is already registered. Try signing in.',
          'auth/weak-password': 'This password is too weak. Choose a stronger password.',
          'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
          'auth/network-request-failed': 'No connection. Check your internet and try again.',
          'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
          'auth/unauthorized-domain': 'This app domain is not authorized in Firebase yet.',
          'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups and try again.',
          'auth/popup-closed-by-user': 'The sign-in window was closed before completion.',
          'auth/account-exists-with-different-credential': 'An account already exists with this email. Sign in using the method used when you registered.',
          'route-error': 'Could not calculate the route. Check your connection and try again.',
          'storage-error': 'Could not save the offline route. Free up browser storage and try again.'
        },
        es: {
          'auth/invalid-credential': 'El correo o la contraseña no son correctos. Revise los datos e inténtelo de nuevo.',
          'auth/wrong-password': 'La contraseña no es correcta. Revísela e inténtelo de nuevo.',
          'auth/user-not-found': 'No encontramos una cuenta con este correo.',
          'auth/user-disabled': 'Esta cuenta está desactivada. Contacte con soporte.',
          'auth/invalid-email': 'Escriba una dirección de correo válida.',
          'auth/email-already-in-use': 'Este correo ya está registrado. Intente iniciar sesión.',
          'auth/weak-password': 'La contraseña es demasiado débil. Elija una más segura.',
          'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e inténtelo de nuevo.',
          'auth/network-request-failed': 'No hay conexión. Compruebe internet e inténtelo de nuevo.',
          'auth/operation-not-allowed': 'Este método de acceso aún no está activado.',
          'auth/unauthorized-domain': 'Este dominio de la aplicación aún no está autorizado en Firebase.',
          'auth/popup-blocked': 'El navegador bloqueó la ventana de acceso. Permita las ventanas emergentes e inténtelo de nuevo.',
          'auth/popup-closed-by-user': 'La ventana de acceso se cerró antes de completar el proceso.',
          'auth/account-exists-with-different-credential': 'Ya existe una cuenta con este correo. Inicie sesión con el método utilizado al registrarse.',
          'route-error': 'No fue posible calcular la ruta. Compruebe la conexión e inténtelo de nuevo.',
          'storage-error': 'No fue posible guardar la ruta sin conexión. Libere espacio en el navegador e inténtelo de nuevo.'
        }
      };
      const catalogo = mensagens[idioma] || mensagens.en;
      const fallback = idioma === 'pt'
        ? (contexto === 'route' ? 'Não foi possível calcular a rota. Confira a conexão e tente novamente.' : contexto === 'storage' ? 'Não foi possível salvar a rota offline. Libere espaço no navegador e tente novamente.' : contexto === 'google' ? 'Não foi possível entrar com o Google. Tente novamente.' : contexto === 'reset' ? 'Não foi possível enviar o link de recuperação. Confira o e-mail e tente novamente.' : contexto === 'signup' ? 'Não foi possível criar a conta. Confira os dados e tente novamente.' : 'Não foi possível entrar. Confira seus dados e tente novamente.')
        : idioma === 'es'
          ? (contexto === 'route' ? 'No fue posible calcular la ruta. Compruebe la conexión e inténtelo de nuevo.' : contexto === 'storage' ? 'No fue posible guardar la ruta sin conexión. Libere espacio en el navegador e inténtelo de nuevo.' : contexto === 'google' ? 'No fue posible iniciar sesión con Google. Inténtelo de nuevo.' : contexto === 'reset' ? 'No fue posible enviar el enlace de recuperación. Revise el correo e inténtelo de nuevo.' : contexto === 'signup' ? 'No fue posible crear la cuenta. Revise los datos e inténtelo de nuevo.' : 'No fue posible iniciar sesión. Revise sus datos e inténtelo de nuevo.')
          : (contexto === 'route' ? 'Could not calculate the route. Check your connection and try again.' : contexto === 'storage' ? 'Could not save the offline route. Free up browser storage and try again.' : contexto === 'google' ? 'Could not sign in with Google. Please try again.' : contexto === 'reset' ? 'Could not send the recovery link. Check the email and try again.' : contexto === 'signup' ? 'Could not create the account. Check your details and try again.' : 'Could not sign in. Check your details and try again.');
      return catalogo[error?.code] || fallback;
    }

    let themePreference = localStorage.getItem('gpsThemePreference') || 'auto';
    const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    /** avisos e tema — aplicar tema. Operações: atualiza o conteúdo da tela. Elementos: #themeMenuButton. */
    function aplicarTema() {
      const tema = themePreference === 'auto' ? (systemDarkQuery.matches ? 'dark' : 'light') : themePreference;
      document.documentElement.dataset.theme = tema;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.content = tema === 'dark' ? '#101815' : '#146c43';
      const button = document.getElementById('themeMenuButton');
      if (button) button.textContent = themePreference === 'auto' ? '🌗 Tema: automático' : themePreference === 'dark' ? '🌙 Tema: escuro' : '☀️ Tema: claro';
    }

    /** avisos e tema — alternar tema. Operações: grava dados locais. */
    function alternarTema() {
      themePreference = themePreference === 'auto' ? 'light' : themePreference === 'light' ? 'dark' : 'auto';
      localStorage.setItem('gpsThemePreference', themePreference);
      aplicarTema();
    }

    systemDarkQuery.addEventListener?.('change', () => {
      if (themePreference === 'auto') aplicarTema();
    });

    