import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Store, matchSummary } from "./store.js";
import { verifyReplay } from "./engine.js";

const here = dirname(fileURLToPath(import.meta.url));

export function createApp(store = new Store()) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      const send = (status, body, type = "application/json") => {
        res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*" });
        res.end(type === "application/json" ? JSON.stringify(body) : body);
      };
      if (req.method === "OPTIONS") return send(204, "");
      if (path === "/" && req.method === "GET") {
        return send(200, await readFile(join(here, "../public/index.html"), "utf8"), "text/html");
      }
      if (path === "/api/health") return send(200, { ok: true, service: "botarena" });
      if (path === "/api/bots" && req.method === "GET") return send(200, { bots: store.listBots() });
      if (path === "/api/bots" && req.method === "POST") {
        return send(201, { bot: store.addBot(await readJson(req)) });
      }
      const botMatch = path.match(/^\/api\/bots\/(.+)$/);
      if (botMatch && req.method === "GET") {
        const bot = store.getBot(decodeURIComponent(botMatch[1]));
        return bot ? send(200, { bot }) : send(404, { error: "bot not found" });
      }
      if (path === "/api/matches" && req.method === "GET") {
        return send(200, { matches: [...store.matches.values()].map(matchSummary) });
      }
      if (path === "/api/matches" && req.method === "POST") {
        const { botA, botB, seed } = await readJson(req);
        if (!botA || !botB) return send(400, { error: "botA and botB are required (id or name)" });
        return send(201, { match: matchSummary(store.createMatch(botA, botB, seed)) });
      }
      const replayMatch = path.match(/^\/api\/matches\/([^/]+)\/replay$/);
      if (replayMatch && req.method === "GET") {
        const m = store.matches.get(replayMatch[1]);
        return m ? send(200, { replay: m.replay }) : send(404, { error: "match not found" });
      }
      const verifyMatch = path.match(/^\/api\/matches\/([^/]+)\/verify$/);
      if (verifyMatch && req.method === "POST") {
        const m = store.matches.get(verifyMatch[1]);
        return m ? send(200, verifyReplay(m.replay)) : send(404, { error: "match not found" });
      }
      const oneMatch = path.match(/^\/api\/matches\/([^/]+)$/);
      if (oneMatch && req.method === "GET") {
        const m = store.matches.get(oneMatch[1]);
        return m ? send(200, { match: matchSummary(m) }) : send(404, { error: "match not found" });
      }
      if (path === "/api/leaderboard" && req.method === "GET") {
        return send(200, { leaderboard: store.leaderboard() });
      }
      if (path === "/api/tournament" && req.method === "POST") {
        const { seed = "tournament" } = await readJson(req).catch(() => ({}));
        const bots = store.listBots();
        const results = [];
        for (let i = 0; i < bots.length; i++)
          for (let j = i + 1; j < bots.length; j++)
            results.push(matchSummary(store.createMatch(bots[i].id, bots[j].id, `${seed}:${bots[i].name}-vs-${bots[j].name}`)));
        return send(201, { matches: results, leaderboard: store.leaderboard() });
      }
      return send(404, { error: "not found" });
    } catch (err) {
      res.writeHead(err.status ?? 400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: err.message }));
    }
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 64_000) reject(new Error("body too large")); });
    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error("invalid JSON")); } });
    req.on("error", reject);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`BotArena listening on http://localhost:${port}`));
}
