# GPS Seguro Nativo — protótipo de monitoramento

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
