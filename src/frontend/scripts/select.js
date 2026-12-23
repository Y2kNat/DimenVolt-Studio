// Substitui o picker nativo do sistema (que no Android abre a lista genérica de rádio)
// por uma gaveta de opções do próprio site, ancorada logo abaixo do campo.
//
// O <select> original permanece no DOM como fonte de verdade: valor, validação,
// form.reset() e os eventos input/change continuam funcionando para todo o código
// existente (e para a suíte de testes, que usa page.select()).
(function () {
  "use strict";

  var state = { select: null, btn: null, list: null };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function icon(name) {
    return window.DimenVoltIcon ? window.DimenVoltIcon(name) : "";
  }

  function labelFor(select) {
    if (select.labels && select.labels.length) {
      return String(select.labels[0].textContent || "").trim();
    }
    return String(select.getAttribute("aria-label") || select.getAttribute("name") || "").trim();
  }

  function listId(select) {
    return (select.id || "dv-select") + "-listbox";
  }

  function sync(select) {
    if (!select || !select._dvSelectWrap) return;
    var wrap = select._dvSelectWrap;
    var btn = wrap.querySelector(".dv-select-btn");
    var label = wrap.querySelector(".dv-select-value");
    var opt = select.options[select.selectedIndex];
    var text = opt ? opt.textContent : "";
    if (label) label.textContent = text;
    if (btn) {
      btn.disabled = !!select.disabled;
      var name = labelFor(select);
      btn.setAttribute("aria-label", name ? name + ": " + text : text);
    }
  }

  function close(restoreFocus) {
    if (!state.select) return;
    var select = state.select;
    var btn = state.btn;
    var list = state.list;
    state = { select: null, btn: null, list: null };
    if (list) {
      // fecha como gaveta: parte da altura atual (mesmo no meio da abertura) e recolhe até 0
      var currentHeight = list.getBoundingClientRect().height;
      list.style.height = currentHeight + "px";
      void list.offsetHeight;
      list.classList.remove("is-open");
      list.setAttribute("aria-hidden", "true");
      list.style.height = "0px";
      window.setTimeout(function () {
        if (list.parentNode && state.list !== list) {
          list.parentNode.removeChild(list);
        }
      }, 280);
    }
    if (btn) {
      btn.setAttribute("aria-expanded", "false");
      btn.removeAttribute("aria-activedescendant");
    }
    if (restoreFocus && btn && document.body.contains(btn)) {
      btn.focus({ preventScroll: true });
    }
    return select;
  }

  function setActive(li) {
    if (!li || !state.list) return;
    state.list.querySelectorAll(".dv-select-option.is-active").forEach(function (el) {
      el.classList.remove("is-active");
    });
    li.classList.add("is-active");
    if (state.btn) state.btn.setAttribute("aria-activedescendant", li.id);
    if (li.scrollIntoView) li.scrollIntoView({ block: "nearest" });
  }

  function position(select, btn, list) {
    var rect = btn.getBoundingClientRect();
    var margin = 8;
    var width = Math.min(Math.max(rect.width, 180), window.innerWidth - margin * 2);
    var left = Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin);
    var below = window.innerHeight - rect.bottom - margin;
    var above = rect.top - margin;
    var placeAbove = below < 180 && above > below;
    var space = Math.max(120, placeAbove ? above : below);
    list.style.width = width + "px";
    list.style.left = left + "px";
    list.style.maxHeight = Math.min(320, space) + "px";
    if (placeAbove) {
      list.style.top = "auto";
      list.style.bottom = window.innerHeight - rect.top + 4 + "px";
    } else {
      list.style.bottom = "auto";
      list.style.top = rect.bottom + 4 + "px";
    }
  }

  function choose(select, li) {
    if (!select || !li) return;
    // ignora cliques na lista enquanto ela está fechando (evita "lista fantasma")
    if (state.select !== select) return;
    var index = parseInt(li.getAttribute("data-index"), 10);
    var opt = select.options[index];
    if (!opt) return;
    var changed = select.selectedIndex !== index;
    select.selectedIndex = index;
    close(true);
    sync(select);
    if (changed) {
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function open(select) {
    if (state.select === select) return;
    close(false);
    var wrap = select._dvSelectWrap;
    if (!wrap) return;
    var btn = wrap.querySelector(".dv-select-btn");
    if (!btn) return;

    var list = document.createElement("ul");
    list.className = "dv-select-list";
    list.setAttribute("role", "listbox");
    list.id = listId(select);

    var html = "";
    for (var i = 0; i < select.options.length; i++) {
      var opt = select.options[i];
      if (opt.disabled) continue;
      var selected = i === select.selectedIndex;
      html +=
        '<li class="dv-select-option' +
        (selected ? " is-selected" : "") +
        '" role="option" id="' +
        list.id +
        "-opt-" +
        i +
        '" data-index="' +
        i +
        '" aria-selected="' +
        (selected ? "true" : "false") +
        '">' +
        '<span class="dv-select-option-text">' +
        escapeHtml(opt.textContent) +
        "</span>" +
        icon("check") +
        "</li>";
    }
    list.innerHTML = html;
    document.body.appendChild(list);

    state = { select: select, btn: btn, list: list };
    btn.setAttribute("aria-expanded", "true");
    btn.setAttribute("aria-controls", list.id);
    position(select, btn, list);

    // gaveta: mede a altura natural, parte de 0 e expande até o conteúdo
    var maxHeight = parseFloat(list.style.maxHeight) || 320;
    var contentHeight = Math.min(list.scrollHeight, maxHeight);
    list.style.height = "0px";
    void list.offsetHeight;
    list.classList.add("is-open");
    list.style.height = contentHeight + "px";

    var active = list.querySelector(".dv-select-option.is-selected") || list.querySelector(".dv-select-option");
    if (active) setActive(active);

    list.addEventListener("click", function (e) {
      if (state.select !== select) return;
      var li = e.target.closest(".dv-select-option");
      if (li) choose(select, li);
    });
    list.addEventListener("mousemove", function (e) {
      if (state.select !== select) return;
      var li = e.target.closest(".dv-select-option");
      if (li && !li.classList.contains("is-active")) setActive(li);
    });
  }

  function enhance(select) {
    if (select.dataset.dvSelect === "1") return;
    if (!select.parentNode) return;
    select.dataset.dvSelect = "1";

    var wrap = document.createElement("div");
    wrap.className = "dv-select-wrap";
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add("dv-select-native");
    select.setAttribute("tabindex", "-1");
    select.setAttribute("aria-hidden", "true");
    select._dvSelectWrap = wrap;

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dv-select-btn";
    btn.setAttribute("role", "combobox");
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML =
      '<span class="dv-select-value"></span>' +
      '<span class="dv-select-chevron">' +
      icon("chevron-down") +
      "</span>";
    wrap.appendChild(btn);

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (select.disabled) return;
      if (state.select === select) close(true);
      else open(select);
    });

    // clicar no <label> do campo abre a gaveta (em vez de focar o select oculto)
    if (select.labels && select.labels[0]) {
      select.labels[0].addEventListener("click", function (e) {
        e.preventDefault();
        if (select.disabled) return;
        btn.focus({ preventScroll: true });
        if (state.select === select) close(true);
        else open(select);
      });
    }

    btn.addEventListener("keydown", function (e) {
      var key = e.key;
      if (state.select !== select) {
        if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
          e.preventDefault();
          open(select);
        }
        return;
      }
      var items = Array.prototype.slice.call(state.list.querySelectorAll(".dv-select-option"));
      if (!items.length) return;
      var current = items.indexOf(state.list.querySelector(".dv-select-option.is-active"));
      if (current < 0) current = 0;
      if (key === "ArrowDown") {
        e.preventDefault();
        setActive(items[Math.min(items.length - 1, current + 1)]);
      } else if (key === "ArrowUp") {
        e.preventDefault();
        setActive(items[Math.max(0, current - 1)]);
      } else if (key === "Home") {
        e.preventDefault();
        setActive(items[0]);
      } else if (key === "End") {
        e.preventDefault();
        setActive(items[items.length - 1]);
      } else if (key === "Enter" || key === " ") {
        e.preventDefault();
        choose(select, items[current]);
      } else if (key === "Escape") {
        e.preventDefault();
        close(true);
      } else if (key === "Tab") {
        close(false);
      }
    });

    sync(select);
  }

  document.addEventListener(
    "pointerdown",
    function (e) {
      if (!state.select) return;
      if (state.list && state.list.contains(e.target)) return;
      if (state.btn && state.btn.contains(e.target)) return;
      close(false);
    },
    true
  );

  window.addEventListener(
    "scroll",
    function (e) {
      if (!state.select || e.target === state.list) return;
      position(state.select, state.btn, state.list);
    },
    true
  );

  window.addEventListener("resize", function () {
    if (state.select) position(state.select, state.btn, state.list);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && state.select) {
      e.preventDefault();
      close(true);
    }
  });

  // Mudanças programáticas no select (form.reset, JS) mantêm o rótulo sincronizado.
  document.addEventListener(
    "change",
    function (e) {
      var t = e.target;
      if (t && t.matches && t.matches("select.dv-select-native")) {
        sync(t);
        if (state.select === t) close(false);
      }
    },
    true
  );

  window.DimenVoltSelects = {
    refresh: function (select) {
      if (select) sync(select);
      else {
        document.querySelectorAll("select.dv-select-native").forEach(sync);
      }
    },
    close: function () {
      close(false);
    }
  };

  function init() {
    document.querySelectorAll("select").forEach(function (select) {
      enhance(select);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
