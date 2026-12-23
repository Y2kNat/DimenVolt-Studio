(function () {
  "use strict";

  var STEP_LABELS = [
    "",
    "Etapa 1 · Dados do quadro",
    "Etapa 2 · Circuitos",
    "Etapa 3 · Revisão e PDF"
  ];

  var TIPOS = [
    "Iluminação",
    "TUG",
    "TUE",
    "Chuveiro",
    "Ar-condicionado",
    "Forno",
    "Outro"
  ];

  var FASES = ["L1", "L2", "L3", "N/A"];

  var SISTEMA_FASES = {
    "Monofásico": ["L1"],
    "Bifásico": ["L1", "L2"],
    "Trifásico": ["L1", "L2", "L3"]
  };

  function tensaoVolts(tensao) {
    return parseInt(String(tensao).replace("V", ""), 10) || 127;
  }

  function blankCircuit() {
    return {
      id: "",
      descricao: "",
      tipo: "Iluminação",
      potencia: 0,
      corrente: 0,
      disjuntor: 0,
      fase: "L1"
    };
  }

  var state = {
    step: 0,
    quadro: {
      identificacao: "",
      tensao: "127V",
      sistema: "Monofásico"
    },
    circuits: [],
    editingIndex: -1
  };

  var els = {
    progress: document.getElementById("qdProgress"),
    progressFill: document.getElementById("qdProgressFill"),
    progressLabel: document.getElementById("qdProgressLabel"),
    identificacao: document.getElementById("qdIdentificacao"),
    identificacaoHint: document.getElementById("qdIdentificacaoHint"),
    circuitsRoot: document.getElementById("circuitsRoot"),
    circuitosHint: document.getElementById("circuitosHint"),
    formCircuito: document.getElementById("formCircuito"),
    circId: document.getElementById("circId"),
    circDescricao: document.getElementById("circDescricao"),
    circTipo: document.getElementById("circTipo"),
    circPotencia: document.getElementById("circPotencia"),
    circCorrente: document.getElementById("circCorrente"),
    circCorrenteSub: document.getElementById("circCorrenteSub"),
    circDisjuntor: document.getElementById("circDisjuntor"),
    btnAddCircuit: document.getElementById("btnAddCircuit"),
    btnCancelEdit: document.getElementById("btnCancelEdit"),
    qdVisualRoot: document.getElementById("qdVisualRoot"),
    qdSummaryRoot: document.getElementById("qdSummaryRoot"),
    qdBalanceRoot: document.getElementById("qdBalanceRoot"),
    qdTableRoot: document.getElementById("qdTableRoot"),
    pdfStatus: document.getElementById("pdfStatus"),
    btnPdf: document.getElementById("btnPdf"),
    draftNotice: document.getElementById("draftNotice"),
    draftNoticeMeta: document.getElementById("draftNoticeMeta"),
    btnResumeDraft: document.getElementById("btnResumeDraft")
  };

  /* ---------- Rascunho em localStorage ---------- */
  var DRAFT_NAME = "quadro";
  var draftSaver = window.DimenVoltDraft
    ? window.DimenVoltDraft.createAutoSaver(DRAFT_NAME, { getState: serializeDraft, delay: 350 })
    : null;
  var pendingDraft = window.DimenVoltDraft ? window.DimenVoltDraft.load(DRAFT_NAME) : null;
  var draftNoticeVisible = !!pendingDraft;
  var hasStoredDraft = !!pendingDraft;

  function scheduleDraftSave() {
    hasStoredDraft = true;
    if (draftSaver) draftSaver.schedule();
    updateDraftUi();
  }

  function draftMetaText(draft) {
    var saved = draft && draft.state ? draft.state : {};
    var circuits = Array.isArray(saved.circuits) ? saved.circuits.length : 0;
    var id = saved.quadro && saved.quadro.identificacao ? String(saved.quadro.identificacao) : "Quadro";
    var when;
    try {
      when = new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date(draft.savedAt || Date.now()));
    } catch (e) {
      when = new Date(draft.savedAt || Date.now()).toLocaleString("pt-BR");
    }
    var parts = [id];
    parts.push(circuits === 1 ? "1 circuito" : circuits + " circuitos");
    parts.push("salvo em " + when);
    return parts.join(" · ");
  }

  function updateDraftUi() {
    if (els.draftNotice) {
      els.draftNotice.hidden = !draftNoticeVisible;
      if (els.draftNoticeMeta) {
        els.draftNoticeMeta.textContent =
          draftNoticeVisible && pendingDraft ? draftMetaText(pendingDraft) : "";
      }
    }
    document.querySelectorAll("[data-clear-draft]").forEach(function (btn) {
      btn.hidden = !hasStoredDraft;
    });
  }

  function serializeDraft() {
    return {
      step: state.step,
      quadro: {
        identificacao: state.quadro.identificacao || "",
        tensao: state.quadro.tensao,
        sistema: state.quadro.sistema
      },
      circuits: state.circuits.map(function (c) {
        return {
          id: String(c.id || "").slice(0, 20),
          descricao: String(c.descricao || "").slice(0, 80),
          tipo: c.tipo,
          potencia: num(c.potencia),
          corrente: num(c.corrente),
          disjuntor: num(c.disjuntor),
          fase: c.fase || "L1"
        };
      })
    };
  }

  function restoreDraftState(saved) {
    if (!saved || typeof saved !== "object") return false;
    var q = saved.quadro || {};
    var tensao = ["127V", "220V", "380V"].indexOf(q.tensao) !== -1 ? q.tensao : "127V";
    var sistema = ["Monofásico", "Bifásico", "Trifásico"].indexOf(q.sistema) !== -1 ? q.sistema : "Monofásico";
    state.quadro = {
      identificacao: String(q.identificacao || "").slice(0, 40),
      tensao: tensao,
      sistema: sistema
    };
    var list = Array.isArray(saved.circuits) ? saved.circuits.slice(0, 200) : [];
    state.circuits = list.map(function (c) {
      var tipo = TIPOS.indexOf(c && c.tipo) !== -1 ? c.tipo : "Iluminação";
      var fase = FASES.indexOf(c && c.fase) !== -1 ? c.fase : "L1";
      return {
        id: String((c && c.id) || "").slice(0, 20),
        descricao: String((c && c.descricao) || "").slice(0, 80),
        tipo: tipo,
        potencia: Math.min(100000000, Math.max(0, num(c && c.potencia))),
        corrente: Math.min(1000000, Math.max(0, num(c && c.corrente))),
        disjuntor: Math.min(10000, Math.max(0, num(c && c.disjuntor))),
        fase: fase
      };
    }).filter(function (c) {
      return !!c.id;
    });
    state.editingIndex = -1;
    state.step = clampStep(saved.step);
    return true;
  }

  function clampStep(value) {
    var n = Math.round(num(value));
    if (n < 0) n = 0;
    if (n > 3) n = 3;
    return n;
  }

  function showStepImmediately(step) {
    var target = document.querySelector('.qd-panel[data-step="' + step + '"]');
    if (!target) return;
    document.querySelectorAll(".qd-panel").forEach(function (panel) {
      panel.classList.remove("is-active", "is-exit");
      panel.hidden = panel !== target;
    });
    target.classList.add("is-active");
    if (step !== 0) {
      var step0 = document.querySelector('.qd-panel[data-step="0"]');
      if (step0) step0.dataset.seen = "1";
    }
    state.step = step;
    updateProgress(step);
    if (step === 1) initSegPills();
    if (step === 2) {
      renderCircuits({ stagger: true });
      syncFaseSeg(state.editingIndex >= 0 ? currentFase() : null);
      updateCurrentEstimate();
      initSegPills();
    }
    if (step === 3) renderRevisao(true);
  }

  function applyDraft(draft) {
    if (!draft || draft.v !== 1 || !draft.state) return;
    if (!restoreDraftState(draft.state)) return;
    pendingDraft = null;
    draftNoticeVisible = false;
    if (draftSaver) draftSaver.arm();
    els.identificacao.value = state.quadro.identificacao;
    els.identificacao.classList.remove("is-invalid");
    els.identificacao.removeAttribute("aria-invalid");
    hideHint(els.identificacaoHint);
    hideHint(els.circuitosHint);
    setSeg("tensao", state.quadro.tensao);
    setSeg("sistema", state.quadro.sistema);
    syncFaseSeg();
    updateDraftUi();
    showStepImmediately(state.step);
    toast("Rascunho restaurado.");
  }

  function resetQuadro() {
    state.step = 0;
    state.quadro = { identificacao: "", tensao: "127V", sistema: "Monofásico" };
    state.circuits = [];
    state.editingIndex = -1;
    els.identificacao.value = "";
    els.identificacao.classList.remove("is-invalid");
    els.identificacao.removeAttribute("aria-invalid");
    hideHint(els.identificacaoHint);
    hideHint(els.circuitosHint);
    setSeg("tensao", "127V");
    setSeg("sistema", "Monofásico");
    resetCircuitForm();
    els.circuitsRoot.innerHTML = "";
    els.qdVisualRoot.innerHTML = "";
    els.qdSummaryRoot.innerHTML = "";
    els.qdBalanceRoot.innerHTML = "";
    els.qdTableRoot.innerHTML = "";
    invalidatePdfState();
    pendingDraft = null;
    draftNoticeVisible = false;
    hasStoredDraft = false;
    updateDraftUi();
    showStepImmediately(0);
  }

  function clearDraftAndReset() {
    if (!window.confirm("Limpar os dados salvos do quadro?")) return;
    if (draftSaver) draftSaver.clear();
    resetQuadro();
    toast("Dados salvos removidos.");
  }

  function initDraft() {
    updateDraftUi();
    if (els.btnResumeDraft) {
      els.btnResumeDraft.addEventListener("click", function () {
        if (pendingDraft) applyDraft(pendingDraft);
      });
    }
    document.querySelectorAll("[data-clear-draft]").forEach(function (btn) {
      btn.addEventListener("click", clearDraftAndReset);
    });
  }

  function num(value) {
    var n = parseFloat(String(value).replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }

  function formatNumber(value, digits) {
    return Number(value || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
  }

  function formatCurrent(value) {
    return formatNumber(value, 2) + " A";
  }

  function formatPower(w) {
    return formatNumber(w, 0) + " W";
  }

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

  function haptic(name) {
    var h = window.DimenVoltHaptics;
    if (h && typeof h[name] === "function") h[name]();
  }

  var navToken = 0;
  var invalidTimers = new WeakMap();
  var pdfReqSeq = 0;

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "instant" : "smooth" });
  }

  // O tremido visual é temporário, mas aria-invalid permanece até o campo ser corrigido.
  function markInvalid(el, ms) {
    if (!el) return;
    var pending = invalidTimers.get(el);
    if (pending) window.clearTimeout(pending);
    el.classList.remove("is-invalid");
    void el.offsetWidth;
    el.classList.add("is-invalid");
    el.setAttribute("aria-invalid", "true");
    invalidTimers.set(el, window.setTimeout(function () {
      el.classList.remove("is-invalid");
      invalidTimers.delete(el);
    }, ms || 600));
  }

  function clearInvalid(el) {
    if (!el) return;
    var pending = invalidTimers.get(el);
    if (pending) window.clearTimeout(pending);
    el.classList.remove("is-invalid");
    el.removeAttribute("aria-invalid");
  }

  var PDF_FIELD_LABELS = {
    circuits: "Circuito",
    potencia: "Potência",
    corrente: "Corrente",
    correnteInformada: "Corrente informada",
    disjuntor: "Disjuntor",
    fase: "Fase",
    id: "Identificação",
    descricao: "Descrição",
    tipo: "Tipo",
    quadro: "Dados do quadro",
    identificacao: "Identificação do quadro",
    tensao: "Tensão",
    sistema: "Sistema",
    totals: "Totais",
    balance: "Balanceamento"
  };

  function prettyPdfError(message) {
    var msg = String(message || "");
    var m = msg.match(/^(Campo [^:]+):\s*(.+)$/);
    if (!m) return msg;
    var field = m[2].split(".")[0].split("[")[0].trim();
    var label = PDF_FIELD_LABELS[field];
    return label ? m[1] + ": " + label : msg;
  }

  function setPdfButton(mode) {
    var label = els.btnPdf ? els.btnPdf.querySelector(".qd-btn-label") : null;
    var tag = els.btnPdf ? els.btnPdf.querySelector("[data-pdf-tag]") : null;
    if (!label || !tag) return;
    if (mode === "loading") {
      label.textContent = "Gerando documento…";
      tag.textContent = "PDF";
    } else if (mode === "ok") {
      label.textContent = "Quadro pronto";
      tag.textContent = "OK";
    } else {
      label.textContent = "Gerar documento";
      tag.textContent = "PDF";
    }
  }

  function invalidatePdfState() {
    pdfReqSeq++;
    if (els.pdfStatus) {
      els.pdfStatus.classList.remove("is-ok", "is-error");
      els.pdfStatus.textContent = "";
    }
    if (els.btnPdf) {
      els.btnPdf.classList.remove("is-ok", "is-loading");
      els.btnPdf.disabled = false;
      els.btnPdf.setAttribute("aria-busy", "false");
      setPdfButton("idle");
    }
  }



  var toastEl = null;
  var toastTimer = null;

  function toast(message, type) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "qd-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      toastEl.setAttribute("aria-atomic", "true");
      document.body.appendChild(toastEl);
      void toastEl.offsetWidth;
    }
    toastEl.textContent = message;
    toastEl.classList.toggle("is-error", type === "error");
    toastEl.classList.add("is-show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove("is-show");
    }, 3200);
  }

  function showHint(el) {
    if (!el) return;
    el.hidden = false;
    el.classList.remove("is-shown");
    void el.offsetWidth;
    el.classList.add("is-shown");
  }

  function hideHint(el) {
    if (!el) return;
    el.hidden = true;
    el.classList.remove("is-shown");
  }



  function updateProgress(step) {
    var show = step > 0;
    els.progress.hidden = !show;
    if (!show) return;
    var pct = ((step - 1) / 2) * 100;
    els.progressFill.style.transform = "scaleX(" + pct / 100 + ")";
    els.progressLabel.textContent = STEP_LABELS[step] || "";
    document.querySelectorAll(".qd-progress-node").forEach(function (node) {
      var n = parseInt(node.getAttribute("data-node"), 10);
      node.classList.toggle("is-done", n < step);
      node.classList.toggle("is-current", n === step);
    });
  }

  function goToStep(next) {
    var current = document.querySelector(".qd-panel.is-active");
    var target = document.querySelector('.qd-panel[data-step="' + next + '"]');
    if (!target || next === state.step) return;

    var stage = document.getElementById("qdStage");
    if (stage) stage.setAttribute("data-dir", next > state.step ? "forward" : "back");
    var step0 = document.querySelector('.qd-panel[data-step="0"]');
    if (step0 && state.step === 0) step0.dataset.seen = "1";
    var token = ++navToken;

    function activate() {
      haptic("step");
      document.querySelectorAll(".qd-panel").forEach(function (panel) {
        panel.classList.remove("is-active", "is-exit");
        panel.hidden = true;
      });
      target.hidden = false;
      target.classList.add("is-active");
      if (next === 0) {
        if (target.dataset.seen === "1") target.classList.add("is-revisited");
        target.dataset.seen = "1";
      }
      if (next === 1) initSegPills();
      if (next === 2) {
        renderCircuits({ stagger: true });
        syncFaseSeg(state.editingIndex >= 0 ? currentFase() : null);
        updateCurrentEstimate();
        initSegPills();
      }
      if (next === 3) renderRevisao(true);
      state.step = next;
      updateProgress(next);
      scheduleDraftSave();
      scrollToTop();
      var title = target.querySelector("h1, h2");
      if (title) {
        title.setAttribute("tabindex", "-1");
        title.focus({ preventScroll: true });
      }
    }

    // mantém .is-active durante a saída para o layout não saltar
    if (current && !current.hidden && !prefersReducedMotion()) {
      current.classList.add("is-exit");
      window.setTimeout(function () {
        if (token !== navToken) return;
        current.classList.remove("is-active", "is-exit");
        current.hidden = true;
        activate();
      }, 110);
    } else {
      activate();
    }
  }

  function validateDados() {
    var id = (els.identificacao.value || "").trim();
    state.quadro.identificacao = id;
    if (!id) {
      haptic("warning");
      markInvalid(els.identificacao);
      els.identificacao.focus();
      showHint(els.identificacaoHint);
      toast("Informe a identificação do quadro para continuar.", "error");
      return false;
    }
    hideHint(els.identificacaoHint);
    return true;
  }

  function tryNext() {
    if (state.step === 1 && !validateDados()) return;
    if (state.step === 2 && state.circuits.length < 1) {
      haptic("warning");
      showHint(els.circuitosHint);
      toast("Adicione ao menos um circuito para continuar.", "error");
      return;
    }
    hideHint(els.circuitosHint);
    goToStep(state.step + 1);
  }

  function tryBack() {
    if (state.step <= 0) return;
    goToStep(state.step - 1);
  }



  function circuitCurrent(circuit) {
    if (num(circuit.corrente) > 0) return num(circuit.corrente);
    return num(circuit.potencia) / tensaoVolts(state.quadro.tensao);
  }

  function estimated(circuit) {
    return num(circuit.corrente) <= 0;
  }

  function computeTotals() {
    var potencia = 0;
    var corrente = 0;
    var disjuntores = 0;
    var fasesSet = [];
    state.circuits.forEach(function (c) {
      potencia += num(c.potencia);
      corrente += circuitCurrent(c);
      if (num(c.disjuntor) > 0) disjuntores++;
      if (c.fase && c.fase !== "N/A" && fasesSet.indexOf(c.fase) === -1) {
        fasesSet.push(c.fase);
      }
    });
    fasesSet.sort(function (a, b) {
      return FASES.indexOf(a) - FASES.indexOf(b);
    });
    return {
      circuitos: state.circuits.length,
      potencia: potencia,
      corrente: corrente,
      disjuntores: disjuntores,
      fases: fasesSet
    };
  }

  function computeBalance() {
    var systemFases = SISTEMA_FASES[state.quadro.sistema] || ["L1"];
    var powerByPhase = {};
    var countByPhase = {};
    systemFases.forEach(function (f) {
      powerByPhase[f] = 0;
      countByPhase[f] = 0;
    });
    var outOfSystem = [];
    state.circuits.forEach(function (c) {
      var fase = c.fase;
      if (fase === "N/A") return;
      if (powerByPhase[fase] === undefined) {
        if (outOfSystem.indexOf(fase) === -1) outOfSystem.push(fase);
        return;
      }
      powerByPhase[fase] += num(c.potencia);
      countByPhase[fase]++;
    });

    var phases = systemFases.map(function (f) {
      return { fase: f, potencia: powerByPhase[f], circuitos: countByPhase[f] };
    });

    var used = phases.filter(function (p) { return p.circuitos > 0; });
    var balanced = systemFases.length === 1;

    if (outOfSystem.length) {
      balanced = false;
    } else if (used.length === systemFases.length) {
      var powers = used.map(function (p) { return p.potencia; });
      var maxP = Math.max.apply(null, powers);
      var minP = Math.min.apply(null, powers);
      balanced = maxP <= minP * 1.5;
    } else {
      balanced = false;
    }

    return {
      status: balanced ? "balanced" : "unbalanced",
      phases: phases,
      outOfSystem: outOfSystem
    };
  }



  function readCircuitForm() {
    return {
      id: (els.circId.value || "").trim(),
      descricao: (els.circDescricao.value || "").trim(),
      tipo: els.circTipo.value || "Iluminação",
      potencia: num(els.circPotencia.value),
      corrente: num(els.circCorrente.value),
      disjuntor: num(els.circDisjuntor.value),
      fase: currentFase()
    };
  }

  function currentFase() {
    var active = document.querySelector('.qd-seg[data-group="fase"] .qd-seg-btn.is-active');
    return active ? active.getAttribute("data-value") : "L1";
  }

  function validateCircuit(circuit) {
    var fail = function (message, el) {
      haptic("warning");
      toast(message, "error");
      markInvalid(el);
      el.focus();
      return false;
    };
    if (!circuit.id) {
      return fail("Informe a identificação do circuito (ex.: C1).", els.circId);
    }
    var duplicado = state.circuits.some(function (c, i) {
      return i !== state.editingIndex && String(c.id).toLowerCase() === circuit.id.toLowerCase();
    });
    if (duplicado) {
      return fail("Já existe um circuito com esta identificação.", els.circId);
    }
    if (!circuit.descricao) {
      return fail("Informe a descrição do circuito (ex.: Iluminação).", els.circDescricao);
    }
    if (circuit.potencia <= 0) {
      return fail("Informe a potência do circuito em watts.", els.circPotencia);
    }
    if (circuit.potencia > 100000000) {
      return fail("A potência máxima permitida é 100.000.000 W.", els.circPotencia);
    }
    if (!Number.isInteger(circuit.potencia)) {
      return fail("Informe a potência em watts como número inteiro.", els.circPotencia);
    }
    if (circuit.corrente < 0 || circuit.corrente > 1000000) {
      return fail("A corrente deve estar entre 0 e 1.000.000 A.", els.circCorrente);
    }
    if (circuit.disjuntor < 0 || circuit.disjuntor > 10000) {
      return fail("O disjuntor deve estar entre 0 e 10.000 A.", els.circDisjuntor);
    }
    if (!Number.isInteger(circuit.disjuntor)) {
      return fail("Informe o disjuntor em ampères como número inteiro (ou deixe vazio).", els.circDisjuntor);
    }
    return true;
  }

  function addCircuit() {
    var circuit = readCircuitForm();
    if (!validateCircuit(circuit)) return;

    // Limites do documento (mesmos do validador do PDF), verificados antes de aceitar
    var tentative = state.circuits.slice();
    if (state.editingIndex >= 0) tentative[state.editingIndex] = circuit;
    else tentative.push(circuit);
    if (tentative.length > 200) {
      haptic("warning");
      toast("O quadro atingiu o limite de 200 circuitos.", "error");
      return;
    }
    var totalPot = tentative.reduce(function (acc, c) { return acc + num(c.potencia); }, 0);
    if (totalPot > 100000000) {
      haptic("warning");
      toast("A potência total do quadro excede 100.000.000 W.", "error");
      return;
    }
    var totalCur = tentative.reduce(function (acc, c) { return acc + circuitCurrent(c); }, 0);
    if (totalCur > 1000000) {
      haptic("warning");
      toast("A corrente total do quadro excede 1.000.000 A.", "error");
      return;
    }

    haptic("medium");
    var changedIndex;
    if (state.editingIndex >= 0) {
      changedIndex = state.editingIndex;
      state.circuits[changedIndex] = circuit;
      state.editingIndex = -1;
      toast("Circuito atualizado.");
    } else {
      state.circuits.push(circuit);
      changedIndex = state.circuits.length - 1;
      toast("Circuito adicionado.");
    }
    resetCircuitForm();
    renderCircuits({ enterIndex: changedIndex });
    invalidatePdfState();
    scheduleDraftSave();
  }

  function resetCircuitForm() {
    els.formCircuito.reset();
    els.circId.value = "";
    els.circDescricao.value = "";
    els.circTipo.value = "Iluminação";
    els.circPotencia.value = "";
    els.circCorrente.value = "";
    els.circDisjuntor.value = "";
    [els.circId, els.circDescricao, els.circPotencia, els.circCorrente, els.circDisjuntor].forEach(clearInvalid);
    syncFaseSeg();
    els.btnAddCircuit.textContent = "+ Adicionar circuito";
    els.btnCancelEdit.hidden = true;
    if (window.DimenVoltSelects) window.DimenVoltSelects.refresh(els.circTipo);
    updateCurrentEstimate();
    els.circId.focus();
  }

  function editCircuit(index) {
    var circuit = state.circuits[index];
    if (!circuit) return;
    haptic("light");
    state.editingIndex = index;
    els.circId.value = circuit.id;
    els.circDescricao.value = circuit.descricao;
    els.circTipo.value = circuit.tipo;
    if (window.DimenVoltSelects) window.DimenVoltSelects.refresh(els.circTipo);
    els.circPotencia.value = circuit.potencia ? String(circuit.potencia) : "";
    els.circCorrente.value = circuit.corrente ? String(circuit.corrente) : "";
    els.circDisjuntor.value = circuit.disjuntor ? String(circuit.disjuntor) : "";
    // mantém a fase original visível/editável mesmo que ela esteja fora do sistema atual
    syncFaseSeg(circuit.fase || "L1");
    setSeg("fase", circuit.fase || "L1");
    els.btnAddCircuit.textContent = "Salvar alterações";
    els.btnCancelEdit.hidden = false;
    updateCurrentEstimate();
    renderCircuits();
    invalidatePdfState();
    scrollToTop();
  }

  function cancelEdit() {
    haptic("light");
    state.editingIndex = -1;
    resetCircuitForm();
    renderCircuits();
    invalidatePdfState();
    scheduleDraftSave();
    toast("Edição cancelada.");
  }

  function removeCircuit(index) {
    haptic("medium");
    state.circuits.splice(index, 1);
    if (state.editingIndex === index) {
      state.editingIndex = -1;
      resetCircuitForm();
    } else if (state.editingIndex > index) {
      state.editingIndex--;
    }
    renderCircuits();
    invalidatePdfState();
    scheduleDraftSave();
    toast("Circuito removido.");
  }



  function renderCircuits(opts) {
    opts = opts || {};
    if (state.circuits.length) hideHint(els.circuitosHint);
    if (!state.circuits.length) {
      els.circuitsRoot.innerHTML =
        '<p class="qd-empty">' + icon("layout-grid") + " Nenhum circuito adicionado ainda. Use o formulário acima.</p>";
      return;
    }
    els.circuitsRoot.innerHTML =
      '<div class="qd-circuit-list-head"><strong>Circuitos</strong><span>' +
      formatNumber(state.circuits.length) + "</span></div>" +
      '<div class="qd-circuit-list">' +
      state.circuits.map(function (c, i) {
        var isEditing = i === state.editingIndex;
        var isEntering = opts.stagger || i === opts.enterIndex;
        var cls = "qd-circuit" +
          (isEditing ? " is-editing" : "") +
          (isEntering && !isEditing ? " is-entering" : "");
        return (
          '<article class="' + cls + '" data-index="' + i + '" style="--i:' + Math.min(i, 6) + '">' +
            '<div class="qd-circuit-head">' +
              '<strong class="qd-circuit-id">' + escapeHtml(c.id || "C?") + "</strong>" +
              '<span class="qd-badge">' + escapeHtml(c.tipo) + "</span>" +
            "</div>" +
            '<p class="qd-circuit-desc">' + (escapeHtml(c.descricao) || "—") + "</p>" +
            '<dl class="qd-circuit-meta">' +
              "<div><dt>Potência</dt><dd>" + formatPower(c.potencia) + "</dd></div>" +
              "<div><dt>Corrente</dt><dd>" + formatCurrent(circuitCurrent(c)) +
                (estimated(c) ? ' <em>est.</em>' : "") + "</dd></div>" +
              "<div><dt>Disjuntor</dt><dd>" + (num(c.disjuntor) > 0 ? formatNumber(c.disjuntor) + " A" : "—") + "</dd></div>" +
              "<div><dt>Fase</dt><dd>" + escapeHtml(c.fase || "N/A") + "</dd></div>" +
            "</dl>" +
            '<div class="qd-circuit-actions-row">' +
              '<button type="button" class="dv-btn dv-btn-sm dv-btn-ghost" data-action="edit" aria-label="Editar circuito ' + escapeHtml(c.id || "C?") + '">' + icon("edit") + " Editar</button>" +
              '<button type="button" class="dv-btn dv-btn-sm dv-btn-danger" data-action="remove" aria-label="Remover circuito ' + escapeHtml(c.id || "C?") + '">' + icon("trash") + " Remover</button>" +
            "</div>" +
          "</article>"
        );
      }).join("") +
      "</div>";
  }

  function renderRevisao(animate) {
    renderVisual(animate);
    renderSummary(animate);
    renderBalance();
    renderTable(animate);
  }

  function renderVisual(animate) {
    var t = computeTotals();
    var rows = state.circuits.map(function (c, i) {
      var fase = c.fase || "N/A";
      return (
        "<tr style='--i:" + Math.min(i, 8) + "'>" +
          "<td class='qd-vis-pos'>" + String(i + 1).padStart(2, "0") + "</td>" +
          "<td class='qd-vis-id'><strong>" + escapeHtml(c.id || "C?") + "</strong><span>" + escapeHtml(c.descricao || c.tipo) + "</span></td>" +
          "<td class='qd-vis-breaker'>" + (num(c.disjuntor) > 0 ? formatNumber(c.disjuntor) + " A" : "—") + "</td>" +
          "<td class='qd-vis-phase'>" +
            '<span class="qd-phase" data-fase="' + escapeHtml(fase) + '" title="Fase ' + escapeHtml(fase) + '">' +
              "<i></i><i></i><i></i><b>" + escapeHtml(fase) + "</b>" +
            "</span>" +
          "</td>" +
        "</tr>"
      );
    }).join("");

    els.qdVisualRoot.innerHTML =
      '<section class="qd-visual' + (animate ? " is-entering" : "") + '">' +
        '<div class="qd-visual-head">' +
          '<div class="qd-visual-title"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><strong>' + escapeHtml(state.quadro.identificacao || "Quadro") + "</strong></div>" +
          '<span class="qd-visual-meta">' + escapeHtml(state.quadro.sistema) + " · " + escapeHtml(state.quadro.tensao) + "</span>" +
        "</div>" +
        '<div class="qd-visual-body"><table class="qd-visual-table"><caption class="dv-sr-only">Representação dos circuitos do quadro</caption><thead><tr><th scope="col">Nº</th><th scope="col">Circuito</th><th scope="col">Disj.</th><th scope="col">Fase</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
        '<div class="qd-visual-foot"><span>' + (t.circuitos === 1 ? "1 circuito" : formatNumber(t.circuitos) + " circuitos") + "</span><span>" + formatPower(t.potencia) + "</span></div>" +
      "</section>";
  }

  function renderSummary(animate) {
    var t = computeTotals();
    els.qdSummaryRoot.classList.toggle("is-entering", !!animate);
    els.qdSummaryRoot.innerHTML =
      statHtml("Circuitos", formatNumber(t.circuitos), "", 0) +
      statHtml("Potência instalada", formatNumber(t.potencia, 0), "W", 1) +
      statHtml("Corrente estimada", formatNumber(t.corrente, 1), "A", 2) +
      statHtml("Disjuntores", formatNumber(t.disjuntores), "", 3) +
      statHtml("Fases utilizadas", t.fases.length ? t.fases.join(" · ") : "—", "", 4);
  }

  function statHtml(label, value, unit, index) {
    return (
      '<article class="qd-stat" style="--i:' + Math.min(index || 0, 4) + '">' +
        "<span>" + escapeHtml(label) + "</span>" +
        "<strong>" + escapeHtml(String(value)) +
          (unit ? "<em>" + escapeHtml(unit) + "</em>" : "") +
        "</strong>" +
      "</article>"
    );
  }

  // Mantém os nós do balanceamento e anima só a transição das barras (sem recriar tudo).
  function renderBalance() {
    var b = computeBalance();
    var maxP = Math.max.apply(null, b.phases.map(function (p) { return p.potencia; }).concat([0]));
    var root = els.qdBalanceRoot;
    var section = root.querySelector(".qd-balance");
    if (!section) {
      root.innerHTML =
        '<section class="qd-balance">' +
          '<header><span>Balanceamento</span><small>por fase</small></header>' +
          '<div class="qd-bal-list"></div>' +
          '<div class="qd-bal-note"></div>' +
        "</section>";
      section = root.firstElementChild;
    }
    var list = section.querySelector(".qd-bal-list");
    var wanted = b.phases.map(function (p) { return p.fase; });
    Array.prototype.slice.call(list.children).forEach(function (row) {
      if (wanted.indexOf(row.getAttribute("data-fase")) === -1) row.remove();
    });
    b.phases.forEach(function (p) {
      var row = list.querySelector('.qd-bal-row[data-fase="' + p.fase + '"]');
      var isNew = !row;
      if (!row) {
        row = document.createElement("div");
        row.className = "qd-bal-row";
        row.setAttribute("data-fase", p.fase);
        row.innerHTML =
          '<span class="qd-bal-fase">' + escapeHtml(p.fase) + "</span>" +
          '<span class="qd-bal-track" aria-hidden="true"><i></i></span>' +
          '<span class="qd-bal-meta"></span>';
        list.appendChild(row);
      }
      var ratio = maxP > 0 ? p.potencia / maxP : 0;
      var isMax = maxP > 0 && p.potencia === maxP;
      row.classList.toggle("is-max", isMax);
      row.querySelector(".qd-bal-meta").textContent =
        (p.circuitos === 1 ? "1 circuito" : p.circuitos + " circuitos") + " · " + formatPower(p.potencia);
      var bar = row.querySelector("i");
      var apply = function () {
        bar.style.transform = "scaleX(" + ratio.toFixed(3) + ")";
      };
      if (isNew) window.requestAnimationFrame(apply);
      else apply();
    });

    var noteText =
      b.status === "balanced"
        ? "Distribuição de cargas equilibrada"
        : b.outOfSystem.length
          ? "Distribuição de cargas desequilibrada — " +
            (b.outOfSystem.length === 1 ? "fase fora do sistema selecionado: " : "fases fora do sistema selecionado: ") +
            b.outOfSystem.join(", ")
          : "Distribuição de cargas desequilibrada";
    var note = section.querySelector(".qd-bal-note");
    note.className = "qd-bal-note " + (b.status === "balanced" ? "is-ok" : "is-warn");
    note.innerHTML = icon(b.status === "balanced" ? "circle-check" : "alert-triangle") + "<span>" + noteText + "</span>";
  }

  function renderTable(animate) {
    var rows = state.circuits.map(function (c, i) {
      return (
        "<tr data-index='" + i + "' style='--i:" + Math.min(i, 8) + "'>" +
          "<td data-label='Circuito'><strong>" + escapeHtml(c.id || "C?") + "</strong></td>" +
          "<td data-label='Descrição'>" + escapeHtml(c.descricao || "—") + "</td>" +
          "<td data-label='Tipo'>" + escapeHtml(c.tipo) + "</td>" +
          "<td data-label='Potência'>" + formatPower(c.potencia) + "</td>" +
          "<td data-label='Corrente'><span>" + formatCurrent(circuitCurrent(c)) +
            (estimated(c) ? ' <em class="qd-est">est.</em>' : "") + "</span></td>" +
          "<td data-label='Disjuntor'>" + (num(c.disjuntor) > 0 ? formatNumber(c.disjuntor) + " A" : "—") + "</td>" +
          "<td data-label='Fase'>" + escapeHtml(c.fase || "N/A") + "</td>" +
          "<td class='qd-table-actions' data-label=''>" +
            '<button type="button" class="dv-btn dv-btn-sm dv-btn-ghost" data-action="edit" aria-label="Editar circuito ' + escapeHtml(c.id || "C?") + '">' + icon("edit") + " Editar</button>" +
            '<button type="button" class="dv-btn dv-btn-sm dv-btn-danger" data-action="remove" aria-label="Remover circuito ' + escapeHtml(c.id || "C?") + '">' + icon("trash") + " Remover</button>" +
          "</td>" +
        "</tr>"
      );
    }).join("");

    els.qdTableRoot.innerHTML =
      '<section class="qd-table-block">' +
        '<header><span>Lista de circuitos</span><small>' + formatNumber(state.circuits.length) + "</small></header>" +
        '<div class="qd-table-wrap"><table class="qd-table' + (animate ? " is-entering" : "") + '"><caption class="dv-sr-only">Lista de circuitos do quadro</caption>' +
          "<thead><tr>" +
            '<th scope="col">Circuito</th><th scope="col">Descrição</th><th scope="col">Tipo</th><th scope="col">Potência</th>' +
            '<th scope="col">Corrente</th><th scope="col">Disjuntor</th><th scope="col">Fase</th><th scope="col"><span class="dv-sr-only">Ações</span></th>' +
          "</tr></thead>" +
          "<tbody>" + rows + "</tbody>" +
        "</table></div>" +
      "</section>";
  }



  function setSeg(group, value) {
    var seg = document.querySelector('.qd-seg[data-group="' + group + '"]');
    if (!seg) return;
    var btn = seg.querySelector('.qd-seg-btn[data-value="' + value + '"]');
    if (!btn) return;
    if (btn.disabled) {
      var firstEnabled = seg.querySelector(".qd-seg-btn:not(:disabled)");
      if (!firstEnabled) return;
      btn = firstEnabled;
    }
    seg.querySelectorAll(".qd-seg-btn").forEach(function (b) {
      var active = b === btn;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-checked", active ? "true" : "false");
    });
    if (window.DimenVoltSyncSeg) window.DimenVoltSyncSeg(seg);
    positionSegPill(seg);
  }

  function syncFaseNote(keepValue) {
    var note = document.getElementById("faseNote");
    if (!note) return;
    if (keepValue && keepValue !== "N/A") {
      note.hidden = false;
      note.textContent = "Fase " + keepValue + " está fora do sistema " + state.quadro.sistema + " selecionado.";
    } else {
      note.hidden = true;
      note.textContent = "";
    }
  }

  // Fases válidas dependem do sistema escolhido (mono = L1, bi = L1/L2, tri = L1/L2/L3).
  // keepValue mantém uma fase original de circuito em edição acessível (com aviso).
  function syncFaseSeg(keepValue) {
    var seg = document.querySelector('.qd-seg[data-group="fase"]');
    if (!seg) return;
    var allowed = SISTEMA_FASES[state.quadro.sistema] || ["L1"];
    var keep = keepValue && keepValue !== "N/A" && allowed.indexOf(keepValue) === -1 ? keepValue : null;
    seg.querySelectorAll(".qd-seg-btn").forEach(function (b) {
      var value = b.getAttribute("data-value");
      var blocked = value !== "N/A" && allowed.indexOf(value) === -1 && value !== keep;
      b.disabled = blocked;
      b.setAttribute("aria-disabled", blocked ? "true" : "false");
    });
    var active = seg.querySelector(".qd-seg-btn.is-active");
    if (keep) {
      setSeg("fase", keep);
    } else if (!active || active.disabled) {
      setSeg("fase", allowed[0]);
    }
    syncFaseNote(keep);
  }

  // Texto auxiliar "Estimativa: X A" sempre coerente com potência, corrente e tensão atuais.
  function updateCurrentEstimate() {
    var potencia = num(els.circPotencia.value);
    var corrente = num(els.circCorrente.value);
    if (corrente > 0) {
      els.circCorrenteSub.textContent = "Valor informado";
      els.circCorrenteSub.classList.remove("is-est");
    } else if (potencia > 0) {
      var est = potencia / tensaoVolts(state.quadro.tensao);
      els.circCorrenteSub.textContent = "Estimativa: " + formatCurrent(est);
      els.circCorrenteSub.classList.add("is-est");
    } else {
      els.circCorrenteSub.textContent = "Vazio = estimativa automática";
      els.circCorrenteSub.classList.remove("is-est");
    }
  }

  function positionSegPill(group) {
    var pill = group.querySelector(".qd-seg-pill");
    var btn = group.querySelector(".qd-seg-btn.is-active");
    if (!pill || !btn || btn.offsetWidth === 0) return;
    pill.style.width = btn.offsetWidth + "px";
    pill.style.height = btn.offsetHeight + "px";
    pill.style.transform = "translate(" + btn.offsetLeft + "px, " + btn.offsetTop + "px)";
  }

  function initSegPills() {
    document.querySelectorAll(".qd-seg").forEach(function (group) {
      var pill = group.querySelector(".qd-seg-pill");
      if (!pill) return;
      pill.style.transition = "none";
      positionSegPill(group);
      void pill.offsetWidth;
      pill.style.transition = "";
      pill.classList.add("is-shown");
    });
  }

  var segResizeRaf = 0;
  window.addEventListener("resize", function () {
    if (segResizeRaf) return;
    segResizeRaf = window.requestAnimationFrame(function () {
      segResizeRaf = 0;
      document.querySelectorAll(".qd-seg").forEach(positionSegPill);
    });
  });



  els.circuitsRoot.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-action]");
    if (!btn) return;
    var article = btn.closest("[data-index]");
    if (!article) return;
    var index = parseInt(article.getAttribute("data-index"), 10);
    var action = btn.getAttribute("data-action");
    if (action === "edit") {
      editCircuit(index);
      els.circId.focus({ preventScroll: true });
    }
    if (action === "remove") {
      removeCircuit(index);
      if (state.circuits.length) {
        var nextBtn = els.circuitsRoot.querySelector(
          '.qd-circuit[data-index="' + Math.min(index, state.circuits.length - 1) + '"] [data-action="edit"]'
        );
        if (nextBtn) nextBtn.focus({ preventScroll: true });
      }
    }
  });

  els.qdTableRoot.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-action]");
    if (!btn) return;
    var tr = btn.closest("tr");
    if (!tr) return;
    var index = parseInt(tr.getAttribute("data-index"), 10);
    var action = btn.getAttribute("data-action");
    if (action === "edit") {
      editCircuit(index);
      goToStep(2);
      window.setTimeout(function () {
        els.circId.focus({ preventScroll: true });
      }, 220);
    }
    if (action === "remove") {
      removeCircuit(index);
      if (state.circuits.length === 0) {
        renderRevisao(false);
        goToStep(2);
        showHint(els.circuitosHint);
      } else {
        renderRevisao(false);
        var nextRowBtn = els.qdTableRoot.querySelector(
          '.qd-table tbody tr[data-index="' + Math.min(index, state.circuits.length - 1) + '"] [data-action="edit"]'
        );
        if (nextRowBtn) nextRowBtn.focus({ preventScroll: true });
      }
    }
  });

  document.querySelectorAll(".qd-seg").forEach(function (group) {
    group.addEventListener("click", function (e) {
      var btn = e.target.closest(".qd-seg-btn");
      if (!btn || btn.disabled) return;
      haptic("selection");
      group.querySelectorAll(".qd-seg-btn").forEach(function (b) {
        var active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-checked", active ? "true" : "false");
      });
      var key = group.getAttribute("data-group");
      if (key === "tensao" || key === "sistema") {
        state.quadro[key] = btn.getAttribute("data-value");
        if (key === "sistema") syncFaseSeg(state.editingIndex >= 0 ? currentFase() : null);
        if (key === "tensao") updateCurrentEstimate();
        invalidatePdfState();
        scheduleDraftSave();
      }
      if (window.DimenVoltSyncSeg) window.DimenVoltSyncSeg(group);
      positionSegPill(group);
    });
  });

  document.getElementById("btnStart").addEventListener("click", function () {
    if (draftSaver) draftSaver.arm();
    draftNoticeVisible = false;
    updateDraftUi();
    goToStep(1);
  });

  document.querySelectorAll("[data-nav]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var dir = btn.getAttribute("data-nav");
      if (dir === "next") tryNext();
      if (dir === "back") tryBack();
    });
  });

  els.identificacao.addEventListener("input", function () {
    state.quadro.identificacao = els.identificacao.value;
    hideHint(els.identificacaoHint);
    els.identificacao.classList.remove("is-invalid");
    els.identificacao.removeAttribute("aria-invalid");
    invalidatePdfState();
    scheduleDraftSave();
  });

  document.getElementById("formDados").addEventListener("submit", function (e) {
    e.preventDefault();
    tryNext();
  });

  document.getElementById("formCircuito").addEventListener("submit", function (e) {
    e.preventDefault();
    addCircuit();
  });

  els.circPotencia.addEventListener("input", updateCurrentEstimate);
  els.circCorrente.addEventListener("input", updateCurrentEstimate);

  [els.circId, els.circDescricao, els.circPotencia, els.circCorrente, els.circDisjuntor].forEach(function (el) {
    el.addEventListener("input", function () {
      clearInvalid(el);
    });
  });

  els.btnCancelEdit.addEventListener("click", cancelEdit);



  function buildPdfPayload() {
    var totals = computeTotals();
    var balance = computeBalance();
    return {
      generatedAt: new Date().toISOString(),
      quadro: {
        identificacao: state.quadro.identificacao || "Quadro",
        tensao: state.quadro.tensao,
        sistema: state.quadro.sistema
      },
      circuits: state.circuits.map(function (c) {
        return {
          id: c.id,
          descricao: c.descricao,
          tipo: c.tipo,
          potencia: num(c.potencia),
          corrente: circuitCurrent(c),
          correnteInformada: num(c.corrente),
          estimated: estimated(c),
          disjuntor: num(c.disjuntor),
          fase: c.fase || "N/A"
        };
      }),
      totals: totals,
      balance: balance
    };
  }

  function generatePdf() {
    if (!window.DimenVoltReport) {
      return Promise.reject(new Error("Infraestrutura de PDF indisponível."));
    }
    var payload = buildPdfPayload();
    var safeName = String(state.quadro.identificacao || "quadro")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\w\-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "quadro";
    return window.DimenVoltReport.download(
      "/api/report/quadro",
      payload,
      "DimenVolt-Studio-Quadro-" + safeName + ".pdf"
    );
  }

  els.btnPdf.addEventListener("click", function () {
    haptic("heavy");
    var reqId = ++pdfReqSeq;
    els.btnPdf.disabled = true;
    els.btnPdf.classList.add("is-loading");
    els.btnPdf.classList.remove("is-ok");
    els.btnPdf.setAttribute("aria-busy", "true");
    els.pdfStatus.classList.remove("is-ok", "is-error");
    els.pdfStatus.textContent = "Gerando documento…";
    setPdfButton("loading");
    generatePdf()
      .then(function (res) {
        if (reqId !== pdfReqSeq) return;
        haptic("success");
        var fallback = res && res.fallback;
        if (fallback) {
          els.pdfStatus.classList.add("is-ok");
          els.pdfStatus.textContent = "Janela de impressão aberta — salve como PDF.";
          setPdfButton("idle");
          return;
        }
        els.pdfStatus.classList.add("is-ok");
        els.pdfStatus.textContent = "PDF gerado com sucesso.";
        els.btnPdf.classList.add("is-ok");
        setPdfButton("ok");
      })
      .catch(function (err) {
        if (reqId !== pdfReqSeq) return;
        haptic("error");
        console.error(err);
        els.pdfStatus.classList.add("is-error");
        els.pdfStatus.textContent =
          prettyPdfError(err && err.message) || "Falha ao gerar o PDF.";
        setPdfButton("idle");
      })
      .finally(function () {
        if (reqId !== pdfReqSeq) return;
        els.btnPdf.disabled = false;
        els.btnPdf.classList.remove("is-loading");
        els.btnPdf.setAttribute("aria-busy", "false");
      });
  });

  updateProgress(0);
  initDraft();
})();
