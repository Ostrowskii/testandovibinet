import { spawn } from "node:child_process";

const ROOM = "sala-exemplo";
const BASE = "http://localhost:5173";
const PLAYER_A_URL = `${BASE}/?room=${ROOM}&char=A`;
const PLAYER_B_URL = `${BASE}/?room=${ROOM}&char=B`;

console.log("");
console.log("Links de teste (mesma sala):");
console.log(`- Player A: ${PLAYER_A_URL}`);
console.log(`- Player B: ${PLAYER_B_URL}`);
console.log("");

const npm_cmd = process.platform === "win32" ? "npm.cmd" : "npm";
const child = spawn(npm_cmd, ["run", "dev", "--", "--clearScreen", "false", "--strictPort"], {
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
