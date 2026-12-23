// Comportamento compartilhado das páginas do app:
// tema claro/escuro (persistido), menu mobile, reveal ao rolar, teclado dos
// segmentados e micro-animações.
(function () {
  "use strict";

  var root = document.documentElement;
  var KEY = "dimenvolt-theme";

  root.classList.add("dv-js");

  function currentTheme() {
    return root.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function validTheme(value) {
    return value === "light" || value === "dark" ? value : null;
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function syncThemeChrome(theme) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#ffffff" : "#08090a");
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      var label = theme === "light" ? "Ativar tema escuro" : "Ativar tema claro";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  }

  var themeAnimTimer = null;

  function applyTheme(theme, animate) {
    if (animate && !prefersReducedMotion()) {
      root.classList.add("dv-theme-anim");
      window.clearTimeout(themeAnimTimer);
      themeAnimTimer = window.setTimeout(function () {
        root.classList.remove("dv-theme-anim");
        themeAnimTimer = null;
      }, 260);
    }
    root.setAttribute("data-theme", theme);
    syncThemeChrome(theme);
  }

  function haptic(name) {
    var h = window.DimenVoltHaptics;
    if (h && typeof h[name] === "function") h[name]();
  }

  function toggleTheme() {
    haptic("light");
    var next = currentTheme() === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(KEY, next);
    } catch (e) {}
    applyTheme(next, true);
  }

  // Se o script inline anti-flash não rodou (ou guardou valor inválido), resolve aqui.
  var initial = validTheme(root.getAttribute("data-theme"));
  if (!initial) {
    var saved = null;
    try {
      saved = validTheme(localStorage.getItem(KEY));
    } catch (e) {}
    var prefersLight =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    initial = saved || (prefersLight ? "light" : "dark");
    applyTheme(initial, false);
  } else {
    syncThemeChrome(initial);
  }

  document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
    btn.addEventListener("click", toggleTheme);
  });

  // Menu mobile
  var menuBtn = document.getElementById("menu-toggle");
  var nav = document.getElementById("nav-links");
  if (menuBtn && nav) {
    var setMenuState = function (open) {
      nav.classList.toggle("is-open", open);
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
      menuBtn.classList.toggle("is-active", open);
      var ic = menuBtn.querySelector(".dv-ic");
      if (ic && window.DimenVoltIcon) ic.innerHTML = window.DimenVoltIcon(open ? "x" : "menu");
    };
    menuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      haptic("light");
      var open = !nav.classList.contains("is-open");
      setMenuState(open);
      // teclado (Enter/Espaço): leva o foco para o primeiro link do menu
      if (open && e.detail === 0) {
        var first = nav.querySelector("a");
        if (first) first.focus();
      }
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        haptic("selection");
        setMenuState(false);
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open")) {
        setMenuState(false);
        menuBtn.focus();
      }
    });
    document.addEventListener("click", function (e) {
      if (!nav.classList.contains("is-open")) return;
      if (nav.contains(e.target) || menuBtn.contains(e.target)) return;
      setMenuState(false);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 860 && nav.classList.contains("is-open")) setMenuState(false);
    });
  }

  // Reveal ao rolar: só esconde os blocos depois que o observer está armado
  // (classe dv-reveal-ready), então falha/atraso do theme.js nunca esconde conteúdo.
  var reveals = document.querySelectorAll("[data-reveal]");
  if (reveals.length) {
    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
      reveals.forEach(function (el) {
        el.classList.add("is-revealed");
      });
    } else {
      root.classList.add("dv-reveal-ready");
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-revealed");
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: "0px 0px -32px 0px" }
      );
      reveals.forEach(function (el) {
        io.observe(el);
      });
    }
  }

  // Teclado nos grupos de opção (role="radiogroup" com botões role="radio")
  function syncTabindex(group, selector) {
    var btns = Array.prototype.slice.call(group.querySelectorAll(selector));
    var active = btns.find(function (b) {
      return b.classList.contains("is-active") && !b.disabled;
    });
    if (!active) {
      active = btns.find(function (b) {
        return !b.disabled;
      });
    }
    btns.forEach(function (b) {
      b.tabIndex = b === active ? 0 : -1;
    });
  }

  // Mantém padrão ARIA de radio: só o item ativo fica no Tab; setas trocam a seleção.
  window.DimenVoltSyncSeg = function (group) {
    if (!group) return;
    var selector = group.classList.contains("lv-doc-options")
      ? ".lv-doc-option"
      : group.classList.contains("qd-seg")
        ? ".qd-seg-btn"
        : ".lv-seg-btn";
    syncTabindex(group, selector);
  };

  function wireRadioGroup(group, selector) {
    syncTabindex(group, selector);
    group.addEventListener("click", function () {
      window.setTimeout(function () {
        syncTabindex(group, selector);
      }, 0);
    });
    group.addEventListener("keydown", function (e) {
      var keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
      if (keys.indexOf(e.key) === -1) return;
      var btns = Array.prototype.slice.call(group.querySelectorAll(selector)).filter(function (b) {
        return !b.disabled;
      });
      if (!btns.length) return;
      var active = group.querySelector(".is-active");
      var idx = btns.indexOf(active);
      var next = idx;
      if (idx < 0) {
        next = e.key === "ArrowLeft" || e.key === "ArrowUp" ? btns.length - 1 : 0;
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1 + btns.length) % btns.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + btns.length) % btns.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = btns.length - 1;
      e.preventDefault();
      btns[next].focus();
      btns[next].click();
    });
  }
  document.querySelectorAll(".lv-seg").forEach(function (group) {
    wireRadioGroup(group, ".lv-seg-btn");
  });
  document.querySelectorAll(".qd-seg").forEach(function (group) {
    wireRadioGroup(group, ".qd-seg-btn");
  });
  document.querySelectorAll(".lv-doc-options").forEach(function (group) {
    wireRadioGroup(group, ".lv-doc-option");
  });

  // Micro-animação de valores que mudam (usada por levantamento/quadro/calculadora)
  window.DimenVoltMotion = {
    reduced: prefersReducedMotion,
    bump: function (el) {
      if (!el || prefersReducedMotion()) return;
      if (typeof el.animate === "function") {
        if (el._dvBump) el._dvBump.cancel();
        el._dvBump = el.animate(
          [
            { opacity: 0.55, transform: "translateY(2px)" },
            { opacity: 1, transform: "none" }
          ],
          { duration: 160, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
        );
        return;
      }
      el.classList.remove("dv-bump");
      void el.offsetWidth;
      el.classList.add("dv-bump");
      window.clearTimeout(el._dvBumpTimer);
      el._dvBumpTimer = window.setTimeout(function () {
        el.classList.remove("dv-bump");
      }, 220);
    },
    replay: function (el, cls) {
      if (!el || prefersReducedMotion()) return;
      var klass = cls || "dv-enter";
      el.classList.remove(klass);
      void el.offsetWidth;
      el.classList.add(klass);
      window.clearTimeout(el._dvReplayTimer);
      el._dvReplayTimer = window.setTimeout(function () {
        el.classList.remove(klass);
      }, 540);
    },
    playOnce: function (el, cls, ms) {
      if (!el || prefersReducedMotion()) return;
      var klass = cls || "dv-enter";
      el.classList.remove(klass);
      void el.offsetWidth;
      el.classList.add(klass);
      window.clearTimeout(el._dvPlayTimer);
      el._dvPlayTimer = window.setTimeout(function () {
        el.classList.remove(klass);
      }, ms || 520);
    }
  };
})();
