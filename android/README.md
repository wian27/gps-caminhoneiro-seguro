# App Android — GPS Caminhoneiro Seguro

Projeto nativo inicial que abre a aplicação web e adiciona o serviço de localização para navegação minimizada.

## Versão 1.5.2 (código 9)

Edição WebView. Os catálogos públicos são revalidados ao carregar a aplicação, com a última cópia válida disponível no cache em caso de falha. Reabra com internet para atualizar. A análise de geometria também considera inversões a menos de 18 m dos extremos se houver pelo menos 5 m úteis de cada lado. É um aviso, sem garantia de raio de giro ou sentido permitido.

O APK abre a página oficial no WebView. O cálculo de caminhão pelo Valhalla, a consulta de empresas e a análise de conversões chegam pelo site. Para obter a atualização, reabra o aplicativo com internet. O motor de rotas depende de conexão. Confira o [guia da interface](../MANUTENCAO.md) antes de usar em produção.

Os APKs de teste gerados em execuções diferentes podem ter certificados distintos. Compare o SHA-256 dos certificados com `apksigner verify --print-certs`. Se forem diferentes, o Android recusará a atualização por cima. Preserve a instalação anterior se houver dados locais pendentes.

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
