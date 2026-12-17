// Comportamento nativo básico (só existe no app): botão voltar do Android.
(function () {
  "use strict";

  function init() {
    var Cap = window.capacitorExports && window.capacitorExports.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return;
    var App = Cap.Plugins && Cap.Plugins.App;
    if (!App || typeof App.addListener !== "function") return;

    App.addListener("backButton", function (info) {
      if (info && info.canGoBack) {
        window.history.back();
      } else if (typeof App.exitApp === "function") {
        App.exitApp();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
