# Comunidade do GPS Caminhoneiro Seguro

A comunidade exige que a pessoa esteja conectada e tenha permitido a localização. A tela consulta mensagens em tempo real por geohash; no modo de raio, usa 5, 15, 30 ou 50 km. No modo de rota, considera a faixa de 5 km em torno do trajeto e até 30 km à frente. Cada publicação arredonda latitude e longitude para três casas decimais (aproximadamente 100 m). Texto até 280 caracteres; áudio até 20 segundos e 240 KB. O áudio é guardado num documento separado e só é baixado quando alguém toca em “Ouvir áudio”.

Mensagens e áudios recebem o campo `expires_at` com vencimento em 24 horas. A tela deixa de exibi-los no horário de vencimento. Enquanto o app estiver aberto e conectado, usuários autenticados também removem lotes de documentos vencidos a cada 15 minutos. Para limpeza independente de usuários ativos, crie no Google Cloud Console duas políticas TTL, ambas usando o campo `expires_at`:

- grupo de coleções `road_community_messages`
- grupo de coleções `road_community_audio`

O TTL do Firestore é eventual: documentos vencidos podem continuar armazenados por até cerca de 24 horas adicionais. Se for necessário excluir no instante exato, será preciso um serviço agendado no servidor, que pode exigir ativação de faturamento.

Depois de publicar o código no `main`, publique as regras do Firestore com `firebase deploy --only firestore:rules --project gps-caminhoneiro-seguro`. A configuração deste repositório mantém as regras atuais e acrescenta as permissões restritas das duas coleções.
