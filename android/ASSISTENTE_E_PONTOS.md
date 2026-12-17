# Assistente de pontos e administração no Android 1.6.0

O piloto usa o mesmo projeto Firebase da web. Configure o cliente do Android e entre com a mesma conta. Faça os testes em ambiente autorizado com dados de teste e veículo parado.

## Cadastrar pelo mapa

1. Aguarde a confirmação online da função em `admin_users/{uid}`. O botão **+ Ponto** aparece para master e administrador, inclusive no modo de navegação.
2. Toque em **+ Ponto → Usar posição GPS atual** ou toque e segure no local desejado e selecione **Cadastrar ponto**. O GPS exige uma leitura de até cinco segundos com precisão de até 20 m.
3. Selecione o tipo, confira coordenadas e complete os dados. Para trechos, informe também as coordenadas do fim. O formulário atende os 19 tipos rodoviários da web. Para horários de balanças, vigências específicas, trechos com geometria detalhada, postos de combustível ou alterações em registros existentes, use a administração web.
4. Toque em **Revisar**. Só confirme **Publicar** se tiver verificado a informação. A transação online confere novamente a função e grava o cadastro e a auditoria juntos. Confira o resultado em **Gerenciamento e auditoria**. Filtros, zoom, cache e limites dos catálogos podem afetar quando o marcador aparece em outros aparelhos.

Os pontos são públicos em `road_restrictions`, `road_clearances` ou `road_segments`. A auditoria usa `admin_audit_logs` com identificador, nome e e-mail da conta. Usuários sem permissão administrativa continuam com **Relatar condição na via** e publicação temporária em `gps_road_reports`.

## Falar ou digitar

- Abra o microfone ou **Menu → Assistente de pontos**. Escolha um nome por conta no aparelho. **Salvar nome** guarda a preferência. Para usar o teclado, digite um pedido e toque em **Enviar**.
- Com reconhecimento local disponível no Android 12 ou superior, toque em **Ouvir** e permita o microfone. Diga “OK Estrada, cadastrar um radar de sessenta” ou “OK Estrada, cadastrar viaduto de 4,30 metros”. Substitua Estrada pelo nome escolhido. Também dá para dizer apenas “OK Estrada” e fazer o pedido em seguida. Uma conta comum pode pedir “OK Estrada, relatar buraco”.
- A escuta é opcional, dura até dois minutos e termina ao sair do mapa, ao reconhecer o pedido ou ao tocar em **Parar**. Disponibilidade e idioma dependem do aparelho e do pacote de reconhecimento local. Se o aparelho não oferecer escuta local, o botão **Falar** abre o ditado do sistema para um pedido. Esse serviço pode processar áudio pela internet.
- O piloto interpreta comandos em português com regras locais e o reconhecedor do Android. Não usa IA generativa, não grava arquivos de áudio do assistente e não publica por voz. Uma frase desconhecida, negativa ou ambígua pode exigir nova tentativa. Confira sempre tipo, coordenadas e números.
- Se o GPS detectar movimento durante o pedido, o rascunho fica na memória por até dois minutos, com o ponto original. Revise com o veículo parado. Sair do mapa descarta o rascunho pendente.

## Abrir a administração web

Use **Menu → Administração web** ou o atalho em **Gerenciamento e auditoria**. O Android abre o site oficial com `?action=admin` sem repassar senha ou token. Entre na conta correta no navegador. A abertura automática do painel exige que a versão web desta branch esteja publicada. Na versão anterior, abra **Administração** após o login.

## Validação antes de distribuir

Teste a revogação de acesso, a troca de conta, a falha de rede, o cancelamento da publicação, o microfone negado, a saída para segundo plano, a expiração da escuta e o comando com ruído de cabine. Compare o cadastro e a auditoria na web e no Android. Não use pontos fictícios em produção.
