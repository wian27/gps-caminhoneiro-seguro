# Preparação para publicação — GPS Caminhoneiro Seguro

**Revisão:** 5 de dezembro de 2026  
**Estado:** o APK de depuração foi compilado com sucesso no GitHub Actions em 5 de dezembro de 2026 e já está disponível para teste. Ainda não há AAB de lançamento para enviar à Play Store.

## O que já está na versão web

- O app está configurado como PWA, com manifesto, ícones de 192×192 e 512×512 e service worker.
- A tela de navegação mostra a velocidade recebida pelo GPS, oferece avisos de radares/lombadas por voz e bip e agora permite ativar notificações do sistema durante a navegação. As notificações web dependem da página continuar executando; elas não garantem rastreamento com o app minimizado ou encerrado.
- O repositório agora inclui um projeto Android nativo que hospeda o app web, solicita localização e notificações durante o início da viagem, mantém um serviço de localização em primeiro plano com aviso persistente e prepara Picture-in-Picture ao minimizar durante a navegação. O APK debug compila no CI; ainda falta instalar e validar em aparelho Android real.
- A área “Postos” mostra marcadores verificados e permite avaliações de 1 a 5 estrelas por usuário autenticado. A administração cadastra somente a existência e a localização do posto; dados empresariais e promoções serão cadastrados pelo próprio responsável em etapa futura.
- A conta agora tem links dentro do app para a [Política de Privacidade](./politica-privacidade.html) e a [página de exclusão de conta](./excluir-conta.html).
- A página externa de exclusão autentica o usuário, apaga perfil, histórico de viagens, avaliações de postos e relatos comunitários, remove os dados locais deste app e exclui a conta Firebase. Registros de segurança viária cadastrados por administrador podem permanecer sem o identificador do criador.
- As regras do Firestore foram publicadas no projeto em 5 de dezembro de 2026. Elas permitem exclusão do próprio perfil administrativo não principal, validam relatos de radar com limite informado e limitam cadastro de postos à localização; avaliações ficam vinculadas ao usuário autenticado.
- As páginas de privacidade e exclusão estão incluídas no cache do PWA. A política usa o contato informado: wsdevtech@gmail.com.

## Android e identificação permanente

O app Android está em `android/`. A implementação usa uma atividade nativa com WebView, serviço de localização em primeiro plano e Picture-in-Picture. Essa estrutura foi escolhida para manter o GPS e os avisos ativos ao minimizar a navegação; a PWA sozinha não oferece essa continuidade confiável.

**ID permanente confirmado pelo responsável:** `com.gpscaminhoneiroseguro`
Este identificador já está definido no Gradle e deve permanecer igual antes e depois do primeiro envio à Play Store.

