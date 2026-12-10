// Serveur de test : sert l'app en ajoutant la règle de sécurité à TOUTES les réponses
// (sauf le service worker), pour vérifier le cas le plus strict : même les « travailleurs »
// (lecture PDF, OCR) n'ont alors le droit d'envoyer aucune requête.
// Usage : node tests/serveur.js [port] [--sans-verrou]
//   --sans-verrou : n'ajoute pas la règle (comme GitHub Pages) ; seuls le verrou de la page et le service worker protègent.
// Toute requête autre qu'une simple lecture (GET) est notée ; la liste est consultable à /__recues.
const http = require("http"), fs = require("fs"), path = require("path");
const racine = path.resolve(__dirname, "..");
const port = Number(process.argv[2] || 8765);
const sansVerrou = process.argv.includes("--sans-verrou");
const recues = [];
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".pdf": "application/pdf" };
const csp = fs.readFileSync(path.join(racine, "index.html"), "utf8").match(/Content-Security-Policy" content="([^"]+)"/)[1];
http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") { recues.push(req.method + " " + req.url); res.writeHead(405); return res.end(); }
  if (req.url === "/__recues") { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify(recues)); }
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = path.join(racine, p);
  if (!f.startsWith(racine) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const entetes = { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" };
  if (!sansVerrou && !p.endsWith("/sw.js")) entetes["Content-Security-Policy"] = csp;
  res.writeHead(200, entetes);
  fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log("http://localhost:" + port));
