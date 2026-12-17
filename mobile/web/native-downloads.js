// Downloads de arquivos no app (só age no Android).
//
// O WebView do Android não tem download nativo (DownloadListener não é
// implementado pelo Capacitor), então links com `download` ou para arquivos
// (ex.: Documentos Técnicos em PDF) não fazem nada. Aqui o clique é
// interceptado: o arquivo local é lido, salvo no cache do app e compartilhado
// pelo Android (salvar em Downloads, abrir num leitor de PDF etc.).
//
// A checagem de plataforma acontece no clique (e não no carregamento), então
// o script é inerte no navegador e testável com stubs.
(function () {
  "use strict";

  var FILE_RE = /\.(pdf|docx?|xlsx?|csv|txt|zip)$/i;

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

  function nativeContext() {
    var Cap = window.capacitorExports && window.capacitorExports.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return null;
    var Plugins = Cap.Plugins || {};
    var fsExports = window.capacitorFilesystemPluginCapacitor;
    if (!Plugins.Filesystem || !fsExports || !fsExports.Directory) return null;
    return { Filesystem: Plugins.Filesystem, Share: Plugins.Share, Directory: fsExports.Directory };
  }

  async function saveAndShare(ctx, url, filename) {
    var haptics = window.DimenVoltHaptics || null;
    if (haptics) haptics.medium();
    try {
      var response = await fetch(url);
      if (!response.ok) throw new Error("HTTP " + response.status);
      var blob = await response.blob();
      var base64 = await blobToBase64(blob);
      var saved = await ctx.Filesystem.writeFile({
        path: "downloads/" + filename,
        data: base64,
        directory: ctx.Directory.Cache,
        recursive: true,
      });
      if (haptics) haptics.success();
      if (ctx.Share) {
        var canShare = await ctx.Share.canShare().catch(function () {
          return { value: false };
        });
        if (canShare && canShare.value) {
          await ctx.Share.share({ title: filename, url: saved.uri });
          return;
        }
      }
      alert("Arquivo salvo em: " + saved.uri);
    } catch (err) {
      if (haptics) haptics.error();
      alert("Não foi possível baixar o arquivo: " + (err.message || err));
    }
  }

  document.addEventListener(
    "click",
    function (e) {
      var link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!link) return;
      var href = link.getAttribute("href") || "";
      var path = href.split("?")[0].split("#")[0];
      var isFile = link.hasAttribute("download") || FILE_RE.test(path);
      if (!isFile || path.charAt(0) !== "/") return; // só assets locais embutidos
      var ctx = nativeContext();
      if (!ctx) return;
      e.preventDefault();
      e.stopPropagation();
      var filename = link.getAttribute("download") || path.split("/").pop();
      saveAndShare(ctx, path, filename);
    },
    true
  );
})();
