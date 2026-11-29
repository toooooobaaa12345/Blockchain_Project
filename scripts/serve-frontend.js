import http from "node:http";
import { readFile } from "node:fs/promises";
const port = Number(process.argv[2] || 8080);
const root = new URL("../", import.meta.url);
// Explicit allowlist: never serve repository secrets, private keys, or node_modules generally.
const routes = { "/deploy.html":"frontend/deploy.html", "/deploy.js":"frontend/deploy.js", "/deploy-settings.js":"frontend/deploy-settings.js", "/":"frontend/index.html", "/index.html":"frontend/index.html", "/app.js":"frontend/app.js", "/state.js":"frontend/state.js", "/config.js":"frontend/config.js", "/deployment.local.json":"frontend/deployment.local.json", "/ethers.js":"node_modules/ethers/dist/ethers.min.js" };
http.createServer(async (req,res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/deployment-artifact.json") {
      const artifact = JSON.parse(await readFile(new URL("artifacts/contracts/SocietyVault.sol/SocietyVault.json",root),"utf8"));
      res.writeHead(200, {"Content-Type":"application/json", "Cache-Control":"no-store"});
      return res.end(JSON.stringify({abi:artifact.abi, bytecode:artifact.bytecode}));
    }
    if (path === "/abi.json") {
      const artifact = JSON.parse(await readFile(new URL("artifacts/contracts/SocietyVault.sol/SocietyVault.json",root),"utf8"));
      res.writeHead(200, {"Content-Type":"application/json", "Cache-Control":"no-store"}); return res.end(JSON.stringify(artifact.abi));
    }
    if (!routes[path]) { res.writeHead(404); return res.end("Not found"); }
    const data = await readFile(new URL(routes[path],root));
    res.writeHead(200, {"Content-Type":path.endsWith(".js") ? "text/javascript" : path.endsWith(".json") ? "application/json" : "text/html; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"}); res.end(data);
  } catch { res.writeHead(404); res.end("Not found; compile and deploy locally first."); }
}).listen(port,"127.0.0.1",() => console.log(`Dashboard: http://127.0.0.1:${port}`));
