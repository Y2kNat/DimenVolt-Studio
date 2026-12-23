// Monta mobile/www a partir do site estático da raiz do repositório.
//
// O app roda no WebView do Capacitor, que serve o root do www em `/`,
// então a estrutura de caminhos absolutos do site (/src, /data...) é preservada.
// O que muda em relação à produção na Vercel:
//   - rotas limpas (/calculadora) viram arquivos (/calculadora.html);
//   - CDNs (Google Fonts, Font Awesome, GSAP) viram assets locais;
//   - o script de analytics da Vercel é removido;
//   - entram os scripts nativos (Capacitor + PDF no aparelho).
//
// O build falha se algum href/src absoluto apontar para arquivo inexistente.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = path.resolve(MOBILE, "..");
const WWW = path.join(MOBILE, "www");
const NM = path.join(MOBILE, "node_modules");

const PAGES = ["index", "calculadora", "levantamento", "quadro"];

function copy(src, dest) {
  fs.cpSync(src, dest, { recursive: true });
}

function write(dest, content) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content);
}

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(WWW, { recursive: true });

// --- Estrutura espelhada do site -------------------------------------------
copy(path.join(ROOT, "src/frontend/styles"), path.join(WWW, "src/frontend/styles"));
copy(path.join(ROOT, "src/frontend/scripts"), path.join(WWW, "src/frontend/scripts"));
copy(path.join(ROOT, "src/frontend/fonts"), path.join(WWW, "src/frontend/fonts"));
copy(path.join(ROOT, "src/reports/pdfGenerator.js"), path.join(WWW, "src/reports/pdfGenerator.js"));
copy(path.join(ROOT, "src/reports/pdf-report.js"), path.join(WWW, "src/reports/pdf-report.js"));
copy(path.join(ROOT, "data"), path.join(WWW, "data"));
copy(path.join(ROOT, "public/favicon.svg"), path.join(WWW, "favicon.svg"));
copy(path.join(ROOT, "public/favicon.ico"), path.join(WWW, "favicon.ico"));
copy(path.join(ROOT, "public/llms.txt"), path.join(WWW, "llms.txt"));
copy(path.join(ROOT, "public/documents"), path.join(WWW, "documents"));

// --- Scripts nativos (só existem no app) ------------------------------------
copy(path.join(MOBILE, "web/native-pdf.js"), path.join(WWW, "src/reports/native-pdf.js"));
copy(path.join(MOBILE, "web/native-shell.js"), path.join(WWW, "src/reports/native-shell.js"));
copy(path.join(MOBILE, "web/native-haptics.js"), path.join(WWW, "src/reports/native-haptics.js"));
copy(path.join(MOBILE, "web/native-downloads.js"), path.join(WWW, "src/reports/native-downloads.js"));

// --- Vendorização -----------------------------------------------------------
const vendorFiles = [
  ["@fortawesome/fontawesome-free/css/all.min.css", "vendor/fontawesome/css/all.min.css"],
  ["@fortawesome/fontawesome-free/webfonts", "vendor/fontawesome/webfonts"],
  ["gsap/dist/gsap.min.js", "vendor/gsap/gsap.min.js"],
  ["html2pdf.js/dist/html2pdf.bundle.min.js", "vendor/html2pdf/html2pdf.bundle.min.js"],
  ["@capacitor/core/dist/capacitor.js", "vendor/capacitor/capacitor.js"],
  ["@capacitor/synapse/dist/synapse.js", "vendor/capacitor/synapse.js"],
  ["@capacitor/app/dist/plugin.js", "vendor/capacitor/plugins/app.js"],
  ["@capacitor/filesystem/dist/plugin.js", "vendor/capacitor/plugins/filesystem.js"],
  ["@capacitor/haptics/dist/plugin.js", "vendor/capacitor/plugins/haptics.js"],
  ["@capacitor/share/dist/plugin.js", "vendor/capacitor/plugins/share.js"],
];
for (const [from, to] of vendorFiles) {
  copy(path.join(NM, from), path.join(WWW, to));
}
copy(path.join(MOBILE, "vendor/fonts"), path.join(WWW, "vendor/fonts"));

// O build IIFE do plugin de filesystem recebe um global `synapse` (não usado
// no corpo do plugin). O pacote @capacitor/synapse expõe outsystemsSynapse;
// um shim evita o ReferenceError.
write(
  path.join(WWW, "vendor/capacitor/synapse-shim.js"),
  "window.synapse = window.synapse || window.outsystemsSynapse || {};\n" +
    "if (window.synapse.exposeSynapse) window.synapse.exposeSynapse();\n"
);

