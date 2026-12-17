// Feedback tátil nativo (só existe no app).
//
// Mapa de intensidades:
//   - toque em botões/links/cards ....... impacto leve
//   - select/checkbox/radio ............ "selection tick"
//   - submit de formulário ............. impacto médio
//   - resultado exibido / PDF gerado ... notificação de sucesso
//   - alerta de erro / falha de PDF .... notificação de erro
(function () {
  "use strict";

  function init() {
    var Cap = window.capacitorExports && window.capacitorExports.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return;
    var plugin = window.capacitorHaptics;
    var Haptics = plugin && plugin.Haptics;
    if (!Haptics) return;

    var ImpactStyle = plugin.ImpactStyle;
    var NotificationType = plugin.NotificationType;

    function swallow(result) {
      if (result && typeof result.catch === "function") result.catch(function () {});
    }
    function impact(style) {
      swallow(Haptics.impact({ style: style }));
    }
    function notification(type) {
      swallow(Haptics.notification({ type: type }));
    }
    function selection() {
      swallow(Haptics.selectionChanged());
    }

    // Exposto para outros scripts nativos (ex.: native-pdf.js).
    window.DimenVoltHaptics = {
      tap: function () { impact(ImpactStyle.Light); },
      medium: function () { impact(ImpactStyle.Medium); },
      selection: selection,
      success: function () { notification(NotificationType.Success); },
      error: function () { notification(NotificationType.Error); },
    };

    document.addEventListener(
      "pointerdown",
      function (e) {
        var el =
          e.target && e.target.closest
            ? e.target.closest('button, a, [role="button"], summary, .feature-card, .module-card, .dv-row')
            : null;
        if (el) impact(ImpactStyle.Light);
      },
      { capture: true, passive: true }
    );

    document.addEventListener(
      "change",
      function (e) {
        var el = e.target;
        if (!el) return;
        if (el.tagName === "SELECT" || el.type === "checkbox" || el.type === "radio") selection();
      },
      true
    );

    document.addEventListener(
      "submit",
      function () {
        impact(ImpactStyle.Medium);
      },
      true
    );

    // Quando um resultado passa a ser exibido, vibra como sucesso.
    var result = document.getElementById("result-container");
    if (result && window.MutationObserver) {
      new MutationObserver(function () {
        if (result.style.display !== "none") notification(NotificationType.Success);
      }).observe(result, { attributes: true, attributeFilter: ["style"] });
    }

    // Alertas normalmente sinalizam validação/erro.
    var originalAlert = window.alert;
    window.alert = function (message) {
      notification(NotificationType.Error);
      return originalAlert.apply(this, arguments);
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
