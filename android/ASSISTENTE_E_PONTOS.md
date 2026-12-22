# Assistente de pontos e administração no Android 1.10.0

O piloto usa o mesmo projeto Firebase da web. Configure o cliente do Android e entre com a mesma conta. Faça os testes em ambiente autorizado com dados de teste e veículo parado.

## Cadastrar pelo mapa

1. Em tela cheia, toque em **+ Ponto** com ou sem rota ativa. Entre na conta se o app solicitar. O cadastro permanente depende de confirmação online da função de administrador ou Master em `admin_users/{uid}`. As demais contas podem enviar um relato temporário.
2. Toque em **+ Ponto → Usar posição GPS atual** ou toque e segure no local desejado e selecione **Cadastrar ponto**. O GPS exige uma leitura de até cinco segundos com precisão de até 20 m.
3. Selecione o tipo e confira latitude, longitude, município e UF. O toque longo usa o local selecionado no mapa. Para o cadastro manual pela posição atual, o app guarda a leitura válida ao tocar em **+ Ponto**. Se ela faltar, tenta obter a posição ao escolher **Usar posição GPS atual**. O aparelho consulta a malha municipal simplificada do IBGE de 2024, disponível offline. Confira a cidade, especialmente perto de divisas. Se a consulta falhar, preencha os campos manualmente. Para trechos, informe também as coordenadas do fim. O formulário atende os 19 tipos rodoviários da web. Para horários de balanças, vigências específicas, trechos com geometria detalhada, postos de combustível ou alterações em registros existentes, use a administração web.
4. Toque em **Revisar**. Só confirme **Publicar** se tiver verificado a informação. A transação online confere novamente a função e grava o cadastro e a auditoria juntos. Confira o resultado em **Gerenciamento e auditoria**. Filtros, zoom, cache e limites dos catálogos podem afetar quando o marcador aparece em outros aparelhos.

Os pontos são públicos em `road_restrictions`, `road_clearances` ou `road_segments`. A auditoria usa `admin_audit_logs` com identificador, nome e e-mail da conta. Usuários sem permissão administrativa continuam com **Relatar condição na via** e publicação temporária em `gps_road_reports`.

Em radares, confira o sentido e o limite para carretas. A sugestão automática usa o limite para pesados de um único radar oficial a até 8 m, sem outro radar oficial a até 50 m. Sem identificação segura, informe o limite da placa. A malha usada pelo app pode ser gerada com [municipios_ibge.py](tools/municipios_ibge.py).

## Excluir um radar como Master

Segure o ícone, confira qual radar foi selecionado e toque em **Excluir ponto**. A conta Master precisa estar confirmada online. Para um cadastro manual, a operação exclui o documento em `road_restrictions`. Para uma fonte importada, a operação grava uma correção em `catalog_point_overrides`. A fonte oficial permanece intacta. A auditoria acompanha a alteração na mesma transação. Após a confirmação, o marcador sai do mapa e a próxima leitura do GPS atualiza os alertas.

Se aparecer **Falha ao excluir**, confira o código. Com **PERMISSION_DENIED**, verifique o acesso Master e as regras publicadas da coleção e de `admin_audit_logs`. Com **UNAVAILABLE**, atualize o mapa após recuperar a conexão. Não confunda a possibilidade de excluir postos com acesso às correções dos radares importados.

## Falar ou digitar

Ao tocar no microfone do mapa, em **+ Ponto → Cadastrar por voz**, em **Ouvir** ou em **Falar**, o assistente guarda a posição disponível naquele instante. A posição é mantida durante o reconhecimento da fala. Para alterar o ponto, inicie uma nova gravação. Se houver direção de movimento confiável, confira a sugestão de sentido do radar. Em “radar, 100 para carros e 80 para carreta”, o rascunho usa 80 km/h.

