# Ainda vou — como colocar no ar

Seus lugares pra conhecer, num mapa do Google que mostra onde você está, com um botão que sorteia o próximo rolê.

- **O app** fica hospedado de graça no GitHub Pages.
- **O mapa e a busca de lugares** são do Google Maps (grátis dentro da cota mensal).
- **Seus lugares** ficam numa planilha do Google Sheets na sua conta, e **as fotos** numa pasta do seu Google Drive. O app só mexe nos arquivos que ele mesmo cria.

Você faz isso uma vez só. Leva uns 40 minutos. Onde aparecer `SEUUSUARIO`, troque pelo seu nome de usuário do GitHub.

---

## Parte 1 — Colocar o app no ar (GitHub)

1. Crie uma conta em **github.com**, se ainda não tiver. Anote seu nome de usuário.
2. No canto de cima, clique em **+ → New repository**.
   - Nome: `ainda-vou`
   - Deixe **Public** (o GitHub Pages grátis precisa disso; seus lugares NÃO ficam aqui, só o programa).
   - Clique em **Create repository**.
3. Na página do repositório, clique em **uploading an existing file**.
   Arraste **todos os arquivos desta pasta** pra lá e clique em **Commit changes**.
4. Vá em **Settings → Pages**. Em *Build and deployment*:
   - Source: **Deploy from a branch**
   - Branch: **main** e **/(root)** → **Save**
5. Espere 1 a 2 minutos. Seu app vai estar em:
   **https://SEUUSUARIO.github.io/ainda-vou/**
   (Ele já abre, mas ainda sem mapa e sem salvar na nuvem. Isso vem na Parte 3.)

---

## Parte 2 — Preparar o Google (Google Cloud)

Entre em **console.cloud.google.com** com a sua conta Google.

### Passo 1 — Projeto
Clique no seletor de projetos (lá em cima) → **Novo projeto** → nome `Ainda vou` → **Criar**. Confira que ele ficou selecionado.

### Passo 2 — Faturamento e alerta de gastos
1. Menu → **Faturamento** → vincule uma conta de faturamento ao projeto (é aqui que entra o cartão).
2. Ainda em Faturamento → **Orçamentos e alertas** → **Criar orçamento**:
   valor **R$ 10**, alertas em 50%, 90% e 100%. Assim você recebe e-mail se algo fugir do normal.

> Uso pessoal fica muito abaixo das cotas grátis do Google (milhares de aberturas de mapa por mês).

### Passo 3 — Ativar as APIs
Menu → **APIs e serviços → Biblioteca**. Procure e clique em **Ativar** em cada uma:
- **Maps JavaScript API**
- **Places API (New)**
- **Google Sheets API**
- **Google Drive API**

### Passo 4 — Chave do mapa
1. Menu → **APIs e serviços → Credenciais → Criar credenciais → Chave de API**.
2. Clique na chave criada pra editar:
   - **Restrições de aplicativo → Sites** → adicione `https://SEUUSUARIO.github.io/*`
   - **Restrições de API → Restringir chave** → marque **Maps JavaScript API** e **Places API (New)**
   - **Salvar**
3. Copie a chave (começa com `AIza...`).

### Passo 5 — ID do mapa
Menu → **Google Maps Platform → Gerenciamento de mapas** (Map management) → **Criar ID do mapa**:
nome `Ainda vou`, tipo **JavaScript**, **Vetor** → **Salvar**. Copie o **ID do mapa**.

### Passo 6 — Login com Google (Google Auth Platform)
Menu → **APIs e serviços → Google Auth Platform** (ou "Tela de permissão OAuth"):
1. **Branding / Informações do app:** nome `Ainda vou`, seu e-mail de suporte e de contato. Não precisa de logo.
2. **Público (Audience):** tipo **Externo**. Em *Usuários de teste*, adicione **o seu e-mail**.
   Depois clique em **Publicar app** (fica "Em produção"). Como o app só pede acesso aos arquivos que ele mesmo cria, não precisa de verificação — e assim o login não expira toda semana.
