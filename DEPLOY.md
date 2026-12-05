# Colocando o Dominó no ar (grátis)

```
Jogador ──► Cloudflare Pages (site, grátis, sem dormir)
              │  WebSocket (wss://)
              ▼
          Render — Web Service grátis (servidor Colyseus)
```

- **Front (site):** Cloudflare Pages. Grátis e não dorme.
- **Servidor do jogo:** Render, no plano Free.
  - Aceita WebSocket.
  - Dorme depois de 15 minutos sem ninguém jogando. O primeiro jogador depois disso espera cerca de 1 minuto para ele acordar, e o site mostra um aviso.
  - Para começar e validar a ideia, isso basta. Se o jogo pegar, troque para o plano pago (Starter, a partir de US$ 7/mês) e ele não dorme mais.
- **Por que não o Railway agora:** hoje ele só tem um teste com US$ 5 de crédito e depois cobra. Quando for pagar, ele também serve: os comandos são os mesmos.

---

## 0. Rodar tudo no seu PC (antes de publicar)

```bash
npm install
npm run dev:server   # servidor em ws://localhost:2567
npm run dev:web      # site em http://localhost:5173
```

Abra o site em duas abas (ou uma aba anônima) para testar sala privada e pública.

## 1. Subir o código para o GitHub

1. Crie um repositório (pode ser privado) em github.com → **New repository** → `domino`.
2. Na pasta do projeto:

```bash
git init
git add .
git commit -m "Dominó online"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/domino.git
git push -u origin main
```

O `.gitignore` já deixa de fora `node_modules`, `dist` e `.env`.

## 2. Servidor no Render

1. Entre em render.com com a conta do GitHub.
2. Clique em **New → Web Service** e escolha o repositório `domino`.
3. Preencha:

| Campo | Valor |
|---|---|
| Language | Node |
| Branch | main |
| Root Directory | *(deixe vazio)* |
| Build Command | `npm install` |
| Start Command | `npm run start:server` |
| Instance Type | **Free** |

4. Em **Environment → Environment Variables**, adicione `DATABASE_URL` com o mesmo valor que está em `apps/server/.env`. É o banco Neon, que guarda jogadores, moedas, loja e ranking. Sem essa variável o jogo funciona, mas não salva progresso.
5. Clique em **Deploy**. No fim aparece uma URL como `https://domino-xxxx.onrender.com`.
6. Para testar, abra essa URL no navegador. Deve aparecer **"Servidor do Dominó online ✔"**.

> O Render define a porta pela variável `PORT`, e o servidor já lê essa variável.

## 3. Site na Cloudflare Pages

1. Em dash.cloudflare.com, vá em **Workers & Pages → Create → Pages → Connect to Git** e escolha o `domino`.
2. Preencha:

| Campo | Valor |
|---|---|
| Framework preset | None |
| Build command | `npm run build:web` |
| Build output directory | `apps/web/dist` |

3. Em **Environment variables**, adicione:
   - `VITE_SERVER_URL` = `wss://domino-xxxx.onrender.com` (a URL do Render trocando `https` por **`wss`**)
   - `NODE_VERSION` = `20`
4. Clique em **Save and Deploy**. O site fica em `https://domino-xxx.pages.dev`.

> Se mudar a URL do servidor, altere a variável e faça **Retry deployment**, porque o endereço é gravado no site na hora do build.

## 4. Testar

- Abra o site e clique em **Criar sala**. Mande o link para alguém (ou abra numa aba anônima) e jogue.
- Clique em **Procurar mesa**. Em 15 segundos os bots completam a mesa.

## Atualizações

Tudo que você enviar com `git push` para a `main` é publicado sozinho nos dois serviços.

## Quando crescer

- Trocar o Render para o plano Starter (não dorme) ou levar o servidor para o Railway Hobby.
- Domínio próprio (ex.: `dominobrasil.online`) apontando para a Cloudflare.
- Com muitas salas ao mesmo tempo, o Colyseus pode rodar em vários servidores com Redis. Isso só será necessário com centenas de jogadores simultâneos.

## Banco de dados (Neon)

- O projeto `domino` fica no Neon, região São Paulo. As tabelas já foram criadas; o esquema está em `apps/server/schema.sql`.
- A senha do banco fica só em `apps/server/.env`, que **não vai para o GitHub** (está no `.gitignore`). No Render, ela entra como variável de ambiente.
- Se a senha vazar, gere outra no painel do Neon (Roles → Reset password) e atualize o `.env` e o Render.

## Anúncios (Google AdSense + H5 Games Ads)

O jogo já está pronto para anúncios. Tudo fica desligado até você preencher as variáveis abaixo na **Cloudflare Pages → Settings → Environment variables** e fazer um novo deploy.

