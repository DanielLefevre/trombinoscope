// Audit de confidentialité du code : node tests/audit-confidentialite.mjs
// Vérifie qu'aucun chemin du programme ne peut envoyer de données hors de l'iPhone.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const racine = new URL("..", import.meta.url).pathname;
let echecs = 0;
const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
const lire = (f) => readFileSync(join(racine, f), "utf8");
const parcourir = (d) => readdirSync(join(racine, d)).flatMap((f) => {
  const p = join(d, f);
  return statSync(join(racine, p)).isDirectory() ? parcourir(p) : [p];
});

// 1. Le verrou de la page
const html = lire("index.html");
const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || "";
const regle = Object.fromEntries(csp.split(";").map((x) => x.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
ok(regle["default-src"]?.join(" ") === "'none'", "règle par défaut : rien n'est autorisé");
ok(regle["connect-src"]?.join(" ") === "'none'", "connect-src 'none' : la page ne peut envoyer aucune requête");
ok(regle["form-action"]?.join(" ") === "'none'", "form-action 'none' : aucun formulaire ne peut être envoyé");
for (const d of ["script-src", "style-src", "img-src", "font-src", "manifest-src", "worker-src"]) {
  const v = regle[d] || [];
  ok(v.every((x) => ["'self'", "blob:", "data:", "'wasm-unsafe-eval'"].includes(x)), `${d} : uniquement l'app elle-même (${v.join(" ")})`);
}
ok(!/unsafe-inline|unsafe-eval'/.test(csp.replace("'wasm-unsafe-eval'", "")), "ni code en ligne ni eval autorisés");
ok(/name="referrer" content="no-referrer"/.test(html), "aucune adresse transmise en référence");
ok(!/<script(?![^>]*src=)/.test(html), "aucun script intégré dans la page");
ok(!/https?:\/\//.test(html.replace(/<!--[\s\S]*?-->/g, "")), "aucune adresse extérieure dans index.html");

// 2. Le second verrou (service worker)
const sw = lire("sw.js");
ok(/url\.origin !== self\.location\.origin \|\| req\.method !== "GET"/.test(sw) && /Response\.error\(\)/.test(sw),
  "service worker : refuse tout autre site et toute requête qui n'est pas une simple lecture");

// 3. Notre code : aucune fonction d'envoi
const notreCode = [...parcourir("js"), "sw.js"];
const interdits = /\b(XMLHttpRequest|sendBeacon|WebSocket|EventSource|RTCPeerConnection|window\.open|importScripts\s*\(\s*["'`]https?:)/;
const problemes = [];
for (const f of notreCode) {
  const t = lire(f);
  if (interdits.test(t)) problemes.push(`${f} : fonction d'envoi`);
  // Seule exception : la sauvegarde, qui confie un fichier à la fenêtre de partage d'iOS à la demande de l'utilisateur.
  if (/navigator\.share\b/.test(t) && !f.endsWith("js/sauvegarde.js")) problemes.push(`${f} : navigator.share hors de la sauvegarde`);
  const fetchs = [...t.matchAll(/\bfetch\(([^)]*)\)/g)].map((m) => m[1]);
  for (const a of fetchs) if (!(a.startsWith('"https://verification.invalid/"') || a === "req")) problemes.push(`${f} : fetch(${a})`);
  const adresses = [...t.matchAll(/https?:\/\/[^\s"'`)]+/g)].map((m) => m[0]).filter((u) => u !== "https://verification.invalid/"
    && u !== "http://www.w3.org/2000/svg"); // identifiant du format SVG (jamais contacté)
  for (const u of adresses) problemes.push(`${f} : adresse ${u}`);
}
ok(!problemes.length, `${notreCode.length} fichiers de l'app relus : aucune fonction d'envoi, aucune adresse extérieure` +
  " (seuls fetch : le test du verrou vers une adresse inexistante, et le service worker qui relit les fichiers de l'app)" +
  (problemes.length ? "\n   " + problemes.join("\n   ") : ""));

// 4. Bibliothèques intégrées : adresses par défaut, toutes remplacées dans notre code
const ocr = lire("js/import/ocr.js");
ok(/workerPath: adresse\(/.test(ocr) && /corePath: adresse\(/.test(ocr) && /data: dico/.test(ocr) && /cacheMethod: "none"/.test(ocr),
  "Tesseract : programme et dictionnaire fournis par l'app (ses adresses de téléchargement par défaut ne servent jamais)");
const lecture = lire("js/import/lecture.js");
ok(/data: donnees/.test(lecture) && /useWorkerFetch: false/.test(lecture) && /isEvalSupported: false/.test(lecture),
  "pdf.js : le PDF est lu depuis la mémoire, sans téléchargement");
const vendor = parcourir("vendor").filter((f) => /\.(m?js)$/.test(f));
const adressesVendor = new Set(vendor.flatMap((f) => [...lire(f).matchAll(/https?:\/\/[a-z0-9.-]+/gi)].map((m) => m[0])));
console.log("   (adresses présentes dans les bibliothèques, toutes neutralisées par les deux verrous : " + [...adressesVendor].slice(0, 8).join(", ") + (adressesVendor.size > 8 ? "…" : "") + ")");

// 5. Pas de statistiques, publicité, synchronisation
const tout = notreCode.map(lire).join("\n") + html;
ok(!/(google-analytics|gtag|matomo|plausible|sentry|firebase|cloudkit|CKContainer|amplitude|mixpanel)/i.test(tout), "aucune statistique, aucun suivi, aucune synchronisation");

// 6. Aucune donnée réelle dans le dépôt
const pdfs = parcourir("demo").filter((f) => f.endsWith(".pdf"));
ok(pdfs.every((f) => f.startsWith("demo/faux-")), "seuls des faux trombinoscopes figurent dans le dépôt : " + pdfs.map((f) => relative("demo", f)).join(", "));

console.log(echecs ? `\n${echecs} problème(s)` : "\nAudit réussi : aucun chemin d'envoi de données.");
process.exit(echecs ? 1 : 0);
