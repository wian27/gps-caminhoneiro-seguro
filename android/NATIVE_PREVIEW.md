# GPS Seguro Nativo

Consulte o [estado atual da paridade com a web e o roteiro de validação](PARIDADE_WEB.md). As seções abaixo registram as etapas históricas do piloto e algumas limitações já superadas.

## Protótipo de monitoramento

Esta branch NÃO deve ser publicada em produção. O identificador Android é
`com.gpscaminhoneiroseguro.nativepreview`, independente do aplicativo oficial.
A tela inicial usa componentes Android nativos (sem WebView), reaproveitando o
serviço de localização e áudio já existente. O catálogo de radares fixos PRF
é empacotado a partir de dados/radares-prf.json, sem consumir Firebase.

## Build local
JDK 17, Android SDK 36 e Gradle 8.14:
```sh
cd android
gradle :app:testDebugUnitTest :app:assembleDebug
```
APK: android/app/build/outputs/apk/debug/app-debug.apk.

## Teste de aceitação (veículo parado / passageiro)
- Instalar ao lado do aplicativo oficial; conceder localização precisa e notificações.
- Iniciar monitoramento com o app visível e conferir a notificação.
- Minimizar, bloquear a tela, reabrir e conferir a continuidade do serviço.
- Testar com internet desligada, localização ligada.
- Testar aviso por voz, volume e bipes em cenário simulado ou com passageiro.
- Encerrar pela notificação; verificar se o serviço realmente para.
- Testar revogação de permissões, economia de bateria e parada forçada.
- Alertas são auxiliares, não substituem a sinalização. Não manipular o telefone dirigindo.

## Próximas fases
Mapa nativo (MapLibre), motor de rotas com perfil de caminhão, autenticação Firebase,
cache regional e sincronização incremental, pontos de interesse, comunidade e
configurações. Validar cobertura, direção da via e comportamento em campo antes
da distribuição. O protótipo não inclui essas funções.

## GNSS
O painel nativo mostra satélites detectados e usados, constelações e precisão horizontal estimada. A seleção das constelações é feita pelo hardware/Android. Não requer internet nem grava histórico de coordenadas. No protótipo, os alertas usam apenas posições recentes do provedor GPS, com idade máxima de 10 segundos e precisão estimada de até 50 metros. Esses limites são experimentais; validar em campo. Testar perda de sinal, recuperação e bloqueio de tela. Não há navegação inercial ou RTK.

## Sensores e frequências
O painel informa bandas L1/E1/B1C e L5/E5a/B2a observadas, quando o aparelho fornece a frequência. Não força o uso de duas bandas nem prova que ambas participam da solução. A-GNSS é gerenciado pelo sistema.
Acelerômetro (preferencialmente aceleração linear) e giroscópio são lidos durante a sessão; os valores são do aparelho, não do caminhão. A projeção experimental usa velocidade constante da última posição confiável por até oito segundos; não é navegação inercial completa, não altera posição nem emite alertas. Para fusão inercial real será necessária calibração, validação e tratamento de deriva.

## Plano técnico permanente
- [x] GNSS interno, frequências observadas, acelerômetro, giroscópio, magnetômetro e pressão atmosférica: código de diagnóstico.
- [x] Filtro Kalman experimental: estimativa independente, sem substituir o GNSS bruto nos alertas. Incerteza do modelo não equivale a precisão real.
- [x] Algoritmo de map matching isolado: rejeita ambiguidades; falta integrar geometria real e mapa.
- [x] Base de navegação offline: busca em grafo dirigido com limites de altura, largura e peso explícitos. Ainda não contém malha real, horários, restrições por eixo ou cobertura brasileira. Não usar em viagem.
- [x] Parser externo NMEA GGA com checksum e parser OBD-II de respostas de leitura de RPM, velocidade, temperatura e posição do acelerador.
- [ ] GNSS Bluetooth: descoberta/pareamento com consentimento, transporte SPP/BLE conforme receptor, reconexão, validade temporal, avaliação do hardware e integração de fonte sem substituir GNSS interno automaticamente.
- [ ] OBD-II/CAN: conexão com adaptador compatível, leitura somente, testar protocolo J1939 ou específico do fabricante. Não enviar comandos de atuação, programação ou alteração de ECU. CAN bruto não implementado.
- [ ] Android Auto: integrar navegação e mapas primeiro, implementar Car App Library e telas permitidas, testar DHU e cumprir os critérios Google Play para navegação. Não espelhar a tela do telefone.
- [ ] Navegação offline completa: dados rodoviários licenciados, download regional, atualização, limites verificados, recálculo, instruções e testes reais.
- [ ] Fusão inercial calibrada, recuperação de sinal e validação em campo.
- [ ] Preservar aplicativo oficial; publicar somente após validação e aprovação.
Nenhum serviço pago foi contratado. Hardware externo e eventual infraestrutura de dados podem ter custos.

