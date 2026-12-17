// Baixa as fontes do Google Fonts usadas pelo app e as vendoriza em mobile/vendor/fonts.
// Uso: node scripts/vendor-fonts.mjs   (requer internet; o resultado é versionado)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "..", "vendor", "fonts");

const families =
  "family=Inter:wght@400;500;600;700" +
  "&family=Manrope:wght@400;500;600;700" +
  "&family=Plus+Jakarta+Sans:wght@500;600;700" +
  "&family=JetBrains+Mono:wght@400;500;600";
const cssUrl = `https://fonts.googleapis.com/css2?${families}&display=swap`;

// UA de Chrome moderno -> o Google devolve woff2.
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const css = await (await fetch(cssUrl, { headers: { "User-Agent": UA } })).text();

// Mantém apenas o subset latino (cobre o português) e baixa cada woff2.
const blocks = css.split(/\/\*\s*([a-z0-9-]+)\s*\*\//i);
let out = "";
const seen = new Map();
for (let i = 1; i < blocks.length; i += 2) {
  const subset = blocks[i];
  const block = blocks[i + 1];
  if (subset !== "latin") continue;
  const face = block.match(/@font-face\s*{[^}]+}/);
  if (!face) continue;
  const url = face[0].match(/url\((https:\/\/[^)]+\.woff2)\)/);
  if (!url) continue;
  const family = (face[0].match(/font-family:\s*'([^']+)'/) || [])[1] || "font";
  const weight = (face[0].match(/font-weight:\s*(\d+)/) || [])[1] || "400";
  const style = (face[0].match(/font-style:\s*(\w+)/) || [])[1] || "normal";
  // O Google pode servir o mesmo arquivo variável para vários pesos:
  // baixa uma vez e reutiliza o nome já gravado.
  let file = seen.get(url[1]);
  if (!file) {
    file = `${family.toLowerCase().replace(/\s+/g, "-")}-${weight}-${style}.woff2`;
    seen.set(url[1], file);
    fs.mkdirSync(OUT, { recursive: true });
    const buf = Buffer.from(await (await fetch(url[1], { headers: { "User-Agent": UA } })).arrayBuffer());
    fs.writeFileSync(path.join(OUT, file), buf);
    console.log("baixada:", file, `${(buf.length / 1024).toFixed(1)} KB`);
  }
  out += `@font-face {\n  font-family: '${family}';\n  font-style: ${style};\n  font-weight: ${weight};\n  font-display: swap;\n  src: url('./${file}') format('woff2');\n}\n`;
}
fs.writeFileSync(path.join(OUT, "fonts.css"), out);
console.log("fonts.css:", seen.size, "arquivos");
