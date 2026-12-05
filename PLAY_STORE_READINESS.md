# Preparação para publicação — GPS Caminhoneiro Seguro

**Revisão:** 5 de dezembro de 2026  
**Estado:** preparação em andamento; ainda não há pacote Android AAB pronto para enviar.

## O que já está na versão web

- O app está configurado como PWA, com manifesto, ícones de 192×192 e 512×512 e service worker.
- A tela de navegação mostra a velocidade recebida pelo GPS, oferece avisos de radares/lombadas por voz e bip e agora permite ativar notificações do sistema durante a navegação. As notificações web dependem da página continuar executando; elas não garantem rastreamento com o app minimizado ou encerrado.
- A área “Postos” mostra marcadores verificados e permite avaliações de 1 a 5 estrelas por usuário autenticado. A administração cadastra somente a existência e a localização do posto; dados empresariais e promoções serão cadastrados pelo próprio responsável em etapa futura.
- A conta agora tem links dentro do app para a [Política de Privacidade](./politica-privacidade.html) e a [página de exclusão de conta](./excluir-conta.html).
- A página externa de exclusão autentica o usuário, apaga perfil, histórico de viagens, avaliações de postos e relatos comunitários, remove os dados locais deste app e exclui a conta Firebase. Registros de segurança viária cadastrados por administrador podem permanecer sem o identificador do criador.
- As regras do Firestore foram publicadas no projeto em 5 de dezembro de 2026. Elas permitem exclusão do próprio perfil administrativo não principal, validam relatos de radar com limite informado e limitam cadastro de postos à localização; avaliações ficam vinculadas ao usuário autenticado.
- As páginas de privacidade e exclusão estão incluídas no cache do PWA. A política usa o contato informado: wsdevtech@gmail.com.

## Bloqueio técnico para enviar à Play Store

O repositório contém a PWA, mas não contém um projeto Android, um Android App Bundle (.aab), arquivo de assinatura ou Digital Asset Links. Para a Play Store, a rota prevista é empacotar o site como uma Trusted Web Activity (TWA), por exemplo com Bubblewrap, e gerar um AAB assinado. O Chrome exige que o domínio e o app Android sejam associados por Digital Asset Links.

**Identificador de pacote recomendado, ainda sujeito à confirmação e disponibilidade:**  
`com.wian27.gpscaminhoneiroseguro`

O identificador do pacote fica vinculado ao app após a primeira publicação. Não gerar o wrapper definitivo nem enviar o AAB antes de confirmar esse nome.

Também falta obter a impressão digital SHA-256 do certificado de assinatura do app para publicar em `/.well-known/assetlinks.json`. Não colocar chave privada ou keystore no repositório.

## Itens obrigatórios antes de solicitar publicação

### 1. Wrapper Android e assinatura

- [ ] Confirmar o identificador de pacote acima ou informar outro.
- [ ] Criar o projeto TWA/Bubblewrap usando o manifesto PWA publicado.
- [ ] Definir versão inicial e código de versão.
- [ ] Gerar e guardar a chave de upload em local seguro, fora do GitHub.
- [ ] Configurar Play App Signing e gerar o AAB de release.
- [ ] Publicar `assetlinks.json` com o pacote correto e SHA-256 do certificado de assinatura usado pela Play.
- [ ] Confirmar que a TWA abre o domínio oficial sem barra do navegador e que links externos abrem corretamente.
- [ ] Para novos apps enviados após 31 de agosto de 2026, configurar target API 36 ou superior.

### 2. Dados, privacidade e localização

- [x] Disponibilizar política de privacidade com contato e link dentro do app.
- [x] Disponibilizar opção de exclusão dentro do app e por URL pública.
- [x] Publicar as regras atualizadas do Firestore.
- [ ] Confirmar que a exclusão remove os dados de uma conta de teste.
- [ ] Confirmar que a URL do Play Console para exclusão aponta para `excluir-conta.html`.
- [ ] Preencher a seção Segurança dos dados de acordo com o comportamento final de todos os SDKs.
- [ ] Declarar localização precisa em primeiro plano, necessária para mapa, navegação e avisos; o código web atual não solicita permissão Android de localização em segundo plano.
- [ ] Implementar a versão Android nativa com serviço de localização em primeiro plano iniciado pelo usuário ao iniciar a viagem, notificação persistente de navegação e controles de pausa/encerramento. Fazer a localização continuar após minimizar a tela exige revisão de permissões e divulgação: o Google Play pode tratar esse uso como localização em segundo plano e pedir formulário de declaração, justificativa e vídeo demonstrativo.
- [ ] Implementar o modo de janela pequena usando Picture-in-Picture para navegação, caso aprovado nos testes de UX. Evitar pedir `SYSTEM_ALERT_WINDOW` como solução padrão: é uma permissão especial e exige justificativa forte; manter uma alternativa se o usuário não conceder.
- [ ] Ligar o serviço Android nativo ao app web para enviar posição, velocidade e alertas para a interface reduzida e a notificação persistente. A PWA atual sozinha não mantém o GPS ativo quando o navegador a suspende.
- [ ] Rever a política de privacidade, o aviso destacado dentro do app e a ficha Play Store para explicar localização durante navegação minimizada antes de solicitar essa permissão.
- [ ] Informar o uso de Firebase e de serviços OpenStreetMap/Nominatim, OSRM e Overpass para autenticação, mapas, busca e cálculo de rotas.
- [ ] Confirmar com a equipe jurídica/privacidade se a retenção e o compartilhamento descritos na política correspondem à operação pretendida.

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
- [ ] Testar a TWA em versões Android compatíveis e resolver problemas do Play Pre-launch Report.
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
- [Atividades confiáveis na Web (TWA)](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start/)
- [Associação Digital Asset Links](https://developer.chrome.com/docs/android/trusted-web-activity/android-for-web-devs/)
- [Política de pagamentos do Google Play](https://support.google.com/googleplay/android-developer/answer/10281818)
- [Política de assinaturas](https://support.google.com/googleplay/android-developer/answer/9900533)
