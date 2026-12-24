# Padrão de desenvolvimento — GPS Caminhoneiro Seguro

## Organização
Separar HTML, CSS e JavaScript. Organizar módulos por responsabilidade e funcionalidade. Manter código interno, configurações e segredos fora da pasta pública.

## Documentação obrigatória das funções
Documentar cada função nomeada ou exportada, método e callback com lógica relevante em português, preferencialmente com JSDoc. Para callbacks triviais, um comentário de contexto no bloco é suficiente.
- Descrever a finalidade e as regras de negócio.
- Identificar parâmetros, retorno e possíveis erros.
- Indicar efeitos colaterais, alterações no banco, permissões e dependências quando relevantes.
- Usar @param, @returns e @throws conforme o contrato real.
- Explicar decisões não óbvias; evitar comentários que apenas repetem o código.
- Atualizar a documentação junto com alterações de comportamento.
- Nunca incluir senhas, tokens, dados pessoais ou segredos nos comentários.

## Exemplo
```js
/**
 * Calcula o percentual arrecadado de uma campanha.
 * @param {number} arrecadado - Valor arrecadado em centavos.
 * @param {number} meta - Meta em centavos, maior que zero.
 * @returns {number} Percentual arrecadado.
 * @throws {RangeError} Se a meta não for positiva.
 */
function calcularProgresso(arrecadado, meta) {
  if (meta <= 0) throw new RangeError('Meta inválida');
  return arrecadado / meta * 100;
}
```

## Manutenção
Preservar os contratos existentes durante refatorações. Documentar progressivamente funções antigas, conferindo seu comportamento real antes de escrever comentários. Executar testes antes da publicação. Não declarar funcionalidades concluídas sem validação.