3. **Acesso a dados (Data access):** **Adicionar ou remover escopos** → marque `.../auth/drive.file` → Salvar.
4. **Clientes (Clients) → Criar cliente:**
   - Tipo: **Aplicativo da Web**
   - Nome: `Ainda vou`
   - **Origens JavaScript autorizadas:** `https://SEUUSUARIO.github.io` (sem barra e sem `/ainda-vou` no final)
   - **Criar** → copie o **ID do cliente** (termina com `.apps.googleusercontent.com`).

### Passo 7 (opcional, segurança extra) — Teto por dia
Menu → **APIs e serviços → Maps JavaScript API → Cotas** → edite o limite de carregamentos de mapa por dia para **500**. Mesmo que algo dê errado, nunca passa disso.

---

## Parte 3 — Juntar tudo

1. No GitHub, abra o arquivo **config.js** → clique no lápis (**Edit**).
2. Cole as três informações no lugar certo:
   ```js
   MAPS_API_KEY: "AIza...sua chave...",
   OAUTH_CLIENT_ID: "123...apps.googleusercontent.com",
   MAP_ID: "seu ID do mapa"
   ```
3. **Commit changes**. Espere 1 a 2 minutos.
4. Abra **https://SEUUSUARIO.github.io/ainda-vou/** no celular:
   - Toque em **Entrar** → escolha sua conta → **Permitir**.
   - Se aparecer "O Google não verificou este app", toque em **Avançado → Acessar Ainda vou**. É o seu próprio app.
   - Permita a **localização** quando o navegador pedir.
5. Instale como app:
   - **Celular (Chrome):** menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
   - **Notebook (Chrome/Edge):** ícone de instalar na barra de endereço.

Na primeira vez que você entrar, o app cria no seu Drive:
- a planilha **"Ainda vou – meus lugares"** (dá pra abrir e editar lá também; linhas novas que você digitar na planilha aparecem no app);
- a pasta **"Ainda vou – fotos"**.

---

## Como usar

- **Sortear um lugar:** o botão amarelo. Sorteia entre os lugares que você ainda não foi. Em "Ajustar o sorteio" dá pra limitar por distância, tempo e quanto quer gastar. Se uma categoria estiver selecionada lá em cima, o sorteio fica só nela.
- **Adicionar:** botão **+**. Digite o nome em "Buscar no Google" e escolha o lugar: endereço e posição no mapa vêm sozinhos.
- **Perto de você:** com o app aberto e a localização ligada, ele avisa quando você estiver perto de um lugar salvo (a distância se ajusta em ⚙ Ajustes).
- **Já fui:** abra o lugar → **Já fui!** → dê uma nota.
- **Entrar:** o login do Google vale por 1 hora. Depois disso, o app continua mostrando seus lugares; pra salvar algo novo, ele pede pra entrar de novo (é só um toque).

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| "A chave do Google Maps foi recusada" | Confira o endereço em *Restrições de aplicativo* (Passo 4) e se as APIs do Passo 3 estão ativadas. Mudanças podem levar alguns minutos. |
| Erro `origin_mismatch` ao entrar | A origem no Passo 6.4 tem que ser exatamente `https://SEUUSUARIO.github.io`. |
| "O Google recusou o acesso" ao salvar | Ative a **Google Sheets API** e a **Google Drive API** (Passo 3). |
| A busca do Google não aparece no cadastro | Ative a **Places API (New)** e inclua ela na restrição da chave (Passo 4). |
| Mudei o config.js e nada mudou | Espere 2 minutos e recarregue a página (no celular, feche e abra o app). |

## Arquivos

| Arquivo | Pra que serve |
|---|---|
| `index.html` | A tela do app |
| `style.css` | Cores e layout |
| `app.js` | Toda a lógica (mapa, sorteio, cadastro, sincronização) |
| `config.js` | **Suas chaves** — o único arquivo que você edita |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | Fazem o app poder ser instalado e abrir rápido |
