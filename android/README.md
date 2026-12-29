# App Android — GPS Caminhoneiro Seguro

Projeto nativo inicial que abre a aplicação web e adiciona o serviço de localização para navegação minimizada.

## Identidade do app

- ID permanente: `com.gpscaminhoneiroseguro`
- `compileSdk` e `targetSdk`: 36
- Mínimo: Android 8.0 (API 26), que oferece Picture-in-Picture.
- JDK: 17

## O que está preparado

- WebView aponta para a versão oficial do GPS Caminhoneiro Seguro.
- A ponte `AndroidNavigation` inicia e encerra um serviço Android junto com a viagem.
- O serviço em primeiro plano usa GPS e exibe uma notificação contínua com velocidade/risco próximo e ação para encerrar a viagem.
- O serviço recebe a lista de radares e lombadas carregada pelo app e pode continuar verificando proximidade com a tela minimizada.
- Ao ir para a tela inicial durante uma viagem ativa, o Android pode manter a atividade em Picture-in-Picture.
- A tela web compacta a velocidade, o próximo alerta e o mapa no modo PiP.
- O aviso antes de iniciar informa que o GPS continua ativo enquanto a navegação é minimizada.

O app pede localização precisa e notificações quando o motorista inicia a navegação. Não declara `ACCESS_BACKGROUND_LOCATION` nem permissão de sobreposição `SYSTEM_ALERT_WINDOW`; o serviço de localização é iniciado pelo usuário enquanto o app está visível. O uso ainda precisa passar pela análise de políticas do Google Play.

## Login no Android

O botão de login Google dentro do APK não abre mais o redirecionamento web, que falha no WebView. Até cadastrar a integração nativa do Android no Firebase e configurar o Credential Manager com o OAuth Web Client ID do mesmo projeto, entre usando o e-mail e a senha da conta. O login Google no navegador/PWA continua usando o fluxo web.

Para habilitar o login Google nativo, o projeto Firebase precisa ter um app Android registrado com o ID `com.gpscaminhoneiroseguro`, a impressão digital do certificado de teste autorizada e o arquivo `google-services.json` correspondente. Não use nem envie uma chave de conta de serviço do Firebase.

## Abrir e compilar

Abra a pasta `android/` no Android Studio com JDK 17 e SDK Android 36 instalados. O projeto está configurado para Gradle 8.14 e Android Gradle Plugin 8.13.0. Compile e instale primeiro em aparelho de teste; valide permissões, GPS, notificação persistente, alarmes, botão Encerrar, voltar à navegação e Picture-in-Picture. Como este repositório ainda não contém os scripts/binário do Gradle Wrapper, gere-os no Android Studio/Gradle antes da primeira compilação.

Também existe o workflow [Android test APK](https://github.com/wian27/gps-caminhoneiro-seguro/actions/workflows/android-test.yml). Ele compila automaticamente um APK debug a cada alteração Android na `main` e guarda o artefato por 14 dias; permite iniciar uma compilação manual pela aba Actions. O APK debug serve para teste e não pode ser enviado à Play Store.

Ainda não foi produzido AAB nem chave de upload. Guarde a keystore fora do repositório. Antes do envio, complete as declarações de localização do Play Console e grave um vídeo que demonstre o uso minimizado durante uma viagem iniciada pelo motorista.

## Android Auto (piloto 1.13.5)

- O serviço de projeção usa AndroidX Car App 1.7.0, a categoria de navegação e validação de assinatura dos hosts. Nenhuma permissão de localização nova é solicitada pela central.
- A central acompanha uma viagem já iniciada no celular (somente com o veículo parado): exibe próxima manobra, distâncias e ETA apenas com GPS confirmado; o mesmo serviço continua alertas sonoros e recálculo. O botão Encerrar termina a viagem compartilhada; desconectar a central não encerra a viagem no telefone.
- Superfície inicial de mapa: diagrama geográfico norte para cima do traçado real e pontos de referência próximos; sem mapa-base/ruas adjacentes. Pontos de catálogo não confirmam sentido, acesso, fiscalização ou liberação de rodovia.
- O Google Play precisa ser a origem confiável da instalação para testar a projeção numa central real (compartilhamento interno de apps ou faixa de teste interno); o ajuste de fontes desconhecidas do Android Auto não libera apps da Car App Library. DHU é a opção de emulação em ambiente de desenvolvimento. Não é uma publicação da Play Store nem comprovação de conformidade com sua revisão.
- Faça o primeiro teste com o caminhão parado. Sem validação em central real: não utilize o piloto como única orientação na estrada.

### Ajuste de avisos de voz
- Uma instrução inicial por viagem; seguintes avisos apenas a até 1.500, 500 e 100 m da manobra, cada etapa uma vez.
- O controle permanece durante recálculos e recargas de catálogo, e só confirma o aviso quando o TTS aceita a fala.
- Configurações de alertas: base policial fixa na rota (desativado, 5 km, 10 km, 10 e 5 km, padrão). Os avisos não representam fiscalização ativa; seguem secundários às manobras imediatas.
