# Ainda vou

Seus lugares pra conhecer, num mapa que mostra onde você está, com um botão que sorteia o próximo rolê.

**Endereço do app:** https://wendelvinnicius.github.io/ainda-vou/

- **O app** fica hospedado de graça no GitHub Pages (repositório `WendelVinnicius/ainda-vou`).
- **O mapa e a busca de lugares** são do Google Maps (projeto "ainda-vou" no Google Cloud). Se o Google falhar ou passar da trava de uso, o app troca sozinho pro mapa grátis do OpenStreetMap.
- **Seus lugares** ficam numa planilha do Google Sheets na sua conta, e **as fotos** numa pasta do seu Google Drive. O app só mexe nos arquivos que ele mesmo cria.
- **O login com Google** usa o mesmo projeto do Google Cloud.

## Custos (resumo)

- Você pagou **R$ 200 uma vez** (pré-pagamento). Esse valor fica como **saldo** na conta de faturamento ("Saldo total −R$ 200,00" = crédito seu). Não é mensalidade.
- O Google dá por mês, de graça: **10.000 aberturas de mapa** e **10.000 buscas**. O uso pessoal fica muito abaixo disso.
- **Trava do app:** cada aparelho abre no máximo **1.500 mapas** e faz **150 buscas** do Google por mês (dá pra ver em Ajustes ⚙). Passou disso, o app usa o mapa grátis até o mês virar. Os números ficam em `config.js`.
- **Alerta por e-mail:** orçamento "Ainda vou - alerta de gastos" de R$ 5/mês (avisa em R$ 2,50, R$ 4,50 e R$ 5). Se chegar e-mail desse alerta, fale com o Claude.
- **Avaliação de 90 dias:** termina por volta de **10/03/2027**. Antes disso, clique em **Fazer upgrade / Ativar conta completa** no Google Cloud (não cobra nada). Depois do upgrade, dá pra colocar também a trava oficial de cotas do Google (na avaliação o Google não deixa editar cotas).

---

## Primeira vez no celular

1. Abra **https://wendelvinnicius.github.io/ainda-vou/** no Chrome do celular.
2. Toque em **Entrar** (lá em cima) → escolha **wendelvinnicius@gmail.com** → **Continuar / Permitir**.
   - Se aparecer "O Google não verificou este app", toque em **Continuar**. É o seu próprio app (ele está em modo de teste e só a sua conta pode entrar).
3. Permita a **localização** quando o navegador pedir.
4. Instale como app: menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").

No notebook, é igual: abra o endereço no Chrome ou no Edge e use o ícone de instalar na barra de endereço.

Na primeira vez que você entrar, o app cria no seu Drive:
- a planilha **"Ainda vou – meus lugares"** (dá pra abrir e editar lá também; linhas que você digitar na planilha aparecem no app);
- a pasta **"Ainda vou – fotos"**.

---

## Como usar

- **Sortear um lugar:** botão amarelo. Sorteia entre os lugares que você ainda não foi. Em "Ajustar o sorteio" dá pra limitar por distância, tempo e quanto quer gastar. Se uma categoria estiver selecionada lá em cima, o sorteio fica só nela.
- **Adicionar:** botão **+**. Em "Buscar o lugar", digite o nome e escolha o resultado certo: endereço, cidade, categoria e posição no mapa vêm sozinhos.
  - A busca usa o Google (é só começar a digitar e escolher). Se a trava do mês tiver sido atingida, aparece a busca grátis com o botão **Buscar**.
  - Não achou? Abra o lugar no Google Maps → **Compartilhar** → copie o link e cole em **"Não achou na busca?"**. Se for um link curto (maps.app.goo.gl), segure o dedo no lugar no Google Maps e copie os números (ex.: -23.55, -46.69).
- **Perto de você:** com o app aberto e a localização ligada, ele avisa quando você estiver perto de um lugar salvo (a distância se ajusta em Ajustes ⚙).
- **Como chegar / Abrir no Google Maps:** dentro de cada lugar. Abrem o Google Maps de verdade pra rota.
- **Já fui:** abra o lugar → **Já fui!** → dê uma nota.
- **Login:** vale por 1 hora. Depois disso, o app continua mostrando seus lugares; pra salvar algo novo, ele pede pra entrar de novo (um toque).

---

## Como mudar o app depois

Peça ao Claude na conversa do projeto. Ele gera os arquivos novos; você sobe no GitHub em
**github.com/WendelVinnicius/ainda-vou → Add file → Upload files** (os arquivos com o mesmo nome são substituídos) e clica em **Commit changes**. Em 1 a 2 minutos o app atualiza. Seus lugares e fotos não são afetados, porque ficam na sua conta Google.

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| Erro "access_denied" ou "app em teste" ao entrar | Entre com **wendelvinnicius@gmail.com** — é a única conta liberada no modo de teste. |
| Erro `origin_mismatch` ao entrar | No Google Cloud (projeto Ainda vou → Google Auth Platform → Clientes), a origem tem que ser exatamente `https://wendelvinnicius.github.io`. |
| "O Google recusou o acesso" ao salvar | No Google Cloud, confira se a **Google Sheets API** e a **Google Drive API** estão ativadas. |
| O mapa não aparece | Confira a internet. O resto do app continua funcionando. |
| O mapa ficou com outra cara (OpenStreetMap) | É a reserva automática: ou a trava do mês foi atingida, ou o Google recusou a chave. Veja em Ajustes ⚙ o uso do mês. |
| Mudei um arquivo e nada mudou | Espere 2 minutos e recarregue (no celular, feche e abra o app). |

## Arquivos

| Arquivo | Pra que serve |
|---|---|
| `index.html` | A tela do app |
| `style.css` | Cores e layout |
| `app.js` | Toda a lógica (mapa, sorteio, cadastro, sincronização) |
| `config.js` | ID do login, chave do mapa, ID do mapa e a trava de uso |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | Fazem o app poder ser instalado e abrir rápido |
