# Recursos gratuitos, Premium e postos empresariais

**Estado atual:** preparação de produto. Nenhuma cobrança está ativa; todos os recursos existentes permanecem gratuitos.

## Princípio de planos

O GPS precisa financiar manutenção de dados e desenvolvimento sem tirar dos motoristas o acesso às funções básicas de segurança. A proposta é manter o núcleo gratuito e vender conveniência avançada para caminhoneiros e divulgação/gestão para empresas.

### Grátis no lançamento

- Mapa, localização atual e busca básica de destino.
- Cálculo de rota básica e navegação.
- Alertas essenciais de radares, limites para caminhões, lombadas/quebra-molas e restrições rodoviárias.
- Consulta básica de postos cadastrados e avaliações de motoristas.
- Contribuições comunitárias de segurança.

**Regra de produto:** alertas críticos de segurança e a consulta/avaliação básica dos postos não devem ficar atrás de uma assinatura de motorista.

### Candidatos a Premium para motoristas

| Prioridade | Recurso em avaliação | Por que pode justificar um plano |
| --- | --- | --- |
| 1 | Mapas offline de regiões ampliadas, com atualização e gestão de downloads | Exige armazenamento, distribuição de dados e manutenção frequente. A navegação básica online continua gratuita. |
| 2 | Histórico de viagens estendido, filtros, relatórios e exportação | Traz conveniência profissional e exige manter mais dados na nuvem. |
| 3 | Gestão de vários caminhões ou uma pequena frota | Tem valor para quem alterna veículos ou gerencia uma equipe; perfil básico de um caminhão continua gratuito. |
| 4 | Preferências avançadas de alertas e relatórios de viagem | Permite personalizar horários, categorias e resumos; avisos essenciais continuam disponíveis. |
| 5 | Planejamento avançado com alternativas e parâmetros adicionais de carreta | Pode exigir processamento/dados adicionais; origem-destino e rota básica continuam grátis. |

Esses itens são candidatos, não promessas de lançamento. Antes de ativar um preço, medir custos de infraestrutura, uso real, impacto para o motorista e suporte necessário. Não anunciar recurso como Premium enquanto ele não existir e funcionar.

## Receita empresarial para postos

A frente com melhor separação do usuário motorista é uma assinatura empresarial à parte. A primeira versão publicada apenas mostra postos cadastrados pela administração e avaliações gratuitas. O cadastro de postos verificados já está disponível no painel administrativo; isso não cria um perfil comercial.

### Produto empresarial futuro

- Conta empresarial com verificação do vínculo do responsável com o estabelecimento.
- Um perfil pode administrar um ou mais postos autorizados.
- Dados geridos pelo estabelecimento: horário, serviços e estrutura para caminhões.
- Promoções com período de validade, região e condições visíveis.
- Relatório de visualizações e interações, sem expor dados pessoais dos motoristas.
- Status da assinatura e acesso administrado no servidor.
- Promoções patrocinadas sempre identificadas como publicidade; não alteram nota, avaliações nem posição orgânica.

### Regras de confiança

- A nota dos motoristas não pode ser comprada nem alterada pelo dono do posto.
- Uma conta autenticada pode manter uma avaliação por posto, editar a própria nota e apagar a avaliação ao excluir a conta.
- Comentários precisam de ferramenta de denúncia/moderação e política contra dados pessoais, spam e conteúdo ofensivo antes de abrir a publicação empresarial em escala.
- O perfil pago não pode ocultar avaliações negativas legítimas.
- Explicar preço, período de cobrança, renovação e cancelamento antes de qualquer assinatura.

## Modelo técnico futuro

Não ativar coleções de empresas, promoções ou entitlements antes da etapa de cobrança. Quando chegar a hora, uma arquitetura separada pode usar:

- `fuel_business_profiles`: empresa, responsável, postos vinculados e status de verificação.
- `fuel_station_promotions`: conteúdo, período ativo, estado de moderação e posto anunciante.
- `billing_subscriptions`: produto, período, estado e referência do provedor; nunca armazenar número de cartão.
- Entitlements calculados/verificados no backend, nunca confiados apenas ao JavaScript do aparelho.

Para a versão Android distribuída pela Play Store, funcionalidades digitais pagas e assinaturas precisam seguir a política vigente de pagamentos do Google Play, salvo exceção ou programa aplicável. Verificar o enquadramento antes de implementar a cobrança. Uma assinatura empresarial B2B não deve ser encaminhada para checkout externo dentro do app sem essa análise.

## Fases propostas

1. **Base grátis:** cadastro administrativo de postos verificados, consulta no mapa, avaliações e exclusão de avaliações junto com a conta.
2. **Confiança e cobertura:** ampliar a base, moderar avaliações, corrigir postos duplicados e validar dados com usuários.
3. **Perfis empresariais:** criar reivindicação e verificação do posto, ferramentas de perfil e promoções.
4. **Receita empresarial:** testar assinatura recorrente com benefícios contínuos e transparência de preço/renovação/cancelamento.
5. **Premium motorista:** decidir apenas depois de observar custos e uso, sem retirar o núcleo gratuito de segurança.

## Critérios de sucesso antes de cobrar

- Dados de postos têm boa cobertura e atualização para as regiões mais usadas.
- As avaliações e denúncias têm fluxo de moderação e exclusão.
- Custos reais de Firebase, mapas, armazenamento e atendimento são conhecidos.
- Cada benefício pago funciona continuamente, tem escopo claro e pode ser cancelado com facilidade.
- Nenhuma cobrança é ativada sem política de privacidade, termos, tela de planos e revisão Play Console atualizados.

## Referências oficiais

- [Política de pagamentos do Google Play](https://support.google.com/googleplay/android-developer/answer/10281818)
- [Regras de transparência e cancelamento de assinaturas](https://support.google.com/googleplay/android-developer/answer/9900533)