- Para ditar diretamente, toque no microfone do mapa ou em **+ Ponto → Cadastrar por voz** e diga “Radar de 80 para carreta na BR-163, km 72”. O app solicita a pausa da música do celular durante a escuta. Se o reconhecimento local não estiver disponível, decida se quer usar o ditado do Android, que pode enviar o áudio ao provedor e consumir dados móveis.
- Para chamar o assistente pelo nome ou digitar, abra **Menu → Assistente de pontos**. Escolha um nome por conta no aparelho. **Salvar nome** guarda a preferência. Para usar o teclado, digite um pedido e toque em **Enviar**.
- Com reconhecimento local disponível no Android 12 ou superior, toque em **Ouvir** e permita o microfone. Diga “OK Estrada, cadastrar um radar de sessenta” ou “OK Estrada, cadastrar viaduto de 4,30 metros”. Substitua Estrada pelo nome escolhido. Também dá para dizer apenas “OK Estrada” e fazer o pedido em seguida. Uma conta comum pode pedir “OK Estrada, relatar buraco”.
- A escuta é opcional, dura até dois minutos e termina ao sair do mapa, ao reconhecer o pedido ou ao tocar em **Parar**. Disponibilidade e idioma dependem do aparelho e do pacote de reconhecimento local. Se o aparelho não oferecer escuta local, o botão **Falar** abre o ditado do sistema para um pedido. Esse serviço pode processar áudio pela internet.
- Por padrão, o app interpreta comandos em português com regras locais. O assistente não grava arquivos de áudio nem publica por voz. Uma frase desconhecida, negativa ou ambígua pode exigir nova tentativa. Confira sempre tipo, coordenadas e números.
- Se o GPS detectar movimento durante o pedido, o rascunho fica na memória por até dois minutos, com o ponto original. Revise com o veículo parado. Sair do mapa descarta o rascunho pendente.

## Interpretar um pedido com o Gemini

A opção **Interpretar este pedido com Gemini** vem desmarcada a cada abertura. Marque antes de tocar em **Enviar**, **Ouvir** ou **Falar**. É preciso entrar na conta, ter uma posição GPS válida e acesso à internet. Ao tocar em **Cancelar** durante a consulta, o app descarta o resultado. Isso não desfaz uma transmissão que já ocorreu.

- Com uma conta comum, experimente “OK Estrada, tem uma carreta quebrada no acostamento”. Confira se o app sugere o relato de veículo parado.
- Com acesso administrativo, experimente “OK Estrada, tem um lugar que conserta pneus, Pneus Sul, na BR-277 km 40 em São José PR”. Confira se o formulário sugere uma borracharia com os dados da frase. Feche sem publicar esse exemplo.
- O Gemini sugere uma categoria. O formulário administrativo pode aproveitar nome, rodovia, km, município e UF quando citados literalmente no pedido. O app usa o GPS do aparelho para o ponto. Os campos de velocidade e altura só são preenchidos pelas regras locais. Confirme tudo no local, especialmente números, sentido da via e posição.
- O modelo não tem ferramentas para gravar, gerenciar contas ou calcular rotas. O app verifica a categoria e as permissões. Uma sugestão pode estar errada. Se a resposta for recusada, inconsistente ou indefinida, refaça o pedido. Em caso de falha do serviço ou espera acima de 12 segundos, o app avisa e tenta interpretar o pedido localmente. A publicação continua exigindo conexão.

### Privacidade

Com a opção marcada, o app envia ao Google o texto digitado ou transcrito, inclusive os locais descritos na frase. O app remove a chamada “OK” com o nome quando reconhecida. Ele não inclui no pedido ao modelo o áudio, as coordenadas do GPS, a conta, o perfil do caminhão ou o histórico de viagem. O SDK do Firebase usa credenciais técnicas de autenticação e verificação do aplicativo.

