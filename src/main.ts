import { VibiNet } from "vibinet";
import "./style.css";

type KeyTag = "w" | "a" | "s" | "d";
type Key = { $: KeyTag };

type Post =
  | { $: "spawn"; pid: number; x: number; y: number }
  | { $: "down"; pid: number; key: Key }
  | { $: "up"; pid: number; key: Key };

type Player = {
  x: number;
  y: number;
  w: number;
  a: number;
  s: number;
  d: number;
};

type State = Record<string, Player>;

const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;
const MOVE_SPEED = 3;
const PLAYER_SIZE = 24;
const GRID = 48;
const tick_rate = 24;
const tolerance = 300;
const SERVER_URL = "wss://net.vibistudiotest.site";

const initial: State = {};

function pid_to_char(pid: number): string {
  return String.fromCharCode(pid);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function on_tick(state: State): State {
  const next: State = {};
  for (const [id, player] of Object.entries(state)) {
    const dx = player.d - player.a;
    const dy = player.s - player.w;
    next[id] = {
      ...player,
      x: clamp(player.x + dx * MOVE_SPEED, 0, GAME_WIDTH - PLAYER_SIZE),
      y: clamp(player.y + dy * MOVE_SPEED, 0, GAME_HEIGHT - PLAYER_SIZE),
    };
  }
  return next;
}

function on_post(post: Post, state: State): State {
  if (post.$ === "spawn") {
    const id = pid_to_char(post.pid);
    if (state[id]) return state;
    return {
      ...state,
      [id]: { x: post.x, y: post.y, w: 0, a: 0, s: 0, d: 0 },
    };
  }

  const id = pid_to_char(post.pid);
  const player = state[id];
  if (!player) return state;

  const pressed = post.$ === "down" ? 1 : 0;
  return {
    ...state,
    [id]: {
      ...player,
      [post.key.$]: pressed,
    },
  };
}

const key_packer: VibiNet.Packed = {
  $: "Union",
  variants: {
    w: { $: "Struct", fields: {} },
    a: { $: "Struct", fields: {} },
    s: { $: "Struct", fields: {} },
    d: { $: "Struct", fields: {} },
  },
};

const packer: VibiNet.Packed = {
  $: "Union",
  variants: {
    spawn: {
      $: "Struct",
      fields: {
        pid: { $: "UInt", size: 8 },
        x: { $: "Int", size: 32 },
        y: { $: "Int", size: 32 },
      },
    },
    down: {
      $: "Struct",
      fields: {
        pid: { $: "UInt", size: 8 },
        key: key_packer,
      },
    },
    up: {
      $: "Struct",
      fields: {
        pid: { $: "UInt", size: 8 },
        key: key_packer,
      },
    },
  },
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Elemento #app não encontrado.");

app.innerHTML = `
  <main class="layout">
    <section class="card">
      <header class="header">
        <h1 class="title">VibiNet Starter</h1>
        <p class="status" id="status">
          Sincronizando com ${SERVER_URL}...
        </p>
      </header>
      <canvas id="game" class="game-canvas" width="${GAME_WIDTH}" height="${GAME_HEIGHT}"></canvas>
      <p class="hint">
        Controle: <code>W A S D</code> ou setas. Sala: <code id="room-label"></code>
      </p>
      <section class="presence-panel">
        <p class="presence-title">
          Jogadores confirmados: <span id="player-count">0</span>
        </p>
        <p class="hint debug" id="server-health"></p>
        <ul class="player-list" id="player-list"></ul>
        <p class="hint debug" id="presence-log"></p>
      </section>
      <p class="hint debug" id="debug-stats"></p>
      <p class="hint debug" id="render-health"></p>
      <pre class="render-state" id="render-state"></pre>
      <div class="debug-tools">
        <button id="export-posts" class="debug-btn" type="button">
          Exportar JSON de posts
        </button>
        <span class="hint debug" id="export-status"></span>
      </div>
    </section>
  </main>
`;

const statusEl = document.querySelector<HTMLParagraphElement>("#status");
const roomLabel = document.querySelector<HTMLElement>("#room-label");
const maybe_player_count_el = document.querySelector<HTMLSpanElement>("#player-count");
const maybe_server_health_el = document.querySelector<HTMLParagraphElement>("#server-health");
const maybe_player_list_el = document.querySelector<HTMLUListElement>("#player-list");
const maybe_presence_log_el = document.querySelector<HTMLParagraphElement>("#presence-log");
const maybe_debug_el = document.querySelector<HTMLParagraphElement>("#debug-stats");
const maybe_render_health_el = document.querySelector<HTMLParagraphElement>("#render-health");
const maybe_render_state_el = document.querySelector<HTMLPreElement>("#render-state");
const maybe_export_status_el = document.querySelector<HTMLSpanElement>("#export-status");
const maybe_export_btn = document.querySelector<HTMLButtonElement>("#export-posts");
const canvas = document.querySelector<HTMLCanvasElement>("#game");

if (
  !statusEl ||
  !roomLabel ||
  !maybe_player_count_el ||
  !maybe_server_health_el ||
  !maybe_player_list_el ||
  !maybe_presence_log_el ||
  !maybe_debug_el ||
  !maybe_render_health_el ||
  !maybe_render_state_el ||
  !maybe_export_status_el ||
  !maybe_export_btn ||
  !canvas
) {
  throw new Error("Estrutura da interface inválida.");
}
const playerCountEl: HTMLSpanElement = maybe_player_count_el;
const serverHealthEl: HTMLParagraphElement = maybe_server_health_el;
const playerListEl: HTMLUListElement = maybe_player_list_el;
const presenceLogEl: HTMLParagraphElement = maybe_presence_log_el;
const debugEl: HTMLParagraphElement = maybe_debug_el;
const renderHealthEl: HTMLParagraphElement = maybe_render_health_el;
const renderStateEl: HTMLPreElement = maybe_render_state_el;
const exportStatusEl: HTMLSpanElement = maybe_export_status_el;
const exportBtn: HTMLButtonElement = maybe_export_btn;

const maybe_ctx = canvas.getContext("2d");
if (!maybe_ctx) throw new Error("Canvas 2D indisponível.");
const ctx: CanvasRenderingContext2D = maybe_ctx;

const query = new URLSearchParams(window.location.search);
const room = resolve_room(query.get("room"), import.meta.env.VITE_VIBINET_ROOM);
const player_char = resolve_player_char(query.get("char") ?? import.meta.env.VITE_PLAYER_CHAR);
const pid = player_char.charCodeAt(0);
const spawn_x = parse_number(import.meta.env.VITE_SPAWN_X, 200);
const spawn_y = parse_number(import.meta.env.VITE_SPAWN_Y, 160);

roomLabel.textContent = room;

const game = new VibiNet.game<State, Post>({
  room,
  server: SERVER_URL,
  initial,
  on_tick,
  on_post,
  packer,
  tick_rate,
  tolerance,
  smooth: (remote_state, local_state) => {
    const me = local_state[player_char];
    if (!me) return remote_state;
    return { ...remote_state, [player_char]: me };
  },
  // Endpoint fixo deste starter:
  // wss://net.vibistudiotest.site
});

const pressed = new Set<KeyTag>();
let synced = false;
let spawned = false;
let last_debug_update = 0;
let last_presence_signature: string | null = null;
let known_player_ids = new Set<string>();
let frame_count = 0;
let last_render_error = "";

exportBtn.addEventListener("click", () => {
  try {
    const dump = game.debug_dump();
    const payload = build_posts_export(dump, room, player_char, 200);
    const json = JSON.stringify(payload, null, 2);
    const filename = `vibinet-posts-${sanitize_filename_part(room)}-${Date.now()}.json`;
    download_json(filename, json);
    exportStatusEl.textContent = `Arquivo gerado (${payload.posts.length} posts).`;
  } catch {
    exportStatusEl.textContent = "Falha ao gerar JSON de posts.";
  }
});

game.on_sync(() => {
  synced = true;
  statusEl.innerHTML = `Conectado como <span class="badge">${player_char}</span>`;
  if (spawned) return;
  spawned = true;
  game.post({
    $: "spawn",
    pid,
    x: spawn_x,
    y: spawn_y,
  });
});

const keymap: Record<string, KeyTag | undefined> = {
  w: "w",
  a: "a",
  s: "s",
  d: "d",
  ArrowUp: "w",
  ArrowLeft: "a",
  ArrowDown: "s",
  ArrowRight: "d",
};

window.addEventListener("keydown", (event) => {
  const key = keymap[event.key];
  if (!key || !synced || pressed.has(key)) return;
  pressed.add(key);
  game.post({ $: "down", pid, key: { $: key } });
});

window.addEventListener("keyup", (event) => {
  const key = keymap[event.key];
  if (!key || !pressed.has(key)) return;
  pressed.delete(key);
  game.post({ $: "up", pid, key: { $: key } });
});

window.addEventListener("blur", () => {
  for (const key of pressed) {
    game.post({ $: "up", pid, key: { $: key } });
  }
  pressed.clear();
});

function draw(state: State): void {
  ctx.fillStyle = "#081422";
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;

  for (let x = 0; x <= GAME_WIDTH; x += GRID) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, GAME_HEIGHT);
    ctx.stroke();
  }

  for (let y = 0; y <= GAME_HEIGHT; y += GRID) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(GAME_WIDTH, y);
    ctx.stroke();
  }

  for (const [id, player] of Object.entries(state)) {
    const mine = id === player_char;
    const fill = mine ? "#f4a261" : "#58a6ff";

    ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
    ctx.lineWidth = 2;
    ctx.strokeRect(player.x - 1, player.y - 1, PLAYER_SIZE + 2, PLAYER_SIZE + 2);

    ctx.fillStyle = fill;
    ctx.fillRect(player.x, player.y, PLAYER_SIZE, PLAYER_SIZE);

    ctx.strokeStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.moveTo(player.x, player.y);
    ctx.lineTo(player.x + PLAYER_SIZE, player.y + PLAYER_SIZE);
    ctx.moveTo(player.x + PLAYER_SIZE, player.y);
    ctx.lineTo(player.x, player.y + PLAYER_SIZE);
    ctx.stroke();

    ctx.fillStyle = "#fefefe";
    ctx.font = "700 14px IBM Plex Sans";
    ctx.textAlign = "center";
    ctx.fillText(id, player.x + PLAYER_SIZE / 2, player.y - 8);
  }
}