O APK de teste é gerado pelo workflow [Android test APK no GitHub Actions](https://github.com/wian27/gps-caminhoneiro-seguro/actions/workflows/android-test.yml) e fica disponível por 14 dias em cada execução. O arquivo APK de depuração foi assinado automaticamente com a chave debug; serve para instalar e avaliar, não para publicar. O AAB de lançamento, a chave de upload e o teste de instalação em aparelho real continuam pendentes.

## Itens obrigatórios antes de solicitar publicação

### 1. Wrapper Android e assinatura

- [x] Confirmar o identificador permanente e criar o projeto Android inicial.
- [ ] Definir versão inicial e código de versão.
- [ ] Gerar e guardar a chave de upload em local seguro, fora do GitHub.
- [ ] Configurar Play App Signing e gerar o AAB de release.
- [x] Compilar o APK debug no GitHub Actions.
- [ ] Instalar e validar o WebView nativo, os links externos e o modo Picture-in-Picture em aparelho real.
- [ ] Para novos apps enviados após 31 de agosto de 2026, configurar target API 36 ou superior.

### 2. Dados, privacidade e localização

- [x] Disponibilizar política de privacidade com contato e link dentro do app.
- [x] Disponibilizar opção de exclusão dentro do app e por URL pública.
- [x] Publicar as regras atualizadas do Firestore.
- [ ] Confirmar que a exclusão remove os dados de uma conta de teste.
- [ ] Confirmar que a URL do Play Console para exclusão aponta para `excluir-conta.html`.
- [ ] Preencher a seção Segurança dos dados de acordo com o comportamento final de todos os SDKs.
- [x] Iniciar a estrutura de localização em primeiro plano, notificação persistente e Picture-in-Picture.
- [x] Compilar o APK debug para testes.
- [ ] Instalar em aparelhos reais e validar início/fim do serviço, permissão de localização e notificação persistente.
- [ ] Validar Picture-in-Picture ao usar o botão/gesto de início do Android, incluindo legibilidade do mapa, velocidade e instrução de rota em mais de um tamanho de tela.
- [ ] Confirmar que os avisos de radar e lombada do serviço Android correspondem aos dados ativos do app e respeitam distância, limite do caminhão e configuração de áudio.
- [ ] Declarar a localização e o serviço em primeiro plano no Play Console. A navegação é a função principal, mas o Google Play pode tratar o acesso contínuo com a tela minimizada como equivalente à localização em segundo plano e exigir formulário de declaração, justificativa, divulgação em destaque e vídeo demonstrativo.
- [ ] Rever a política de privacidade, o aviso destacado dentro do app e a ficha da loja após os testes da versão Android.
- [ ] Informar o uso de Firebase e de serviços OpenStreetMap/Nominatim, Valhalla (FOSSGIS), Google Maps para pesquisa externa e Overpass para autenticação, mapas, busca e cálculo de rotas.
- [ ] Confirmar com a equipe jurídica/privacidade se a retenção e o compartilhamento descritos na política correspondem à operação pretendida.

- [ ] Antes de ampliar o uso, configurar um servidor Valhalla dimensionado para o público, revisar a política de privacidade e testar rotas longas, acessos industriais e retornos com dados brasileiros.

### 3. Ficha da loja e declarações

- [ ] Nome, descrição curta e descrição completa em português.
- [ ] Ícone de listagem 512×512; o manifesto já referencia um ícone desse tamanho, mas ainda precisa ser conferido no Play Console.
- [ ] Imagem de destaque 1024×500.
- [ ] Capturas reais do app em celular, com interface atual e legível.
- [ ] Categoria, classificação indicativa, público-alvo e declaração de anúncios.
- [ ] Instruções de acesso para análise do Google; criar uma conta de demonstração se funções importantes exigirem login.
- [ ] Confirmar o nome público do desenvolvedor para que corresponda à política de privacidade.

### 4. Teste e lançamento

- [ ] Fazer teste funcional em Android real: permissão de localização aceita/negada, localização inicial, rota, alertas de radar e lombada, áudio, modo offline, login, avaliação de postos e exclusão da conta e das avaliações.
- [ ] Testar o app Android em versões compatíveis e resolver problemas do Play Pre-launch Report.
- [ ] Como a conta pessoal é recente, planejar teste fechado deste app com pelo menos 12 testadores inscritos continuamente por 14 dias e depois solicitar acesso à produção. O teste de outro app não substitui o teste deste app.
- [ ] Fazer o envio pelo Play Console e concluir as declarações da página “Conteúdo do app”.

## Rascunho para a seção “Segurança dos dados”

Conferir e adaptar no Play Console depois do teste do AAB:

- **Dados tratados:** e-mail/identificador de conta; localização precisa durante o uso; perfil do caminhão; histórico de viagens; conteúdo de relatos comunitários e localização do alerta; notas e comentários de avaliações de postos.
- **Finalidade:** autenticação, navegação, alertas próximos, sincronização de perfil/histórico e contribuição para alertas comunitários.
- **Compartilhamento:** coordenadas de busca/rota com serviços cartográficos; relatos comunitários e avaliações de postos ficam visíveis para outros usuários autenticados; avaliações não exibem e-mail.
- **Exclusão:** opção dentro do app e página web; perfil, viagens, avaliações, relatos e dados locais são removidos. Dados verificados de segurança viária podem permanecer sem o identificador do criador.
- **Anúncios e analytics:** não encontrei SDK de anúncios ou analytics no código web revisado; conferir novamente no AAB e em qualquer SDK adicionado antes do envio.

## Monetização futura (não ativa)

- Nesta versão, todos os recursos continuam gratuitos; não há cobrança, perfil empresarial ou publicação de promoções ativados.
- A área de postos mostra aos usuários que avaliações são grátis e que perfis empresariais/promoções estão planejados.
- Antes de cobrar por funcionalidades digitais na versão distribuída pela Play, revisar a política atual de pagamentos e a integração exigida. Assinaturas devem informar preço, renovação e cancelamento com clareza.

## Referências oficiais

- [Requisitos de nível da API de destino](https://support.google.com/googleplay/android-developer/answer/11926878)
- [Teste obrigatório para novas contas pessoais](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Política de dados do usuário, privacidade e exclusão](https://support.google.com/googleplay/android-developer/answer/10144311)
- [Picture-in-Picture no Android](https://developer.android.com/develop/ui/views/picture-in-picture)
- [Foreground services de localização](https://developer.android.com/about/versions/14/changes/fgs-types-required)
- [Política do Google Play para localização em segundo plano](https://support.google.com/googleplay/android-developer/answer/9799150)
- [Política de pagamentos do Google Play](https://support.google.com/googleplay/android-developer/answer/10281818)
- [Política de assinaturas](https://support.google.com/googleplay/android-developer/answer/9900533)
