# Ainda vou

Seus lugares pra conhecer, num mapa que mostra onde você está, com sugestão do que fazer hoje, roteiros de um ou mais dias e avisos no celular.

**Endereço do app:** https://wendelvinnicius.github.io/ainda-vou/

- **O app** fica hospedado de graça no GitHub Pages (repositório `WendelVinnicius/ainda-vou`).
- **Mapa, busca, horários e rotas** vêm do Google Maps (projeto "ainda-vou" no Google Cloud). O mapa mostra só os seus lugares: lojas e outros pontos do Google ficam escondidos. Se o Google falhar ou passar da trava de uso, o app troca sozinho pro mapa grátis do OpenStreetMap.
- **Previsão do tempo:** Open-Meteo (grátis, sem chave), com as nuvens hora a hora. O **meteograma do CPTEC/INPE** aparece como a imagem oficial, carregada direto do site do CPTEC.
- **Seus dados:** uma planilha do Google Sheets na sua conta ("Ainda vou – meus lugares", com as abas **Lugares**, **Roteiros**, **Shows** e **Ajustes**) e as fotos numa pasta do seu Google Drive ("Ainda vou – fotos"). O app só mexe nos arquivos que ele mesmo cria.
- **"O que tem lá" escrito pela IA:** Gemini, do Google, no plano grátis (sem faturamento). A chave fica na aba **Ajustes** da planilha, e não no código do app, que é público.

---

## O que tem no app

| Parte | Pra que serve |
|---|---|
| **Mapa** | Seus lugares com emoji e cor da categoria. Toque num lugar pra ver o resumo e o botão **Ir até lá**. |
| **Ir até lá** | Mostra a rota dentro do app, de carro (com o trânsito de agora), a pé ou de transporte público (com linha, horário e passo a passo). Pra navegar com voz, toque em **Navegar no Google Maps**. |
| **Lugares** | Mosaico de cards: na frente, só a foto e o nome. Um toque vira o card e mostra se está aberto, a descrição, onde fica e o botão **Ver detalhes** (e o ♥ pra favoritar). O **♥** redondo em cima do **+** mostra só os favoritos. Categoria, abertos agora e eventos com data ficam em **Filtros**. No alto: busca, os destaques do dia (eventos acabando, lugares pertinho, show de hoje ou de amanhã) e o botão **Descobrir**. |
| **Previsão do tempo** | Toque na temperatura lá em cima, ou em **Previsão do tempo aqui** num lugar. Mostra as próximas horas, como vai estar o céu (nuvens baixas, médias e altas, hora a hora) e os próximos 10 dias. O botão **Meteograma do CPTEC** abre o gráfico oficial da cidade, com zoom. |
| **O que fazer hoje** | Sugere um lugar da sua lista pensando na previsão do tempo, no horário de funcionamento, em com quem você vai, no tempo que você tem e na distância. O card mostra a foto e o nome; um toque vira e mostra o porquê da sugestão, a descrição, o horário de hoje e o endereço. |
| **Roteiros** | Vários lugares num passeio de um ou mais dias, na ordem 1, 2, 3. O app mostra o caminho no mapa, o tempo entre as paradas, avisa se algum lugar estará fechado no dia, mostra a previsão e as nuvens no horário das paradas (e o meteograma do CPTEC, se o dia estiver a até 6 dias) e tem a lista do que levar. Dá pra **Compartilhar** (um story com as paradas e as fotos, ou texto com a rota) e **Pôr na agenda**. |
| **Shows** | Os ingressos que você comprou. Os próximos ficam "acesos", com a contagem de dias, o link do ingresso, **Como chegar** e **Pôr na agenda**. Depois que o show passa, ele fica "apagado" na parte **Já fui**, e dá pra dar nota. O app avisa no dia e na véspera. |
| **Mandar pra alguém** | No detalhe de um lugar: monta um card com a foto de capa, o nome, o bairro, a descrição e o horário de hoje, pronto pra enviar. |
| **Descobrir** | Ideias de lugares novos perto de você, com nota e horário do Google. O botão **Pedir ideias ao Claude** abre o Claude com um pedido pronto, montado a partir dos seus lugares. |

### Como os lugares são organizados

- **Categorias (o que é):** Restaurantes, Cafés e doces, Bares e noite, Cultura, Compras e livrarias, Natureza, Passeios e Viagens.
- **Combina com:** com quem (sozinho, a dois, em galera) e clima (dia de sol, dia de chuva).
- **O que tem lá:** ao escolher o lugar na busca do Google, a IA escreve sozinha (dá pra mudar o texto ou tocar em **Escrever de novo**). Em **Ajustes ⚙**, um botão escreve de uma vez a descrição dos lugares que estão vazios.
- **Evento com data:** ligue **Tem data pra acabar?** e preencha "Começa em" e "Termina em". O app avisa quando estiver acabando.
- **Fotos:** a primeira é a capa. Arraste pela alça ⠿ pra mudar a ordem, toque numa foto pra ajustar o enquadramento (vale pra todos os formatos de card) ou cole uma imagem com Ctrl+V.
- **Ranking:** nos lugares em que você já foi, filtre por "Já fui" e ordene por "Melhor nota".

### Informação confiável

