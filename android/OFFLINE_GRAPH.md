# Pacote experimental de navegação offline, schema 2

Somente para simulação e validação técnica, não para dirigir. Não inclui dados rodoviários reais.
Cada pacote contém source (origem documental), schema=2, nodes (id, lat, lon), edges (id, from, to, meters, maxHeightM, maxWidthM, maxWeightT, truckVerified, paved, maxAxles, unrestrictedHours).
Cada trecho é dirigido e reto, de 2 a 1000 m, com comprimento coerente com coordenadas (tolerância 5%). Curvas devem ser subdivididas. Só trechos com acesso comprovado, limites explícitos e sem restrições horárias podem entrar no cálculo. Importação não certifica autenticidade: não distribuir pacotes não revisados.
Acompanhamento usa GNSS recente, rumo e velocidade; ambiguidades suspendem instruções. Recálculo após três posições distintas na mesma via fora da rota. Voz de teste em 5 km, 2 km, 1 km, 500 m e 200 m, conforme disponibilidade de geometria. Tela deve ficar aberta. Não substitui sinalização. Faltam mapas regionais, download, instruções de rotatórias/saídas, validação de campo e integração com serviço em segundo plano.

O mapa nativo desenha segmentos importados mesmo sem internet, como camada experimental separada; não exibe a rota ativa nem um mapa completo.
