# Recursos gratuitos, Premium e postos empresariais

**Estado atual:** preparação de produto. Não há cobrança ativa; os recursos disponíveis permanecem gratuitos.

## Princípio dos planos

O GPS precisa financiar a manutenção dos dados sem retirar dos motoristas o acesso às funções essenciais de segurança. A proposta é manter o núcleo do motorista grátis e, no futuro, cobrar por conveniências avançadas e por ferramentas empresariais que ajudem postos a divulgar e administrar seus perfis.

### Grátis no lançamento

- Mapa, localização atual, busca básica de destino, cálculo de rota e navegação.
- Alertas essenciais de radares, limites para caminhões, lombadas/quebra-molas e restrições rodoviárias.
- Visualização do marcador básico dos postos e avaliação dos postos por motoristas conectados.
- Contribuições comunitárias de segurança.

**Regra de produto:** alertas críticos de segurança, consulta básica de postos e avaliações não devem ficar atrás de uma assinatura de motorista.

### Candidatos a Premium para motoristas

| Prioridade | Recurso em avaliação | Por que pode justificar um plano |
| --- | --- | --- |
| 1 | Mapas offline de regiões ampliadas, com atualização e gestão de downloads | Exige armazenamento, distribuição de dados e manutenção frequente. A navegação básica online continua gratuita. |
| 2 | Histórico de viagens estendido, filtros, relatórios e exportação | Traz conveniência profissional e exige manter mais dados na nuvem. |
| 3 | Gestão de vários caminhões ou uma pequena frota | Tem valor para quem alterna veículos ou gerencia uma equipe; o perfil básico de um caminhão continua gratuito. |
| 4 | Preferências avançadas de alertas e relatórios de viagem | Permite personalizar categorias e resumos; os avisos essenciais continuam disponíveis. |
| 5 | Planejamento avançado com alternativas e parâmetros adicionais de carreta | Pode exigir processamento e dados adicionais; a busca de rota básica continua grátis. |

São candidatos, não promessas. Antes de ativar preço, medir custo de infraestrutura, uso real, impacto para o motorista e suporte. Não anunciar recurso como Premium enquanto ele não existir e funcionar.

## Postos: dados administrados por papéis separados

### O que a administração faz hoje

A administração marca apenas a existência do posto e suas coordenadas no mapa. Esse cadastro não recolhe nome comercial, pagamentos, serviços, pernoite ou promoções. O motorista pode ver o marcador e avaliar aquele local.

### O que o dono do posto poderá fazer no perfil empresarial

Em uma etapa futura, o próprio empresário poderá criar uma conta empresarial e reivindicar um marcador já existente. Para impedir que alguém assuma o posto de outra pessoa, a reivindicação precisa passar por verificação administrativa antes de o perfil detalhado ficar público.

Depois da aprovação, o responsável poderá cadastrar ou atualizar:

- Nome público, bandeira, endereço/referência, horário e meios de contato do estabelecimento.
- **Formas de pagamento aceitas:** dinheiro, Pix, cartão de débito, cartão de crédito e cartões de frota. A lista de cartões de frota deverá ser selecionável e revisada antes do lançamento.
- **Pernoite:** se caminhões podem pernoitar; se é obrigatório abastecer; e, quando houver exigência, o mínimo de litros.
- **Estacionamento:** número aproximado de caminhões/carreta que cabem. A tela deve deixar claro que é uma estimativa, não uma garantia de vaga.
- Estrutura para motorista, como banheiro, chuveiro, restaurante e segurança, se o posto oferecer esses serviços.
- **Promoções:** título, descrição, datas de início e fim, condições e postos/filiais participantes.

O perfil e as promoções só devem aparecer como conteúdo empresarial após a verificação do responsável. Alterações relevantes podem exigir nova moderação. O empresário poderá administrar um ou mais estabelecimentos vinculados à sua conta.

### Receita empresarial futura

A primeira receita a avaliar é uma assinatura empresarial para gestão contínua do perfil, publicação de promoções, administração de filiais e estatísticas de visualização. Isso separa a receita do acesso básico dos caminhoneiros.

