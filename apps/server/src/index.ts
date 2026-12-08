import { existsSync, readFileSync } from 'node:fs';

// Lê o .env local (no Render as variáveis vêm do painel). Precisa rodar antes dos outros imports.
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { Server, WebSocketTransport } = await import('colyseus');
const express = (await import('express')).default;
const { DominoRoom, presence } = await import('./DominoRoom');
const players = await import('./players');

const port = Number(process.env.PORT) || 2567;

const server = new Server({
  transport: new WebSocketTransport({ pingInterval: 10_000 }),
  greet: false,
  express: (app) => {
    app.use('/api', (req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
      next();
    });
    app.use('/api', express.json({ limit: '4kb' }));

    // respostas de erro sempre no mesmo formato
    const wrap = (fn: (req: any) => Promise<unknown>) => async (req: any, res: any) => {
      try { res.json(await fn(req)); } catch (e) {
        const code = (e as Error).message;
        res.status(code === 'db-off' ? 503 : 400).json({ error: code });
      }
    };

    app.get('/', (_req, res) => { res.type('text').send('Servidor do Dominó online ✔'); });
    app.get('/api/online', (_req, res) => { res.json({ online: presence.online, db: players.dbEnabled }); });
    app.post('/api/me', wrap((req) => players.login(req.body?.token, req.body?.nick)));
    app.post('/api/google', wrap((req) => players.googleLogin(req.body?.token, req.body?.credential, req.body?.nick)));
    // o site pega daqui o Client ID do Google, assim só o servidor precisa ser configurado
    app.get('/api/config', (_req, res) => { res.json({ googleClientId: players.GOOGLE_CLIENT_ID || null }); });
    app.post('/api/buy', wrap((req) => players.buy(req.body?.token, req.body?.item)));
    app.post('/api/equip', wrap((req) => players.equip(req.body?.token, req.body?.item)));
    app.post('/api/ad-reward', wrap((req) => players.adReward(req.body?.token)));
    app.post('/api/ranking', wrap((req) => players.ranking(req.body?.token, req.body?.period)));
    app.post('/api/daily', wrap((req) => players.claimDaily(req.body?.token)));
    app.post('/api/mission', wrap((req) => players.claimMission(req.body?.token, req.body?.key)));
  },
});

// Sala pública: junta jogadores da mesma modalidade; bots completam depois de 15s.
server.define('publica', DominoRoom, { kind: 'public' }).filterBy(['mode']);
// Sala privada: entra só quem tem o código.
server.define('privada', DominoRoom, { kind: 'private' });
// Contra bots: roda no servidor para o progresso contar (dá moedas e XP, mas não entra no ranking).
server.define('solo', DominoRoom, { kind: 'solo' });

server.listen(port).then(() => {
  console.log(`Servidor do dominó rodando na porta ${port}`);
  console.log(players.dbEnabled ? 'Banco de dados: conectado (progresso e ranking ativos)' : 'Banco de dados: DESLIGADO (defina DATABASE_URL)');
  console.log(players.GOOGLE_CLIENT_ID ? 'Login com Google: ativo' : 'Login com Google: desligado (defina GOOGLE_CLIENT_ID)');
});
