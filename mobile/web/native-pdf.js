// Geração de PDF no aparelho (Android/WebView).
//
// O pdf-report.js do site delega para window.DimenVoltNativePdf quando presente
// (ver o hook em src/reports/pdf-report.js). Aqui o relatório é montado com os
// mesmos templates de window.DimenVoltPdf, convertido em PDF pelo html2pdf
// dentro de um iframe isolado e salvo em Downloads/DimenVolt pelo plugin
// nativo Downloader (fallback: cache do app + compartilhamento).
(function () {
  "use strict";

  function getCapacitor() {
    return window.capacitorExports && window.capacitorExports.Capacitor;
  }

  function isNative() {
    var Cap = getCapacitor();
    return !!(Cap && typeof Cap.isNativePlatform === "function" && Cap.isNativePlatform());
  }

  function buildHtml(endpoint, payload) {
    var Pdf = window.DimenVoltPdf;
    if (!Pdf) throw new Error("Gerador de relatório indisponível.");
    if (endpoint.indexOf("/api/report/pdf") !== -1) {
      return Pdf.buildReportHtml(Pdf.validateReportPayload(payload));
    }
    if (endpoint.indexOf("/api/report/levantamento") !== -1) {
      return Pdf.buildLevantamentoHtml(Pdf.validateLevantamentoPayload(payload));
    }
    if (endpoint.indexOf("/api/report/quadro") !== -1) {
      return Pdf.buildQuadroHtml(Pdf.validateQuadroPayload(payload));
    }
    throw new Error("Tipo de relatório desconhecido.");
  }

  // Renderiza o HTML do relatório num iframe fora da tela e converte com
  // html2pdf (executado dentro do próprio iframe, com o CSS do relatório).
  function renderPdf(html) {
    return new Promise(function (resolve, reject) {
      var iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText =
        "position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;";
      document.body.appendChild(iframe);

      function cleanup() {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }

      var doc = iframe.contentDocument;
      doc.open();
      doc.write(html);
      doc.close();

      var script = doc.createElement("script");
      script.src = "/vendor/html2pdf/html2pdf.bundle.min.js";
      script.onload = function () {
        var win = iframe.contentWindow;
        if (!win.html2pdf) {
          cleanup();
          reject(new Error("Conversor de PDF não carregou."));
          return;
        }
        win
          .html2pdf()
          .set({
            margin: 0,
            image: { type: "jpeg", quality: 0.95 },
            html2canvas: { scale: 2, useCORS: true, logging: false, backgroundColor: "#ffffff" },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
            pagebreak: { mode: ["css", "legacy"] },
          })
          .from(doc.body)
          .outputPdf("blob")
          .then(
            function (blob) {
              cleanup();
              resolve(blob);
            },
            function (err) {
              cleanup();
              reject(err);
            }
          );
      };
      script.onerror = function () {
        cleanup();
        reject(new Error("Falha ao carregar o conversor de PDF."));
      };
      doc.head.appendChild(script);
    });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onloadend = function () {
        var result = String(reader.result || "");
        resolve(result.slice(result.indexOf(",") + 1));
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function download(endpoint, payload, filename) {
    if (!isNative()) throw new Error("Geração de PDF indisponível fora do app.");

    var haptics = window.DimenVoltHaptics || null;
    if (haptics) haptics.heavy();

    try {
      var Cap = getCapacitor();
      var Plugins = (Cap && Cap.Plugins) || {};
      var html = buildHtml(endpoint, payload);
      var blob = await renderPdf(html);
      var base64 = await blobToBase64(blob);

      // Plugin nativo: salva direto em Downloads/DimenVolt.
      if (Plugins.Downloader) {
        var savedFile = await Plugins.Downloader.save({
          filename: filename,
          data: base64,
          mimeType: "application/pdf",
        });
        if (haptics) haptics.success();
        return savedFile;
      }

      // Fallback: cache do app + compartilhamento.
      var Filesystem = Plugins.Filesystem;
      var Share = Plugins.Share;
      var fsExports = window.capacitorFilesystemPluginCapacitor;
      var Directory = fsExports && fsExports.Directory;
      if (!Filesystem || !Directory) throw new Error("Armazenamento do app indisponível.");

      var saved = await Filesystem.writeFile({
        path: "relatorios/" + filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      if (haptics) haptics.success();

      if (Share) {
        var canShare = await Share.canShare().catch(function () {
          return { value: false };
        });
        if (canShare && canShare.value) {
          await Share.share({ title: filename, url: saved.uri });
          return;
        }
      }
      alert("PDF salvo em: " + saved.uri);
    } catch (err) {
      if (haptics) haptics.error();
      throw err;
    }
  }

  // Definido sempre: a checagem de plataforma acontece no clique, já que este
  // script roda antes da ponte do Capacitor ser carregada na página.
  window.DimenVoltNativePdf = { download: download };
})();
