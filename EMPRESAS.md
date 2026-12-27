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

## Lote Mato Grosso — 26/12/2026

Incluídas as fichas de consulta `gps-052` a `gps-081`: 10 fazendas, 10 armazéns/unidades de armazenagem e 10 indústrias, em 19 municípios de MT. O catálogo passa de 51 a 81 fichas (14 a 44 em MT). As fontes oficiais das empresas e da Conab constam em cada registro. Para os armazéns AMAGGI, a classificação foi cruzada com a [apresentação institucional, p. 50](https://ri.amaggi.com.br/Download.aspx?Arquivo=F0HyXAbaVL4T6g04tJUrmA%3D%3D#page=50). As duas aquisições da C.Vale em Wypych e Novo Horizonte ainda exigem confirmação da operação. As referências rodoviárias não são coordenadas nem validação de acesso. Nenhuma entrada foi publicada como destino; o master deve verificar a portaria, a operação e possíveis cadastros manuais existentes antes da aprovação.

## Pré-perfil de contato (Mato Grosso)

O módulo `js/pre-perfis.js` exibe telefone, WhatsApp e e-mail nas fichas de empresa, nos popups de estabelecimentos e postos ANP e nos detalhes dos postos próprios. O arquivo offline `dados/pre-perfis-locais.json` é independente dos catálogos geográficos e associa contatos pelo ID estável da unidade. Cada canal tem tipo explícito, rótulo, fonte HTTPS e data de consulta documental. As fichas em branco exibem “Não confirmado”; não converter um telefone em WhatsApp por inferência. Não publicar contatos pessoais de representantes, e-mails de imprensa, números conflitantes ou dados sem fonte. A consulta documental não garante que o canal esteja atendendo nem confirma a portaria.

Lote inicial: 23 fichas de contato com dados documentados (16 empresas e 7 postos ANP, sendo dois Rodobras com os três canais). Nos demais pontos, os campos ficam disponíveis para preenchimento em lotes posteriores. A manutenção é feita no catálogo versionado; conta empresarial, edição online dos contatos, reivindicação de unidade e moderação ainda não foram ativadas. O pré-perfil não concede propriedade, não altera coordenadas, regras de rota, avaliações ou classificação do local. Não vinculamos um contato de posto ANP ao cadastro manual pela proximidade, porque podem ser estabelecimentos distintos.

**Permissões pendentes:** a regra de criação de `truck_gate_suggestions` permanece inalterada. As fichas `gps-052` a `gps-081` ficam disponíveis para consulta e contatos, com envio de indicação bloqueado na interface até a autorização, verificação no emulador e implantação específica da regra de produção. Não contornar a regra pela interface. O fluxo dos IDs anteriores continua inalterado.