- Horário, nota, telefone, site e se o lugar continua aberto vêm do Google. O app confere de novo quando a informação tem mais de uma semana (aparece "Conferido no Google em…").
- Lugares que o Google marca como fechados de vez aparecem com aviso e saem das sugestões.
- Eventos que já acabaram saem das sugestões sozinhos.

---

## Primeira vez no celular

1. Abra **https://wendelvinnicius.github.io/ainda-vou/** no Chrome do celular.
2. Toque em **Entrar** (lá em cima), escolha **wendelvinnicius@gmail.com** e toque em **Continuar / Permitir**.
   - Se aparecer "O Google não verificou este app", toque em **Continuar**. É o seu próprio app, em modo de teste, e só a sua conta pode entrar.
3. Permita a **localização** quando o navegador pedir.
4. Instale como app: menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
5. Pra receber avisos: **Ajustes ⚙ → Ligar avisos no celular**.

No notebook é igual: abra o endereço no Chrome ou no Edge e use o ícone de instalar na barra de endereço.

### Como os avisos funcionam

- **Perto de um lugar:** com o app aberto e a localização ligada, o aviso chega na hora.
- **Resumo do dia** (eventos acabando, roteiro de hoje e de amanhã com a previsão): com o app instalado, o Android manda quando ele achar melhor, então pode não ser todo dia.
- **Lembrete com hora marcada:** use **Pôr na agenda** (roteiros) ou **Lembrar no Google Agenda** (eventos). Aí quem avisa é o Google Agenda, no horário certo.

---

## Custos

- Você pagou **R$ 200 uma vez** (pré-pagamento). Esse valor fica como **saldo** na conta de faturamento. Não é mensalidade.
- O Google dá por mês, de graça: 10.000 aberturas de mapa, 5.000 rotas com trânsito, 1.000 consultas de horário e busca e 1.000 buscas de ideias.
- **Trava do app (por mês, em cada aparelho):** 1.500 mapas, 120 buscas de lugar, 120 conferências de horário, 300 rotas e 40 buscas de ideias. Dá pra ver o uso em **Ajustes ⚙**. Passou disso, o app usa a alternativa grátis até o mês virar. Os números ficam em `config.js`.
- **Alerta por e-mail:** orçamento "Ainda vou - alerta de gastos" de R$ 5/mês (avisa em R$ 2,50, R$ 4,50 e R$ 5).
- **Previsão do tempo (Open-Meteo)**, **meteograma do CPTEC** e **Pedir ideias ao Claude** não usam o Google e não custam nada.
- **IA do "O que tem lá" (Gemini):** fica no "Default Gemini Project", no plano grátis e **sem faturamento**, então não tem como cobrar. O Google dá até 500 textos por dia, e o app ainda trava em 40 por dia em cada aparelho. No plano grátis, o Google pode usar o que é enviado (o nome, o tipo e o endereço do lugar) pra melhorar os produtos dele. A IA não usa a busca do Google ao vivo: as regras do Google não deixam guardar textos feitos com ela.
- **Avaliação de 90 dias:** termina por volta de **10/03/2027**. Antes disso, clique em **Fazer upgrade / Ativar conta completa** no Google Cloud (não cobra nada). Depois do upgrade, dá pra colocar também a trava oficial de cotas do Google.

---

## Como mudar o app depois

Peça ao Claude na conversa do projeto. Ele gera os arquivos novos e você sobe no GitHub em
**github.com/WendelVinnicius/ainda-vou → Add file → Upload files** (os arquivos com o mesmo nome são substituídos) e clica em **Commit changes**. Em 1 a 2 minutos o app atualiza. Seus lugares, roteiros e fotos não são afetados, porque ficam na sua conta Google.

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| Erro "access_denied" ou "app em teste" ao entrar | Entre com **wendelvinnicius@gmail.com**, que é a única conta liberada no modo de teste. |
| Erro `origin_mismatch` ao entrar | No Google Cloud (projeto ainda-vou → Google Auth Platform → Clientes), a origem tem que ser exatamente `https://wendelvinnicius.github.io`. |
| "O Google recusou o acesso" ao salvar | No Google Cloud, confira se a **Google Sheets API** e a **Google Drive API** estão ativadas. |
| A rota não aparece | Confira se a **Routes API** está ativada no Google Cloud e se a localização está liberada. |
| O mapa ficou com outra cara (OpenStreetMap) | É a reserva automática: ou a trava do mês foi atingida, ou o Google recusou a chave. Veja o uso do mês em Ajustes ⚙. |
| O meteograma não abre | O site do CPTEC às vezes fica fora do ar. Tente mais tarde ou use o link **Abrir o site do CPTEC**. |
| Não chegam avisos | Ajustes ⚙ → Ligar avisos. No Android, confira se as notificações do app "Ainda vou" estão permitidas. |
| Mudei um arquivo e nada mudou | Espere 2 minutos e recarregue (no celular, feche e abra o app). |

## Arquivos

| Arquivo | Pra que serve |
|---|---|
| `index.html` | A tela do app |
| `style.css` | Cores, letras e layout |
| `app.js` | Toda a lógica (mapa, rotas, roteiros, sugestões, avisos, sincronização) |
| `config.js` | ID do login, chave do mapa, ID do mapa e a trava de uso |
| `sw.js` | Faz o app abrir rápido, funcionar sem internet e mandar o resumo diário de avisos |
| `manifest.webmanifest`, `icon-*.png` | Fazem o app poder ser instalado |
