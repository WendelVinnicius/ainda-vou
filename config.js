// ============================================================
//  Ainda vou — configurações (projeto "ainda-vou" no Google Cloud)
//
//  OAUTH_CLIENT_ID : login com Google (planilha e fotos no seu Drive)
//  MAPS_API_KEY    : mapa e busca do Google. Essa chave só funciona
//                    no endereço wendelvinnicius.github.io, então não
//                    tem problema ela aparecer aqui.
//  MAP_ID          : estilo do mapa (ID criado no Google Cloud)
//
//  Trava de uso (por mês, em cada aparelho). Passou do limite,
//  o app troca sozinho pro mapa grátis (OpenStreetMap) até o mês
//  virar. A cota grátis do Google é 10.000 por mês, então esses
//  números deixam bastante folga.
// ============================================================
window.AINDAVOU_CONFIG = {
  OAUTH_CLIENT_ID: "657575864741-ifi4qfepibkeomele69r4noi7p8qd4tf.apps.googleusercontent.com",
  MAPS_API_KEY: "AIzaSyDTV3hLcmZQUEdRkCEdwGrVu8vxZFUDheg",
  MAP_ID: "c7669e56f0ac62cb23d8c22f",
  LIMITE_MAPAS_MES: 1500,
  LIMITE_BUSCAS_MES: 150
};
