// Persistência de rascunho em localStorage (Levantamento e Quadro).
//
// Formato salvo: { v: 1, savedAt: <epoch ms>, state: {...} }
// - load() valida versão/JSON e devolve null se os dados estiverem corrompidos.
// - createAutoSaver() debounceia as gravações e só salva depois de arm()
//   (para uma tela recém-aberta não sobrescrever um rascunho existente com o
//   estado vazio antes de o usuário escolher continuar ou iniciar).
// - flush() grava imediatamente em pagehide / visibilitychange (aba oculta).
(function () {
  "use strict";

  var VERSION = 1;
  var MAX_RAW_LENGTH = 600000;

  function keyOf(name) {
    return "dimenvolt-" + name + "-draft";
  }

  function load(name) {
    try {
      var raw = localStorage.getItem(keyOf(name));
      if (!raw || raw.length > MAX_RAW_LENGTH) return null;
      var data = JSON.parse(raw);
      if (!data || data.v !== VERSION || !data.state || typeof data.state !== "object") {
        return null;
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  function save(name, state) {
    try {
      localStorage.setItem(
        keyOf(name),
        JSON.stringify({ v: VERSION, savedAt: Date.now(), state: state })
      );
      return true;
    } catch (e) {
      return false;
    }
  }

  function clear(name) {
    try {
      localStorage.removeItem(keyOf(name));
    } catch (e) {}
  }

  function createAutoSaver(name, opts) {
    opts = opts || {};
    var delay = opts.delay || 350;
    var timer = null;
    var armed = false;

    function persist() {
      if (!armed) return false;
      return save(name, opts.getState());
    }

    function flush() {
      window.clearTimeout(timer);
      timer = null;
      return persist();
    }

    function schedule() {
      armed = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(function () {
        timer = null;
        persist();
      }, delay);
    }

    window.addEventListener("pagehide", function () {
      if (armed) flush();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden" && armed) flush();
    });

    return {
      schedule: schedule,
      arm: function () {
        armed = true;
      },
      isArmed: function () {
        return armed;
      },
      flush: flush,
      clear: function () {
        window.clearTimeout(timer);
        timer = null;
        armed = false;
        clear(name);
      }
    };
  }

  window.DimenVoltDraft = {
    KEY_PREFIX: "dimenvolt-",
    load: load,
    save: save,
    clear: clear,
    createAutoSaver: createAutoSaver
  };
})();