// --- Transformação das páginas ----------------------------------------------
function transformPage(html) {
  // preconnects de CDNs que não serão mais usados
  html = html.replace(/[ \t]*<link[^>]*rel="preconnect"[^>]*>\s*\n?/g, "");

  // Google Fonts -> fonte local
  html = html.replace(/[ \t]*<link[^>]*fonts\.googleapis\.com[^>]*>\s*\n?/g, "");

  // Font Awesome via CDN -> local (inclui o bloco <noscript>)
  html = html.replace(/[ \t]*<noscript>[\s\S]*?font-awesome[\s\S]*?<\/noscript>\s*\n?/g, "");
  html = html.replace(/[ \t]*<link[^>]*font-awesome[^>]*>\s*\n?/g, "");

  // GSAP via CDN -> local
  html = html.replace(
    /[ \t]*<script[^>]*src="https:\/\/cdn\.jsdelivr\.net[^"]*gsap[^"]*"[^>]*><\/script>/,
    '  <script defer src="/vendor/gsap/gsap.min.js"></script>'
  );

  // analytics da Vercel não existe no app
  html = html.replace(/[ \t]*<script[^>]*src="\/_vercel\/insights\/script\.js"[^>]*><\/script>\s*\n?/g, "");

  // rotas limpas -> arquivos
  html = html.replace(/href="\/landing\/?"/g, 'href="/index.html"');
  html = html.replace(/href="\/(calculadora|levantamento|quadro)\/?"/g, 'href="/$1.html"');
  html = html.replace(/href="\/"/g, 'href="/index.html"');

  // estilos locais de fontes e ícones
  html = html.replace(
    "</head>",
    '  <link rel="stylesheet" href="/vendor/fonts/fonts.css" />\n' +
      '  <link rel="stylesheet" href="/vendor/fontawesome/css/all.min.css" />\n</head>'
  );

  // ponte do Capacitor + plugins + shell nativo no fim do body
  const bridge =
    '  <script src="/vendor/capacitor/capacitor.js"></script>\n' +
    '  <script src="/vendor/capacitor/synapse.js"></script>\n' +
    '  <script src="/vendor/capacitor/synapse-shim.js"></script>\n' +
    '  <script src="/vendor/capacitor/plugins/app.js"></script>\n' +
    '  <script src="/vendor/capacitor/plugins/filesystem.js"></script>\n' +
    '  <script src="/vendor/capacitor/plugins/haptics.js"></script>\n' +
    '  <script src="/vendor/capacitor/plugins/share.js"></script>\n' +
    '  <script src="/src/reports/native-shell.js"></script>\n' +
    '  <script src="/src/reports/native-haptics.js"></script>\n' +
    '  <script src="/src/reports/native-downloads.js"></script>\n';
  html = html.replace(/\s*<\/body>/, `\n${bridge}</body>`);

  // PDF no aparelho entra logo depois do cliente de relatório existente
  html = html.replace(
    /(<script src="\/src\/reports\/pdf-report\.js"><\/script>)/,
    '$1\n  <script src="/src/reports/native-pdf.js"></script>'
  );

  return html;
}

for (const page of PAGES) {
  const html = fs.readFileSync(path.join(ROOT, "src/frontend/pages", `${page}.html`), "utf8");
  write(path.join(WWW, `${page}.html`), transformPage(html));
}

// --- Validação: nenhum href/src absoluto pode faltar no www ------------------
const htmlFiles = fs.readdirSync(WWW).filter((f) => f.endsWith(".html"));
const missing = [];
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(WWW, file), "utf8");
  for (const match of html.matchAll(/(?:href|src)="(\/[^"#?]*)"/g)) {
    let ref = match[1];
    if (ref.startsWith("//")) continue;
    const target = path.join(WWW, ref);
    const exists = fs.existsSync(target) && (fs.statSync(target).isFile() || fs.existsSync(path.join(target, "index.html")));
    if (!exists) missing.push(`${file}: ${ref}`);
  }
}

if (missing.length) {
  console.error("Referências quebradas no www:");
  for (const m of missing) console.error("  -", m);
  process.exit(1);
}

console.log(`www pronto: ${htmlFiles.length} páginas, sem referências quebradas.`);
