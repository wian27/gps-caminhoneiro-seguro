# Mapas offline — fase 1 experimental

- O mapa principal Leaflet e o roteamento OSRM não foram alterados.
- A central experimental abre um pacote PMTiles vetorial Protomaps v4 por vez, importado manualmente, com MapLibre GL JS 5.11.0 e PMTiles 4.3.0. Não solicita tiles públicos OSM em massa.
- Fonte externa para avaliação: https://github.com/Murkiriel/carcara/releases/latest. Dados ODbL, atribuição visível. Verificar integridade e disponibilidade antes de redistribuir.
- A primeira preparação requer internet; arquivos são copiados para OPFS, que pode sofrer limites ou limpeza pelo sistema. Testar Android WebView real, falta de espaço, interrupção de importação, mapa após reinício e modo avião.
- Próxima fase: catálogo próprio com SHA-256, downloads retomáveis e múltiplas UFs, camada integrada à navegação com alertas, Valhalla nativo e grafo brasileiro, busca offline, atualização Wi-Fi, testes de restrições de caminhões. Não confundir mapa visual com grafo roteável.
- Jornada na Estrada não foi integrada nesta ramificação.