function frame(): void {
  try {
    frame_count += 1;
    const state = game.compute_render_state() as State;
    const dump = game.debug_dump();
    draw(state);
    render_player_presence(dump);
    render_render_health(state);

    const now = performance.now();
    if (now - last_debug_update > 400) {
      last_debug_update = now;
      debugEl.textContent =
        `tick=${game.server_tick()} | posts=${game.post_count()} ` +
        `| remotos=${dump.counts.remote_posts} | locais=${dump.counts.local_posts} ` +
        `| ping=${Math.round(game.ping())}ms`;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "erro desconhecido";
    if (message !== last_render_error) {
      last_render_error = message;
      renderHealthEl.textContent = `Render error: ${message}`;
    }
  }

  window.requestAnimationFrame(frame);
}

window.requestAnimationFrame(frame);

function parse_number(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function resolve_player_char(raw: string | undefined): string {
  if (raw && raw.length > 0) return raw.slice(0, 1).toUpperCase();

  const key = "vibinet-player-char";
  const cached = localStorage.getItem(key);
  if (cached && cached.length > 0) return cached.slice(0, 1).toUpperCase();

  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const index = crypto.getRandomValues(new Uint32Array(1))[0] % alphabet.length;
  const generated = alphabet[index];
  localStorage.setItem(key, generated);
  return generated;
}

function resolve_room(query_room: string | null, env_room: string | undefined): string {
  const fallback = env_room || "starter-room";
  if (!query_room) return fallback;

  const cleaned = query_room.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned || fallback;
}

function render_player_presence(dump: VibiNet.DebugDump<State, Post>): void {
  const confirmed_ids = get_confirmed_player_ids(dump);
  const confirmed_set = new Set(confirmed_ids);
  const pending_ids = get_pending_spawn_player_ids(dump).filter((id) => !confirmed_set.has(id));
  const signature = `${confirmed_ids.join("|")}::${pending_ids.join("|")}`;
  render_server_health(dump, confirmed_ids.length);
  if (signature === last_presence_signature) return;

  const previous = known_player_ids;
  const current = new Set(confirmed_ids);
  const joined = confirmed_ids.filter((id) => !previous.has(id));
  const joined_set = new Set(joined);
  const left = [...previous].filter((id) => !current.has(id));

  known_player_ids = current;
  last_presence_signature = signature;
  playerCountEl.textContent = String(confirmed_ids.length);
  playerListEl.replaceChildren();

  if (confirmed_ids.length === 0 && pending_ids.length === 0) {
    const li = document.createElement("li");
    li.className = "player-item empty";
    li.textContent = "Nenhum jogador confirmado ainda.";
    playerListEl.appendChild(li);
    presenceLogEl.textContent = "Aguardando jogadores...";
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const id of confirmed_ids) {
    const li = document.createElement("li");
    li.className = "player-item";
    if (id === player_char) li.classList.add("is-me");
    if (joined_set.has(id)) li.classList.add("is-new");

    const dot = document.createElement("span");
    dot.className = "player-dot";

    const label = document.createElement("span");
    label.className = "player-id";
    label.textContent = id;

    li.append(dot, label);

    if (id === player_char) {
      const tag = document.createElement("span");
      tag.className = "player-tag";
      tag.textContent = "voce";
      li.appendChild(tag);
    }

    fragment.appendChild(li);
  }

  for (const id of pending_ids) {
    const li = document.createElement("li");
    li.className = "player-item is-pending";

    const dot = document.createElement("span");
    dot.className = "player-dot";

    const label = document.createElement("span");
    label.className = "player-id";
    label.textContent = `${id} (pendente)`;

    li.append(dot, label);
    fragment.appendChild(li);
  }

  playerListEl.appendChild(fragment);

  if (joined.length > 0) {
    presenceLogEl.textContent = `Entrou: ${joined.join(", ")}`;
    return;
  }

  if (left.length > 0) {
    presenceLogEl.textContent = `Saiu: ${left.join(", ")}`;
    return;
  }

  if (pending_ids.length > 0) {
    presenceLogEl.textContent = `Aguardando confirmação do servidor para: ${pending_ids.join(", ")}`;
    return;
  }

  presenceLogEl.textContent = `${confirmed_ids.length} jogador(es) confirmado(s).`;
}

function render_server_health(dump: VibiNet.DebugDump<State, Post>, confirmed_count: number): void {
  const client_debug = dump.client_debug as
    | {
        ws_ready_state?: number;
        pending_post_count?: number;
      }
    | null
    | undefined;
  const ws_state = ws_state_label(client_debug?.ws_ready_state);
  const pending_count = client_debug?.pending_post_count ?? 0;
  const remote = dump.counts.remote_posts;
  const local = dump.counts.local_posts;

  if (!synced) {
    serverHealthEl.textContent = `Servidor: sincronizando... | WS=${ws_state}`;
    return;
  }

  if (remote === 0 && local > 0) {
    serverHealthEl.textContent =
      `Servidor: sem confirmação ainda | locais=${local} | fila_ws=${pending_count} | WS=${ws_state}`;
    return;
  }

  if (remote > 0) {
    serverHealthEl.textContent =
      `Servidor: respondendo | confirmados=${confirmed_count} | remotos=${remote} | WS=${ws_state}`;
    return;
  }

  serverHealthEl.textContent = `Servidor: conectado sem posts | WS=${ws_state}`;
}

function render_render_health(state: State): void {
  const players = Object.entries(state).sort((a, b) => a[0].localeCompare(b[0]));
  renderHealthEl.textContent = `Render: ativo | frames=${frame_count} | players=${players.length}`;

  if (players.length === 0) {
    renderStateEl.textContent = "sem players no estado de render";
    return;
  }

  const lines = players.slice(0, 10).map(([id, p]) => `${id}: x=${Math.round(p.x)}, y=${Math.round(p.y)}`);
  renderStateEl.textContent = lines.join("\n");
}

function get_pending_spawn_player_ids(dump: VibiNet.DebugDump<State, Post>): string[] {
  const ids = new Set<string>();
  for (const post of dump.local_posts) {
    if (post.data.$ !== "spawn") continue;
    ids.add(pid_to_char(post.data.pid));
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}

function get_confirmed_player_ids(dump: VibiNet.DebugDump<State, Post>): string[] {
  const ids = new Set<string>();
  for (const post of dump.remote_posts) {
    ids.add(pid_to_char(post.data.pid));
  }
  return [...ids].sort((a, b) => a.localeCompare(b));
}

function ws_state_label(state: number | undefined): string {
  if (state === 0) return "CONNECTING";
  if (state === 1) return "OPEN";
  if (state === 2) return "CLOSING";
  if (state === 3) return "CLOSED";
  return "UNKNOWN";
}

function sanitize_filename_part(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40);
  return cleaned || "room";
}

function download_json(filename: string, content: string): void {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function build_posts_export(
  dump: VibiNet.DebugDump<State, Post>,
  room_name: string,
  local_char: string,
  limit: number,
): {
  exported_at: string;
  room: string;
  player_char: string;
  tick_rate: number;
  tolerance: number;
  ping_ms: number;
  local_post_count: number;
  remote_post_count: number;
  posts: Array<
    | (VibiNet.DebugDump<State, Post>["local_posts"][number] & { source: "local" })
    | (VibiNet.DebugDump<State, Post>["remote_posts"][number] & { source: "remote" })
  >;
} {
  const local = dump.local_posts.slice(-limit).map((post) => ({ source: "local" as const, ...post }));
  const remote = dump.remote_posts.slice(-limit).map((post) => ({ source: "remote" as const, ...post }));
  const posts = [...remote, ...local].sort(
    (a, b) =>
      a.official_tick - b.official_tick ||
      a.index - b.index ||
      a.server_time - b.server_time ||
      a.client_time - b.client_time,
  );

  return {
    exported_at: new Date().toISOString(),
    room: room_name,
    player_char: local_char,
    tick_rate: dump.tick_rate,
    tolerance: dump.tolerance,
    ping_ms: Math.round(game.ping()),
    local_post_count: dump.counts.local_posts,
    remote_post_count: dump.counts.remote_posts,
    posts,
  };
}

declare global {
  interface Window {
    vibinetGame?: VibiNet<State, Post>;
    vibinetDebug?: {
      dump: () => VibiNet.DebugDump<State, Post>;
      recompute: (tick?: number) => VibiNet.RecomputeDump<State>;
      post: (post: Post) => void;
      state: () => State;
    };
  }
}

window.vibinetGame = game;
window.vibinetDebug = {
  dump: () => game.debug_dump(),
  recompute: (tick?: number) => game.debug_recompute(tick),
  post: (post: Post) => game.post(post),
  state: () => game.compute_render_state() as State,
};
