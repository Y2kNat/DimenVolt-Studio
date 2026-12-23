// Feedback tátil das páginas do app (web e app Android/Capacitor).
//
// Cada ação tem seu próprio tipo/intensidade e só vibra onde faz sentido:
//   light / tap ....... toque leve (toggles, navegação, edição)
//   selection ......... tick curto (segmentos, opções, passos de stepper)
//   medium ............. impacto médio (adicionar/remover, calcular)
//   heavy .............. impacto forte (gerar PDF, ação primária)
//   step ............... transição de etapa (padrão duplo curto na web)
//   success ............ notificação de sucesso (PDF gerado, resultado seguro)
//   warning ............. notificação de atenção (validação bloqueou)
//   error ............... notificação de erro (falha real)
//
// No app Android usa @capacitor/haptics (ImpactStyle/NotificationType); no navegador
// usa a Vibration API (navigator.vibrate). Pode ser desligado com
// localStorage["dimenvolt-haptics"] = "off".
(function () {
  "use strict";

  var KEY = "dimenvolt-haptics";
  document.documentElement.classList.add("dv-haptics-managed");

  function enabled() {
    try {
      return localStorage.getItem(KEY) !== "off";
    } catch (e) {
      return true;
    }
  }

  function nativePlugin() {
    var Cap = window.capacitorExports && window.capacitorExports.Capacitor;
    if (!Cap || typeof Cap.isNativePlatform !== "function" || !Cap.isNativePlatform()) return null;
    var plugin = window.capacitorHaptics;
    return plugin && plugin.Haptics ? plugin : null;
  }

  function vibrate(pattern) {
    if (!enabled()) return;
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(pattern);
      } catch (e) {}
    }
  }

  function swallow(result) {
    if (result && typeof result.catch === "function") result.catch(function () {});
  }

  function impact(style, fallback) {
    if (!enabled()) return;
    var plugin = nativePlugin();
    if (plugin) {
      var styles = plugin.ImpactStyle;
      var value = styles ? styles[style] : null;
      if (value && typeof plugin.Haptics.impact === "function") {
        swallow(plugin.Haptics.impact({ style: value }));
        return;
      }
    }
    vibrate(fallback);
  }

  function notification(type, fallback) {
    if (!enabled()) return;
    var plugin = nativePlugin();
    if (plugin) {
      var types = plugin.NotificationType;
      var value = types ? types[type] : null;
      if (value && typeof plugin.Haptics.notification === "function") {
        swallow(plugin.Haptics.notification({ type: value }));
        return;
      }
    }
    vibrate(fallback);
  }

  function selection() {
    if (!enabled()) return;
    var plugin = nativePlugin();
    if (plugin && typeof plugin.Haptics.selectionChanged === "function") {
      swallow(plugin.Haptics.selectionChanged());
      return;
    }
    vibrate([5]);
  }

  window.DimenVoltHaptics = {
    enabled: enabled,

    // toque leve / clique em link, toggle, edição
    light: function () {
      impact("Light", [8]);
    },
    tap: function () {
      impact("Light", [8]);
    },

    // tick de seleção em segmentos, opções e steppers
    selection: selection,

    // impacto médio: adicionar/remover/calcular
    medium: function () {
      impact("Medium", [14]);
    },

    // impacto forte: gerar PDF e ações primárias
    heavy: function () {
      impact("Heavy", [22]);
    },

    // troca de etapa do fluxo (padrão duplo curto na web; impacto leve no app)
    step: function () {
      impact("Light", [8, 22, 8]);
    },

    // notificações
    success: function () {
      notification("Success", [10, 40, 16]);
    },
    warning: function () {
      notification("Warning", [14, 60, 14]);
    },
    error: function () {
      notification("Error", [24, 70, 24]);
    }
  };
})();
