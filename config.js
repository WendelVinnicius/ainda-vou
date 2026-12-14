// ============================================================
//  Ainda vou — configurações (projeto "ainda-vou" no Google Cloud)
//
//  OAUTH_CLIENT_ID : login com Google (planilha e fotos no seu Drive)
//  MAPS_API_KEY    : mapa, busca, horários e rotas do Google. Essa chave
//                    só funciona no endereço wendelvinnicius.github.io,
//                    então não tem problema ela aparecer aqui.
//  MAP_ID          : estilo do mapa (sem lojas e outros pontos do Google)
//
//  Trava de uso (por mês, em cada aparelho). Passou do limite, o app usa
//  a alternativa grátis até o mês virar. As cotas grátis do Google são
//  maiores que isso, então sobra bastante folga:
//    mapas 10.000 · rotas com trânsito 5.000 · horários e buscas 1.000
//    · buscas de ideias 1.000 (por mês, somando todos os aparelhos)
//
//  IA do "O que tem lá" (Gemini, plano grátis): a chave NÃO fica aqui,
//  fica na aba "Ajustes" da sua planilha. LIMITE_IA_DIA é a trava por
//  dia em cada aparelho (o Google dá 500 por dia no plano grátis).
// ============================================================
window.AINDAVOU_CONFIG = {
  OAUTH_CLIENT_ID: "657575864741-ifi4qfepibkeomele69r4noi7p8qd4tf.apps.googleusercontent.com",
  MAPS_API_KEY: "AIzaSyDTV3hLcmZQUEdRkCEdwGrVu8vxZFUDheg",
  MAP_ID: "c7669e56f0ac62cb23d8c22f",
  LIMITE_MAPAS_MES: 1500,
  LIMITE_BUSCAS_MES: 120,
  LIMITE_DETALHES_MES: 120,
  LIMITE_ROTAS_MES: 300,
  LIMITE_DESCOBRIR_MES: 40,
  LIMITE_IA_DIA: 40,
  GEMINI_MODELO: "gemini-flash-lite-latest"
};
