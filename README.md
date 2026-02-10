# Starter VibiNet (Servidor Oficial)

Projeto base para iniciar um jogo multiplayer com [`vibinet`](https://www.npmjs.com/package/vibinet), usando o servidor oficial da biblioteca.

Este starter **não contém código de self-host** e **não define `server`** no cliente, então usa o padrão oficial automaticamente:

- `wss://net.studiovibi.com`

## Requisitos

- Node.js 20+

## Começando

```bash
npm install
cp .env.example .env
npm start
```

Abra `http://localhost:5173`.
Ao rodar `npm start`, o terminal também mostra 2 links fixos de teste na mesma sala:

- Player A: `http://localhost:5173/?room=sala-exemplo&char=A`
- Player B: `http://localhost:5173/?room=sala-exemplo&char=B`

Obs.: o `npm start` usa porta fixa `5173` para garantir que esses links sempre funcionem.

## Estrutura principal

- `src/main.ts`: lógica do jogo, posts, packer e render em canvas.
- `src/style.css`: estilo da interface.
- `.env.example`: configuração inicial da sala.

## Configuração útil

Você pode ajustar:

- `VITE_VIBINET_ROOM`: sala compartilhada entre jogadores.
- `VITE_PLAYER_CHAR` (opcional): identifica manualmente seu jogador local.
- `VITE_SPAWN_X` e `VITE_SPAWN_Y` (opcionais): posição inicial.

## Debug rápido (sem console)

- O painel **Jogadores na sala** mostra em tempo real quem entrou, com contagem de jogadores ativos.
- O painel mostra **Servidor: ...** com estado do WS e se os posts foram confirmados remotamente.
- O app mostra `tick`, `posts`, `remotos`, `locais` e `ping` em tempo real.
- Clique em **Exportar JSON de posts** para baixar um arquivo com os posts locais/remotos recentes e metadados da sessão.

## Scripts

- `npm run dev`: ambiente de desenvolvimento.
- `npm start`: atalho curto para desenvolvimento + links prontos de Player A/B.
- `npm run build`: build de produção.
- `npm run preview`: preview da build.