- As avaliações ficam separadas do perfil empresarial. O dono não altera notas nem remove avaliações legítimas.
- Promoções pagas são identificadas como patrocinadas e não mudam as notas dos motoristas.
- O perfil pode ser básico sem destaque; a assinatura paga ferramentas empresariais e divulgação claramente identificada.
- A assinatura ainda não existe e não há cobrança nesta versão.

## Confiança e avaliações

- Uma conta conectada pode manter uma avaliação por posto, editar a própria nota e apagar a avaliação ao excluir a conta.
- Comentários de até 300 caracteres são públicos para usuários autenticados, sem exibir o e-mail do autor.
- Antes de abrir em escala, é necessário oferecer denúncia e moderação contra spam, informações pessoais e conteúdo ofensivo.
- Dados de pagamento e capacidade de estacionamento são declarações do estabelecimento, exibidas como informação fornecida pelo posto; não são garantia do app.

## Modelo técnico futuro

A primeira fase usa `fuel_stations` somente para coordenadas e existência verificada do posto, com avaliações separadas em `fuel_station_reviews`. Não criar coleções de empresa, promoção ou cobrança antes de ativar a fase empresarial.

Quando chegar a hora, separar as responsabilidades:

- `fuel_business_profiles`: responsável, dados públicos, formas de pagamento, serviços, pernoite, litros mínimos, capacidade aproximada e estado da verificação.
- `fuel_business_station_links`: postos que a conta empresarial está autorizada a administrar.
- `fuel_station_promotions`: conteúdo, datas, condições, posto anunciante e estado de moderação.
- `billing_subscriptions`: produto, período, estado e referência do provedor; nunca armazenar número de cartão.
- Permissões e benefícios pagos conferidos no backend, nunca confiados apenas ao JavaScript do aparelho.

Para a versão Android distribuída pela Play Store, funcionalidades digitais pagas e assinaturas precisam seguir a política vigente de pagamentos do Google Play, salvo exceção ou programa aplicável. Verificar o enquadramento antes de implementar cobrança dentro do app. Uma assinatura empresarial também precisa de avaliação específica de enquadramento e cobrança.

## Fases propostas

1. **Base grátis:** administração marca somente os pontos; motoristas consultam e avaliam; avaliações são excluídas junto com a conta.
2. **Confiança e cobertura:** ampliar a base, moderar avaliações, corrigir duplicidades e validar localizações.
3. **Perfil empresarial:** empresário solicita vínculo de um marcador, passa por verificação e preenche dados e condições do posto.
4. **Promoções e receita:** ferramentas de promoção, filiais e métricas; testar assinatura com benefícios contínuos e termos claros.
5. **Premium motorista:** decidir após observar custos e uso, preservando o núcleo gratuito de segurança.

## Critérios antes de cobrar

- Boa cobertura e atualização de postos nas regiões mais usadas.
- Verificação empresarial, avaliações e denúncias com fluxos de moderação e exclusão.
- Custos reais de Firebase, mapas, armazenamento e suporte conhecidos.
- Benefícios pagos contínuos, com preço, renovação e cancelamento transparentes.
- Política de privacidade, termos e declarações do Play Console atualizados antes de ativar cobrança.

## Referências oficiais

- [Política de pagamentos do Google Play](https://support.google.com/googleplay/android-developer/answer/10281818)
- [Regras de transparência e cancelamento de assinaturas](https://support.google.com/googleplay/android-developer/answer/9900533)

## Pré-perfil público de contato (26/12/2026)

A consulta gratuita agora pode exibir um pré-perfil documental com telefone, WhatsApp explicitamente publicado e e-mail comercial, mantidos em catálogo próprio pelo ID do ponto e com fonte e data de consulta. Isso também vale para outros estabelecimentos. Não exige conta, não equivale ao perfil empresarial reivindicado e não cria cobrança nem autorização para empresários editarem o cadastro. Campos sem confirmação continuam pendentes. As atualizações de contato desta primeira fase são versionadas no repositório, independentemente da sincronização ANP.
