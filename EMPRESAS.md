# Empresas e portarias

No menu, abra **Empresas e portarias**. A primeira abertura requer rede para instalar o cache. A ficha de uma empresa sem portaria serve apenas para consulta. Nem o endereço administrativo nem o centro do município viram destino. O mapa de indicação e o envio exigem conexão para funcionamento completo.

Com o veículo estacionado, entre na conta, abra a unidade e indique a entrada pelo GPS ou por toque no mapa. Confira o ponto vermelho antes de enviar. A fila privada truck_gate_suggestions guarda o identificador da conta, o alvo, a localização escolhida e a hora do envio. Há uma sugestão pendente por conta e alvo. A equipe administrativa pode consultar até 30 por vez. O master confere o acesso com a empresa, compara a entrada anterior em azul e publica ou descarta. Não aprove uma entrada pela imagem do mapa sozinha. A decisão remove a indicação. A publicação grava um truck_gate em road_restrictions na mesma transação. Para uma nova portaria, verifique antes se já existe um cadastro manual da unidade.

## Manutenção

O catálogo leve dados/empresas.json é distribuído com a aplicação. Mantenha identificadores estáveis e uma fonte por unidade. Nunca reutilize um identificador. Amplie os IDs permitidos na regra truck_gate_suggestions ao incluir unidades, teste no emulador e publique apenas essa mudança após conferir a versão ativa. As regras de produção e do repositório já divergiam antes desta alteração. Incremente CACHE_NAME em service-worker.js a cada atualização do catálogo. O módulo js/empresas.js controla a consulta e a revisão. O gancho da busca fica em fontes/js/busca-de-destino.js. Rode node montar.cjs após editar as fontes.

## Fazendas, armazéns e usinas

Na web ou Android, use **+ Ponto** ou mantenha o dedo sobre a entrada no mapa. Escolha Fazenda, Armazém / Silo ou Usina. Confirme a entrada de caminhões, nome, município e UF. A categoria fica em facility_type (farm, warehouse ou mill) e no início da descrição. O tipo truck_gate mantém a busca e a edição das portarias compatíveis com as versões anteriores. Para um local ainda sem entrada confirmada, use o catálogo de consulta.

## Receber um destino do Maps

Com o caminhão parado, use **Compartilhar** no Maps ou na mensagem recebida. Escolha GPS Seguro no Android. Alguns aparelhos abrem links diretamente no Maps. Nesse caso, compartilhe o alfinete a partir dele. Links curtos precisam de conexão e só funcionam quando o redirecionamento do Google identifica a posição. Se não houver coordenadas explícitas, compartilhe o alfinete ou as coordenadas. Na web, abra **Importar localização do Maps** no menu e cole o link completo ou as coordenadas.

Confira o ponto antes de planejar. O compartilhamento não autentica a entrada e não importa o trajeto do Google, o trânsito ou as paradas. No Android, confirmar inicia um novo planejamento com origem no GPS. Na web, a origem e as paradas são preservadas. O roteador usa o perfil do caminhão. Nenhuma entrada é publicada a partir de um link recebido.
