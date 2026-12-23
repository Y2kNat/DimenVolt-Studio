// Feedback tátil nativo (só age no app).
//
// Mapa de intensidades:
//   - links/nav/chips/cards ............. impacto leve
//   - botões de ação e segmentos ........ impacto médio
//   - submit de formulário / PDF ....... impacto forte
//   - select/checkbox/radio ............ "selection tick"
//   - resultado exibido / PDF salvo .... notificação de sucesso
//   - alerta de erro / falha de PDF .... notificação de erro
//
// A checagem de plataforma acontece a cada evento, então o script é inerte
// no navegador e testável com stubs.
(function () {
  "use strict";

  // As páginas do app carregam src/frontend/scripts/haptics.js, que registra o
  // próprio feedback tátil (e o roteia para este mesmo plugin no APK). Nesses
  // casos não duplicamos os listeners automáticos nem sobrescrevemos a API.
  var managed = document.documentElement.classList.contains("dv-haptics-managed");

  function hapticsPlugin() {
    var Cap = window.capacitorExports && window.capacitorExports.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return null;
    var plugin = window.capacitorHaptics;
    return plugin && plugin.Haptics ? plugin : null;
  }

  function swallow(result) {
    if (result && typeof result.catch === "function") result.catch(function () {});
  }
  function impact(style) {
    var plugin = hapticsPlugin();
    if (plugin) swallow(plugin.Haptics.impact({ style: style }));
  }
  function notification(type) {
    var plugin = hapticsPlugin();
    if (plugin) swallow(plugin.Haptics.notification({ type: type }));
  }
  function selection() {
    var plugin = hapticsPlugin();
    if (plugin) swallow(plugin.Haptics.selectionChanged());
  }

  function styles() {
    var plugin = hapticsPlugin() || {};
    return { impact: plugin.ImpactStyle, notification: plugin.NotificationType };
  }

  // Exposto para outros scripts nativos (ex.: native-pdf.js).
  if (!window.DimenVoltHaptics) {
    window.DimenVoltHaptics = {
      tap: function () { impact(styles().impact && styles().impact.Light); },
      light: function () { impact(styles().impact && styles().impact.Light); },
      medium: function () { impact(styles().impact && styles().impact.Medium); },
      heavy: function () { impact(styles().impact && styles().impact.Heavy); },
      selection: selection,
      step: function () { impact(styles().impact && styles().impact.Light); },
      success: function () { notification(styles().notification && styles().notification.Success); },
      warning: function () { notification(styles().notification && styles().notification.Warning); },
      error: function () { notification(styles().notification && styles().notification.Error); },
    };
  }

  function intensityFor(el) {
    if (el.matches('button[type="submit"], input[type="submit"], .btn-calculate, .btn-pdf, .dv-btn-primary')) {
      return "Heavy";
    }
    if (el.matches('button, [role="button"], .lv-seg-btn, .qd-seg-btn')) {
      return "Medium";
    }
    return "Light";
  }

  if (!managed) {
    document.addEventListener(
      "pointerdown",
      function (e) {
        var el =
          e.target && e.target.closest
            ? e.target.closest('button, a, [role="button"], summary, .feature-card, .module-card, .dv-row')
            : null;
        if (!el) return;
        var style = styles().impact;
        if (style) impact(style[intensityFor(el)]);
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
        var style = styles().impact;
        if (style) impact(style.Heavy);
      },
      true
    );
  }

  function init() {
    // Quando um resultado passa a ser exibido, vibra como sucesso.
    var result = document.getElementById("result-container");
    if (!managed && result && window.MutationObserver) {
      new MutationObserver(function () {
        if (result.style.display !== "none") {
          var type = styles().notification;
          if (type) notification(type.Success);
        }
      }).observe(result, { attributes: true, attributeFilter: ["style"] });
    }

    // Alertas normalmente sinalizam validação/erro (somente no app).
    if (hapticsPlugin()) {
      var originalAlert = window.alert;
      window.alert = function (message) {
        var type = styles().notification;
        if (type) notification(type.Error);
        return originalAlert.apply(this, arguments);
      };
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