| Variável | O que é |
|---|---|
| `VITE_SITE_URL` | Endereço público do site, sem barra no final (ex.: `https://dominobrasil.online`). Gera sitemap e links canônicos. |
| `VITE_CONTACT_EMAIL` | E-mail que aparece em Privacidade e Termos. **Obrigatório antes de pedir o AdSense.** |
| `VITE_OWNER_NAME` | Responsável pelo site (padrão: Jordão). |
| `VITE_ADSENSE_CLIENT` | Seu código de editor, `ca-pub-...`. Também gera o `ads.txt` sozinho. |
| `VITE_AD_SLOT_BANNER` / `_BOX` / `_SIDE` | IDs dos blocos de anúncio criados no AdSense (lobby, entre rodadas e lateral). |
| `VITE_ADS_TEST` | `1` liga o modo de teste do H5 Games Ads. Deixe vazio em produção. |

### Passo a passo para aprovação
1. Publique o site com `VITE_SITE_URL` e `VITE_CONTACT_EMAIL` preenchidos. O ideal é usar um **domínio próprio**, porque o AdSense costuma recusar subdomínios como `pages.dev`.
2. Em adsense.google.com, adicione o site, coloque o `ca-pub-...` em `VITE_ADSENSE_CLIENT` e publique de novo. Isso coloca o código e o `ads.txt` no ar.
3. Envie o site para revisão. As páginas **Regras**, **Privacidade** e **Termos** são o conteúdo que o Google analisa.
4. Depois de aprovado, crie 3 blocos de anúncio "Display" (banner, quadrado e vertical) e preencha os `VITE_AD_SLOT_*`.
5. Para o anúncio **entre rodadas** e o **bônus de moedas (recompensado)**, peça a entrada no programa **H5 Games Ads** pelo formulário do AdSense. Até lá o bônus continua com a espera de 5 segundos.
6. Em **AdSense → Privacidade e mensagens**, ative a mensagem de consentimento do Google para visitantes da Europa/Reino Unido. O aviso do próprio jogo cobre a LGPD no Brasil.

### Onde os anúncios aparecem
- **Lobby:** banner no topo.
- **Fim de rodada e de partida:** bloco no resumo e anúncio de tela cheia ao clicar em "Próxima rodada" ou "Voltar ao menu". O Google limita a no máximo 1 a cada 2 minutos.
- **PC:** bloco lateral abaixo do chat.
- **Loja:** anúncio recompensado opcional (+20 moedas, até 5 por dia).
- **Nunca durante a jogada.**

## Login com Google (opcional para o jogador)

O apelido é obrigatório; o login com Google é opcional e serve para o jogador não perder o progresso ao trocar de aparelho. O botão só aparece quando o servidor tem um `GOOGLE_CLIENT_ID`.

1. Acesse console.cloud.google.com e crie um projeto (ex.: "Domino Online").
2. Vá em **APIs e serviços → Tela de consentimento OAuth**:
   - Tipo **Externo**, nome "Dominó Online", seu e-mail de suporte.
   - Domínio autorizado: o seu domínio (ex.: `dominobrasil.online`).
   - Links da Política de Privacidade e dos Termos: `https://dominobrasil.online/privacidade.html` e `/termos.html`.
   - Escopos: só os básicos (`openid`, `email`, `profile`).
   - Publique o app (status **Em produção**). Como ele só usa escopos básicos, não precisa de verificação demorada.
3. Vá em **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**.
   - **Origens JavaScript autorizadas**: `https://dominobrasil.online`, `https://domino-xxx.pages.dev` (se usar) e `http://localhost:5173` (para testar no PC).
   - Não precisa preencher "URIs de redirecionamento".
4. Copie o **ID do cliente** (termina em `.apps.googleusercontent.com`) e coloque:
   - no Render, como variável `GOOGLE_CLIENT_ID`;
   - no PC, em `apps/server/.env`: `GOOGLE_CLIENT_ID=...`
5. Reinicie o servidor. No log deve aparecer **"Login com Google: ativo"**, e o botão "Fazer login com o Google" aparece no menu e no perfil.

Como funciona:
- **Primeiro login:** a conta automática do aparelho, com moedas e ranking, passa a ser a conta Google.
- **Outro aparelho com o mesmo Google:** o aparelho passa a usar essa conta.
- **Sair:** o navegador volta a ter uma conta automática nova; o progresso continua guardado na conta Google.
- **Dados guardados:** só o identificador do Google (nada de e-mail ou foto).

O banco já tem a tabela `player_tokens`, criada no Neon. Para outros bancos, o esquema completo está em `apps/server/schema.sql`.
