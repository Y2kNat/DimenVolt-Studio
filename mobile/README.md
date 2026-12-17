# DimenVolt Studio — App Android

APK offline-first do DimenVolt Studio, empacotado com [Capacitor](https://capacitorjs.com/) num WebView nativo. Páginas, cálculos NBR 5410, bases JSON e geração de PDF funcionam sem internet.

- **Nome do app:** DimenVolt Studio
- **applicationId:** `br.com.dimenvolt.studio`
- **Artefato:** `android/app/build/outputs/apk/release/DimenVolt-Studio.apk`

## Como funciona

O app não é uma cópia manual do site: `scripts/build-www.mjs` monta `www/` a partir dos fontes da raiz do repositório.

- As páginas de `src/frontend/pages/` viram `index.html`, `calculadora.html`, `levantamento.html` e `quadro.html`.
- A estrutura de caminhos absolutos do site (`/src/...`, `/data/...`) é preservada, porque o WebView do Capacitor serve o root do `www` em `/`.
- Rotas limpas (`/calculadora`) são reescritas para arquivos (`/calculadora.html`).
- CDNs (Google Fonts, Font Awesome, GSAP) são substituídos por assets vendorizados em `vendor/` — sem internet no aparelho.
- O script de analytics da Vercel é removido.
- Entram os scripts nativos: `src/reports/native-pdf.js` (PDF no aparelho), `src/reports/native-haptics.js` (vibração por intensidade), `src/reports/native-downloads.js` (links de download) e `src/reports/native-shell.js` (botão voltar).
- O build **falha** se qualquer `href`/`src` absoluto apontar para um arquivo que não existe no `www` (evita 404 silencioso offline).

O PDF é gerado no próprio aparelho: os templates de `src/reports/pdfGenerator.js` montam o HTML do relatório, o `html2pdf` converte, o arquivo é salvo no cache do app e compartilhado pelo Android (`@capacitor/share`). O `src/reports/pdf-report.js` tem um hook que delega para `window.DimenVoltNativePdf` quando ele existe; no navegador nada muda.

Links de arquivo (ex.: Documentos Técnicos em PDF) são interceptados pelo `native-downloads.js`: o WebView do Android não implementa download, então o arquivo embutido no `www` é salvo em `Downloads/DimenVolt` pelo plugin nativo `Downloader` (`DownloaderPlugin.java`, via MediaStore) com confirmação por Toast. O mesmo vale para os relatórios gerados pelo `native-pdf.js`. Vibrações usam `@capacitor/haptics` com intensidade por contexto: leve em links/cards, médio em botões, forte em submit/PDF, seleção em selects e padrões de sucesso/erro em notificações.

## Requisitos

- Node.js 24+
- JDK 21 (`JAVA_HOME`; neste ambiente: `~/.local/opt/jdk21`)
- Android SDK com `platforms;android-37.0` e `build-tools;37.0.0` (`ANDROID_HOME`)
- Gradle é baixado pelo wrapper (`gradle-9.8.2`)

## Comandos

```bash
cd mobile
npm install
npm run build:www   # monta o www/ a partir do site
npm run sync        # build:www + cap sync android
npm run apk         # APK release assinado
npm run apk:debug   # APK debug
```

Build direto:

```bash
export JAVA_HOME=$HOME/.local/opt/jdk21
export ANDROID_HOME=$HOME/Android/Sdk
cd mobile/android
./gradlew assembleRelease
```

## Assinatura

O APK release é assinado com a keystore do projeto:

- `mobile/keystore/dimenvolt-release.keystore`
- `mobile/android/keystore.properties` (alias/senhas)

Ambos são **ignorados pelo git**. Guarde-os: sem eles não é possível atualizar o app instalado (o Android exige a mesma assinatura). Nunca publique esses arquivos.

## Instalação

```bash
adb install -r mobile/android/app/build/outputs/apk/release/DimenVolt-Studio.apk
```

Ou copie o APK para o celular e permita "instalar apps desconhecidos" para o gerenciador de arquivos. minSdk 26 (Android 8+).