Evite informações pessoais, placas, telefones e coordenadas. O filtro local reconhece alguns formatos, mas pode deixar outros passarem. Conforme a modalidade contratada, o Google pode usar conteúdo de serviços gratuitos para melhorar produtos. Consulte os [termos da API Gemini](https://ai.google.dev/gemini-api/terms). Para dispensar o envio ao Gemini, deixe a opção desmarcada. Se o aparelho só oferecer ditado online, use o teclado para evitar esse serviço de voz.

### Ativar no projeto Firebase

Um responsável com acesso ao projeto pode configurar o [Firebase AI Logic](https://console.firebase.google.com/project/gps-caminhoneiro-seguro/ailogic) ou executar os comandos na raiz do repositório.

```sh
npx -y firebase-tools@latest login
npx -y firebase-tools@latest init ailogic --project gps-caminhoneiro-seguro
```

1. Confirme o projeto existente, a **Gemini Developer API** e a disponibilidade de `gemini-3.5-flash-lite`. Confira cotas, faturamento e condições de uso antes de distribuir o piloto. Mantenha a chave da API Gemini no serviço gerenciado.
2. Confira o cliente `com.gpscaminhoneiroseguro.nativepreview` com ID `1:425939961210:android:03209951151787640e82c3`. A compilação conectada usa o `android/app/google-services.json` desse cliente fornecido separadamente. Preserve o segredo já usado no fluxo do piloto. Não inclua chaves ou tokens no repositório.
3. Registre o certificado SHA-256 do piloto no [App Check com Play Integrity](https://firebase.google.com/docs/app-check/android/play-integrity-provider). Confira os critérios para distribuição fora da Play Store. Valide as métricas com o piloto assinado antes de exigir App Check para o Firebase AI Logic. Verifique o impacto nos demais clientes do projeto antes de mudar a aplicação das regras.
4. Somente para desenvolvimento local, sem a chave de assinatura do piloto, a opção Gradle `-PlocalAiDebug=true` em debug permite o [provedor de depuração](https://firebase.google.com/docs/app-check/android/debug-provider). Registre o token de teste em ambiente controlado e mantenha-o privado. O piloto assinado e a versão release usam Play Integrity.
5. Verifique em um aparelho autorizado se aparece **Sugestão do Gemini** ao fazer o primeiro pedido de exemplo. Cancele sem publicar. Desligue a rede e repita com “Relatar buraco” para verificar o aviso do modo local. Os testes unitários usam respostas simuladas e não verificam a ativação do serviço.

## Abrir a administração web

Use **Menu → Administração web** ou o atalho em **Gerenciamento e auditoria**. O Android abre o site oficial com `?action=admin` sem repassar senha ou token. Entre na conta correta no navegador. A abertura automática do painel exige que a versão web desta branch esteja publicada. Na versão anterior, abra **Administração** após o login.

## Validação antes de distribuir

Teste a revogação de acesso, a troca de conta, a falha de rede, o cancelamento da publicação, o microfone negado, a saída para segundo plano, a expiração da escuta e o comando com ruído de cabine. Compare o cadastro e a auditoria na web e no Android. Não use pontos fictícios em produção.


## Gerenciar marcadores no Android 1.9.7

Com o veículo parado e a conta Master confirmada pela internet, toque e segure um marcador permanente. Se houver vários no mesmo local, escolha pelo nome, descrição e posição. Use **Editar ponto → Revisar → Salvar** ou **Excluir ponto → Excluir**. A edição de pontos importados preserva a fonte e registra uma correção no catálogo compartilhado. A exclusão de um registro próprio do sistema é permanente. A operação e a auditoria são gravadas juntas após conferir a função e a versão do documento.

No mapa vazio permanecem as ações de cadastro e relato. A edição não abrange relatos temporários de outros motoristas, a posição GPS nem os marcadores do itinerário.

## Conferir uma publicação

O cadastro administrativo em **+ Ponto** só é confirmado depois da transação online de gravação do ponto e da auditoria. Guarde o código exibido e use **Ver no mapa** com o veículo parado para ajustar a camada, o filtro de UF e o zoom. Durante a navegação, o mapa continua acompanhando a viagem e filtra os radares pelo sentido. **Relatar condição na via** continua sendo temporário.

Com o mapa visível, o aplicativo acompanha as consultas públicas de pontos, viadutos, trechos e correções do Firestore. Em **Camadas e filtros**, confira o estado da consulta, a UF e as categorias. Os símbolos aparecem ao aproximar o mapa. Os postos verificados são consultados por região. Para uma nova leitura, use **Atualizar catálogos**. Se o aparelho estiver sem internet, os dados salvos podem estar incompletos.