## Mapa nativo experimental
MapLibre Native 11.11.0, tela independente do serviço. Os catálogos PRF e ANTT (radares, pedágios, áreas de escape) são empacotados com o APK. O modo padrão mostra somente pontos sobre fundo neutro, sem internet e sem malha rodoviária. O botão Mapa online solicita o mapa público OpenFreeMap Liberty; consultas de tiles podem revelar a região visualizada ao provedor. Não baixar tiles em massa nem presumir disponibilidade garantida. O marcador de posição usa somente localização GNSS recente; o acompanhamento pode ser interrompido por gesto. Não há rotas, confirmação de via, tarifas ou download regional de mapas nesta etapa. Testar renderização, atribuição, localização, troca de estilo e funcionamento do serviço com a tela do mapa aberta ou minimizada.

## Perfil e planejamento local
A opção **Menu → Configuração do caminhão** salva tipo, dimensões, PBTC, eixos, velocidade de referência e preferência de pavimentação no aparelho. A velocidade de referência é carregada ao iniciar o monitoramento. O perfil completo é usado no cálculo de rotas e pode ser editado entre viagens. A seleção do destino libera **Traçar rota**. O motorista escolhe a cidade de origem ou **Meu local** e pode adicionar até dez paradas. O GPS do formulário só acompanha a posição em primeiro plano. **Traçar rotas** solicita a configuração do caminhão apenas se faltarem dados, mantendo o rascunho. Na prévia, escolha **Iniciar viagem** ou **Cancelar**. Rotas apenas de referência não permitem iniciar. A pesquisa de origem e destino usa o catálogo IBGE empacotado, sem internet, sem autofill, com prioridade a nomes exatos e normalização de acentos. Salva o código IBGE e o nome, não coordenadas. Não confundir seleção de cidades com navegação pronta.
A pedido do proprietário, CI executa testes unitários sem gerar APK; assembleDebug e publicação de artefato ficam para solicitação expressa.

## Alertas e conta
Preferências locais de radares, voz, bipes e intensidade, aplicadas ao reiniciar monitoramento. Distâncias mantidas: 1.500/500 m; voz informa distância real observada. Há teste simples do som. O modo silencioso e Não perturbe são respeitados pelo código experimental. Toques personalizados externos ainda pendentes.
SDKs Firebase Auth/Firestore adicionados; tela nativa de entrada por e-mail/senha, recuperação e saída preparada, sem credenciais gravadas no código. Para habilitar, registrar app Android com package com.gpscaminhoneiroseguro.nativepreview no projeto autorizado e colocar google-services.json correspondente em android/app/ (usar configuração do ambiente de testes inicialmente). Sem arquivo, a tela informa indisponibilidade e a função offline não depende de login. Não reutilizar arquivo de outro pacote, não inserir credenciais de conta de serviço no APK. Ainda faltam cadastro, verificação de e-mail, Google Sign-In, exclusão de conta, regras e integração regional Firestore validadas. Nenhuma leitura ou gravação Firestore real realizada nesta etapa.

## Testes de campo — relatos privados (1.4.3)
A tela Reportar problema, acessível a partir do monitoramento, salva um relato local no aparelho, mesmo sem internet ou conta. O usuário pode compartilhar manualmente pelo seletor Android ou enviar ao Firestore se autenticado e com regras implantadas. A localização é opcional, desmarcada por padrão, capturada somente mediante escolha explícita e com GNSS recente; não há coleta de histórico, telefone, senha, token ou logs brutos. O relato local pode ser apagado; se enviado, a equipe deve atender pedidos de exclusão do documento. Não informar dados pessoais na descrição. O envio remoto exige configuração Firebase do pacote correto e implantação revisada das regras do ambiente de teste; esta branch não implanta regras em produção. Testar offline, falha de rede, login, envio, acesso indevido, compartilhamento e exclusão. Preencher com o veículo parado ou por passageiro.

## Login Google e assinatura do piloto (1.4.4)
O login nativo usa Credential Manager e Firebase Authentication, preservando login por e-mail/senha e recuperação de senha. O botão Google exige a configuração OAuth do app (default_web_client_id gerado pelo google-services.json); sem ela, permanece desabilitado. A conta Google já deve estar habilitada no console. Não há merge automático de contas nem elevação de permissões. Antes de distribuir a colegas, use uma chave de assinatura dedicada e persistente do piloto (não a chave temporária do runner e não reutilize a chave de produção sem decisão explícita). Guarde o keystore e senhas exclusivamente nos secrets NATIVE_PREVIEW_KEYSTORE_B64, NATIVE_PREVIEW_KEYSTORE_PASSWORD, NATIVE_PREVIEW_KEY_ALIAS, NATIVE_PREVIEW_KEY_PASSWORD. Registre no app Firebase nativo os SHA-1/SHA-256 dessa chave, baixe novamente o google-services.json e configure NATIVE_PREVIEW_GOOGLE_SERVICES_JSON. Testar login Google, e-mail, senha inválida, cancelamento, recuperação, troca de conta, saída e perfil com o mesmo UID do navegador. A configuração real e o teste de login não são feitos pelo CI.

## Cadastro e verificação (1.4.5)
Cadastro por e-mail, verificação de endereço e recuperação de senha disponíveis no perfil nativo quando Firebase estiver configurado. O comando [pilot] [apk] no commit exige configuração do projeto correto, cliente OAuth e assinatura persistente antes do build. [apk] sozinho continua permitindo protótipo não integrado. Não confundir aprovação de compilação com teste real de autenticação.
