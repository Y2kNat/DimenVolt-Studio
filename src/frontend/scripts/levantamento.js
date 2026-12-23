(function () {
  "use strict";

  var STEP_LABELS = [
    "",
    "Etapa 1 · Dados do cliente",
    "Etapa 2 · Ambientes e pontos",
    "Etapa 3 · Dimensionamento",
    "Etapa 4 · Resumo",
    "Etapa 5 · Finalização"
  ];

  var CIRCUIT_DEFS = [
    { key: "iluminacao", label: "Iluminação", badge: "ILUMINAÇÃO" },
    { key: "tug", label: "Tomadas de uso geral", badge: "TUG" },
    { key: "tue", label: "Tomadas de uso específico", badge: "TUE" }
  ];

  var ROOM_DEFS = [
    { id: "quartos", label: "Quartos", unitLabel: "Quarto", required: true },
    { id: "banheiros", label: "Banheiros", unitLabel: "Banheiro", required: true },
    { id: "sala", label: "Sala", unitLabel: "Sala", required: true },
    { id: "cozinha", label: "Cozinha", unitLabel: "Cozinha", required: false },
    { id: "sala_jantar", label: "Sala de jantar", unitLabel: "Sala de jantar", required: false },
    { id: "garagem", label: "Garagem", unitLabel: "Garagem", required: false },
    { id: "area_servico", label: "Área de serviço", unitLabel: "Área de serviço", required: false },
    { id: "lavanderia", label: "Lavanderia", unitLabel: "Lavanderia", required: false },
    { id: "varanda", label: "Varanda", unitLabel: "Varanda", required: false },
    { id: "escritorio", label: "Escritório", unitLabel: "Escritório", required: false },
    { id: "corredor", label: "Corredor", unitLabel: "Corredor", required: false },
    { id: "area_externa", label: "Área externa", unitLabel: "Área externa", required: false },
    { id: "despensa", label: "Despensa", unitLabel: "Despensa", required: false }
  ];

  var engine = window.DimenVoltMotor;

  var engineLoadPromise = engine && typeof engine.load === "function"
    ? engine.load().catch(function () {
        return null;
      })
    : Promise.reject(new Error("Motor de cálculo indisponível."));

  function blankUnit() {
    return {
      tug: [],
      tue: [],
      iluminacao: [],
      interruptores: 0,
      comprimento: 0,
      largura: 0,
      altura: 2.7,
      dimensionamento: {
        tug: { distancia: 0, result: null, error: null },
        iluminacao: { distancia: 0, result: null, error: null }
      }
    };
  }

  function ensureTueDim(point) {
    if (point.distancia === undefined) point.distancia = 0;
    if (point.result === undefined) point.result = null;
    if (point.error === undefined) point.error = null;
    return point;
  }

  function unitTugCount(unit) {
    return Array.isArray(unit.tug) ? unit.tug.length : 0;
  }

  function unitTueCount(unit) {
    return Array.isArray(unit.tue) ? unit.tue.length : 0;
  }

  function pointPowerSum(list) {
    return (list || []).reduce(function (acc, p) {
      return acc + num(p.potencia);
    }, 0);
  }

  function unitTugPower(unit) {
    return pointPowerSum(unit.tug);
  }

  function unitTuePower(unit) {
    return pointPowerSum(unit.tue);
  }

  function unitIluminacaoCount(unit) {
    return Array.isArray(unit.iluminacao) ? unit.iluminacao.length : 0;
  }

  function unitIluminacaoPower(unit) {
    return pointPowerSum(unit.iluminacao);
  }

  function unitPointPower(unit, type) {
    if (type === "tug") return unitTugPower(unit);
    if (type === "tue") return unitTuePower(unit);
    return unitIluminacaoPower(unit);
  }

  function unitPower(unit) {
    return unitTugPower(unit) + unitTuePower(unit) + unitIluminacaoPower(unit);
  }

  function nextPointId(list) {
    var max = 0;
    (list || []).forEach(function (p) {
      if (num(p.id) > max) max = num(p.id);
    });
    return max + 1;
  }

  function syncPointCount(unit, type, count) {
    count = clampInt(count, 0, 40);
    var list = unit[type];
    if (!Array.isArray(list)) list = unit[type] = [];
    while (list.length < count) {
      var newId = nextPointId(list);
      if (type === "tue") {
        list.push({ id: newId, potencia: 0, distancia: 0, result: null, error: null });
      } else {
        list.push({ id: newId, potencia: 0 });
      }
    }
    while (list.length > count) list.pop();
  }

  function setPointPower(unit, type, id, potencia) {
    var list = unit[type] || [];
    var found = null;
    list.some(function (p) {
      if (num(p.id) === num(id)) {
        found = p;
        return true;
      }
      return false;
    });
    if (found) found.potencia = Math.max(0, num(potencia));
  }

  function createRoomState(def) {
    return {
      id: def.id,
      label: def.label,
      unitLabel: def.unitLabel,
      required: def.required,
      enabled: !!def.required,
      count: def.required ? 1 : 0,
      units: def.required ? [blankUnit()] : []
    };
  }

  function blankCircuit() {
    return { potencia: 0, distancia: 0, result: null, error: null };
  }

  var state = {
    step: 0,
    docType: "survey",
    cliente: {
      nome: ""
    },
    obra: {
      tipo: "Residencial",
      tensao: "127V"
    },
    rooms: ROOM_DEFS.map(createRoomState),
    dimensionamento: {
      dimsEnabled: false,
      prefilledCircuits: false,
      circuits: {
        iluminacao: blankCircuit(),
        tug: blankCircuit(),
        tue: blankCircuit()
      }
    }
  };

  var materialsState = {
    list: null,
    loading: false,
    pending: null,
    error: null
  };

  var els = {
    progress: document.getElementById("lvProgress"),
    progressFill: document.getElementById("lvProgressFill"),
    progressLabel: document.getElementById("lvProgressLabel"),
    ambientesRoot: document.getElementById("ambientesRoot"),
    dimensionamentoRoot: document.getElementById("dimensionamentoRoot"),
    advancedRoot: document.getElementById("advancedRoot"),
    resumoGrid: document.getElementById("resumoGrid"),
    circuitosResumoRoot: document.getElementById("circuitosResumoRoot"),
    finalRoot: document.getElementById("finalRoot"),
    docChoice: document.getElementById("docChoice"),
    materialsPreview: document.getElementById("materialsPreview"),
    materialsHint: document.getElementById("materialsHint"),
    pdfStatus: document.getElementById("pdfStatus"),
    btnPdf: document.getElementById("btnPdf"),
    clienteNome: document.getElementById("clienteNome"),
    clienteHint: document.getElementById("clienteHint"),
    ambientesHint: document.getElementById("ambientesHint"),
    dimensionamentoHint: document.getElementById("dimensionamentoHint")
  };

  /* ---------- Rascunho em localStorage ---------- */
  var DRAFT_NAME = "levantamento";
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

  function setSegActive(groupKey, value) {
    var group = document.querySelector('.lv-seg[data-group="' + groupKey + '"]');
    if (!group) return;
    group.querySelectorAll(".lv-seg-btn").forEach(function (b) {
      var active = b.getAttribute("data-value") === value;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-checked", active ? "true" : "false");
    });
    if (window.DimenVoltSyncSeg) window.DimenVoltSyncSeg(group);
  }

  function draftMetaText(draft) {
    var saved = draft && draft.state ? draft.state : {};
    var rooms = 0;
    (Array.isArray(saved.rooms) ? saved.rooms : []).forEach(function (r) {
      if (r && r.enabled && Array.isArray(r.units)) rooms += r.units.length;
    });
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
    var parts = [];
    if (rooms > 0) parts.push(rooms + (rooms === 1 ? " ambiente" : " ambientes"));
    parts.push("salvo em " + when);
    return parts.join(" · ");
  }

  function updateDraftUi() {
    var notice = document.getElementById("draftNotice");
    if (notice) {
      notice.hidden = !draftNoticeVisible;
      var meta = document.getElementById("draftNoticeMeta");
      if (meta) meta.textContent = draftNoticeVisible && pendingDraft ? draftMetaText(pendingDraft) : "";
    }
    document.querySelectorAll("[data-clear-draft]").forEach(function (btn) {
      btn.hidden = !hasStoredDraft;
    });
  }

  function serializeDraft() {
    return {
      step: state.step,
      docType: state.docType,
      cliente: { nome: state.cliente.nome || "" },
      obra: { tipo: state.obra.tipo, tensao: state.obra.tensao },
      dimsEnabled: !!state.dimensionamento.dimsEnabled,
      rooms: state.rooms.map(function (room) {
        return {
          id: room.id,
          enabled: room.enabled,
          count: room.count,
          units: room.units.map(function (u) {
            return {
              tug: (u.tug || []).map(function (p) {
                return { id: num(p.id), potencia: Math.max(0, num(p.potencia)) };
              }),
              tue: (u.tue || []).map(function (p) {
                return { id: num(p.id), potencia: Math.max(0, num(p.potencia)), distancia: Math.max(0, num(p.distancia)) };
              }),
              iluminacao: (u.iluminacao || []).map(function (p) {
                return { id: num(p.id), potencia: Math.max(0, num(p.potencia)) };
              }),
              interruptores: clampInt(u.interruptores, 0, 100000),
              comprimento: Math.max(0, num(u.comprimento)),
              largura: Math.max(0, num(u.largura)),
              altura: Math.max(0, num(u.altura)),
              dimensionamento: {
                tug: { distancia: Math.max(0, num(u.dimensionamento && u.dimensionamento.tug ? u.dimensionamento.tug.distancia : 0)) },
                iluminacao: { distancia: Math.max(0, num(u.dimensionamento && u.dimensionamento.iluminacao ? u.dimensionamento.iluminacao.distancia : 0)) }
              }
            };
          })
        };
      })
    };
  }

  function draftPoints(raw, type) {
    var list = Array.isArray(raw) ? raw.slice(0, 40) : [];
    var used = {};
    return list.map(function (p, idx) {
      var id = clampInt(p && p.id, 1, 100000) || idx + 1;
      while (used[id]) id++;
      used[id] = true;
      var point = { id: id, potencia: Math.max(0, num(p && p.potencia)) };
      if (type === "tue") {
        point.distancia = Math.max(0, num(p && p.distancia));
        point.result = null;
        point.error = null;
      }
      return point;
    });
  }

  function restoreDraftState(saved) {
    if (!saved || typeof saved !== "object") return false;
    state.docType = saved.docType === "materials" ? "materials" : "survey";
    state.cliente = { nome: String((saved.cliente && saved.cliente.nome) || "").slice(0, 120) };
    var tipo = saved.obra && saved.obra.tipo;
    var tensao = saved.obra && saved.obra.tensao;
    state.obra = {
      tipo: ["Residencial", "Comercial", "Industrial"].indexOf(tipo) !== -1 ? tipo : "Residencial",
      tensao: ["127V", "220V", "380V"].indexOf(tensao) !== -1 ? tensao : "127V"
    };
    state.dimensionamento.dimsEnabled = !!saved.dimsEnabled;
    var savedRooms = Array.isArray(saved.rooms) ? saved.rooms : [];
    state.rooms = ROOM_DEFS.map(function (def) {
      var room = createRoomState(def);
      var savedRoom = null;
      for (var i = 0; i < savedRooms.length; i++) {
        if (savedRooms[i] && savedRooms[i].id === def.id) {
          savedRoom = savedRooms[i];
          break;
        }
      }
      if (!savedRoom) return room;
      var savedUnits = Array.isArray(savedRoom.units) ? savedRoom.units : [];
      if (def.required) {
        room.enabled = true;
        room.count = clampInt(savedRoom.count || savedUnits.length || 1, 1, 12);
      } else {
        room.enabled = !!savedRoom.enabled && savedUnits.length > 0;
        room.count = room.enabled ? clampInt(savedRoom.count || savedUnits.length || 1, 1, 12) : 0;
      }
      room.units = [];
      for (var k = 0; k < room.count; k++) {
        var su = savedUnits[k] || {};
        var unit = blankUnit();
        unit.tug = draftPoints(su.tug, "tug");
        unit.tue = draftPoints(su.tue, "tue");
        unit.iluminacao = draftPoints(su.iluminacao, "iluminacao");
        unit.interruptores = clampInt(su.interruptores, 0, 100000);
        unit.comprimento = Math.max(0, num(su.comprimento));
        unit.largura = Math.max(0, num(su.largura));
        unit.altura = su.altura === undefined ? 2.7 : Math.max(0, num(su.altura));
        var savedDim = su.dimensionamento || {};
        unit.dimensionamento.tug.distancia = Math.max(0, num(savedDim.tug && savedDim.tug.distancia));
        unit.dimensionamento.iluminacao.distancia = Math.max(0, num(savedDim.iluminacao && savedDim.iluminacao.distancia));
        room.units.push(unit);
      }
      return room;
    });
    state.step = clampInt(saved.step, 0, 5);
    return true;
  }

  function showStepImmediately(step) {
    var target = document.querySelector('.lv-panel[data-step="' + step + '"]');
    if (!target) return;
    document.querySelectorAll(".lv-panel").forEach(function (panel) {
      panel.classList.remove("is-active", "is-exit");
      panel.hidden = panel !== target;
    });
    target.classList.add("is-active");
    if (step !== 0) {
      var step0 = document.querySelector('.lv-panel[data-step="0"]');
      if (step0) step0.dataset.seen = "1";
    }
    state.step = step;
    updateProgress(step);
    if (step === 1) initSegPills();
    if (step === 2) renderAmbientes();
    if (step === 3) renderDimensionamento();
    if (step === 4) renderResumo();
    if (step === 5) renderFinal();
  }

  function applyDraft(draft) {
    if (!draft || draft.v !== 1 || !draft.state) return;
    if (!restoreDraftState(draft.state)) return;
    pendingDraft = null;
    draftNoticeVisible = false;
    if (draftSaver) draftSaver.arm();
    els.clienteNome.value = state.cliente.nome;
    els.clienteNome.classList.remove("is-invalid");
    els.clienteNome.removeAttribute("aria-invalid");
    setSegActive("tipo", state.obra.tipo);
    setSegActive("tensao", state.obra.tensao);
    hideHint(els.clienteHint);
    hideHint(els.ambientesHint);
    hideHint(els.dimensionamentoHint);
    updateDraftUi();
    engineLoadPromise.then(function () {
      recomputeDimensioning();
      if (state.step > 0) {
        showStepImmediately(state.step);
      } else {
        updateProgress(0);
        initSegPills();
      }
      toast("Rascunho restaurado.");
    });
  }

  function resetLevantamento() {
    state.step = 0;
    state.docType = "survey";
    state.cliente = { nome: "" };
    state.obra = { tipo: "Residencial", tensao: "127V" };
    state.dimensionamento.dimsEnabled = false;
    state.dimensionamento.prefilledCircuits = false;
    state.dimensionamento.circuits = {
      iluminacao: blankCircuit(),
      tug: blankCircuit(),
      tue: blankCircuit()
    };
    state.rooms = ROOM_DEFS.map(createRoomState);
    materialsState.list = null;
    els.clienteNome.value = "";
    els.clienteNome.classList.remove("is-invalid");
    els.clienteNome.removeAttribute("aria-invalid");
    setSegActive("tipo", "Residencial");
    setSegActive("tensao", "127V");
    hideHint(els.clienteHint);
    hideHint(els.ambientesHint);
    hideHint(els.dimensionamentoHint);
    els.ambientesRoot.innerHTML = "";
    els.dimensionamentoRoot.innerHTML = "";
    els.advancedRoot.innerHTML = "";
    els.resumoGrid.innerHTML = "";
    els.circuitosResumoRoot.innerHTML = "";
    els.finalRoot.innerHTML = "";
    if (els.materialsPreview) {
      els.materialsPreview.hidden = true;
      els.materialsPreview.innerHTML = "";
    }
    resetPdfFeedback();
    pendingDraft = null;
    draftNoticeVisible = false;
    hasStoredDraft = false;
    updateDraftUi();
    showStepImmediately(0);
  }

  function clearDraftAndReset() {
    if (!window.confirm("Limpar os dados salvos do levantamento?")) return;
    if (draftSaver) draftSaver.clear();
    resetLevantamento();
    toast("Dados salvos removidos.");
  }

  function initDraft() {
    updateDraftUi();
    var resume = document.getElementById("btnResumeDraft");
    if (resume) {
      resume.addEventListener("click", function () {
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

  function clampInt(value, min, max) {
    var n = Math.round(num(value));
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }

  function formatNumber(value, digits) {
    return Number(value || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: digits || 0,
      maximumFractionDigits: digits || 0
    });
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

  function bump(el) {
    if (el && window.DimenVoltMotion) window.DimenVoltMotion.bump(el);
  }

  function motionReduced() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function playEnter(el) {
    if (!el || motionReduced()) return;
    el.classList.remove("lv-enter");
    void el.offsetWidth;
    el.classList.add("lv-enter");
    window.setTimeout(function () {
      el.classList.remove("lv-enter");
    }, 220);
  }

  function setLive(el, text) {
    if (!el || el.textContent === text) return;
    el.textContent = text;
    bump(el);
  }

  function applyStagger(container, cap) {
    if (!container) return;
    var max = cap || 6;
    Array.prototype.forEach.call(container.children, function (el, i) {
      el.style.setProperty("--i", Math.min(i, max));
    });
  }

  function getEnabledRooms() {
    return state.rooms.filter(function (room) {
      return room.enabled && room.units.length > 0;
    });
  }

  function flattenUnits() {
    var list = [];
    getEnabledRooms().forEach(function (room) {
      room.units.forEach(function (unit, index) {
        list.push({
          roomId: room.id,
          roomLabel: room.label,
          unitLabel: room.unitLabel + " " + (index + 1),
          unit: unit
        });
      });
    });
    return list;
  }

  function computeTotals() {
    var units = flattenUnits();
    var totals = {
      ambientes: units.length,
      tug: { pontos: 0, potencia: 0 },
      tue: { pontos: 0, potencia: 0 },
      iluminacao: { pontos: 0, potencia: 0 },
      interruptores: 0,
      potencia: 0,
      area: 0,
      perimetro: 0
    };
    units.forEach(function (item) {
      var u = item.unit;
      var tugP = unitTugPower(u);
      var tueP = unitTuePower(u);
      var iluP = unitIluminacaoPower(u);
      totals.tug.pontos += unitTugCount(u);
      totals.tug.potencia += tugP;
      totals.tue.pontos += unitTueCount(u);
      totals.tue.potencia += tueP;
      totals.iluminacao.pontos += unitIluminacaoCount(u);
      totals.iluminacao.potencia += iluP;
      totals.interruptores += clampInt(u.interruptores, 0, 100000);
      totals.potencia += tugP + tueP + iluP;
      var area = num(u.comprimento) * num(u.largura);
      var peri = 2 * (num(u.comprimento) + num(u.largura));
      totals.area += area;
      totals.perimetro += peri;
    });
    return totals;
  }

  function unitArea(unit) {
    return num(unit.comprimento) * num(unit.largura);
  }

  function unitPerimeter(unit) {
    return 2 * (num(unit.comprimento) + num(unit.largura));
  }

  function syncRoomCount(room, count) {
    count = clampInt(count, room.enabled ? 1 : 0, 12);
    room.count = count;
    while (room.units.length < count) room.units.push(blankUnit());
    while (room.units.length > count) room.units.pop();
  }

  function setRoomEnabled(room, enabled) {
    if (room.required) return;
    room.enabled = !!enabled;
    if (room.enabled) {
      if (room.count < 1) room.count = 1;
      syncRoomCount(room, room.count);
    } else {
      room.count = 0;
      room.units = [];
    }
  }



  function voltageNumber() {
    return parseInt(state.obra.tensao, 10) || 127;
  }

  function connectionForVoltage(v) {
    return v >= 380 ? "three-phase" : "fase-neutro";
  }

  function loadedConductorsFor(conn) {
    return conn === "three-phase" ? 3 : 2;
  }

  function activeCircuitCount() {
    var count = 0;
    flattenUnits().forEach(function (item) {
      var u = item.unit;
      if (unitTugPower(u) > 0) count++;
      if (unitIluminacaoPower(u) > 0) count++;
      (u.tue || []).forEach(function (p) {
        if (num(p.potencia) > 0) count++;
      });
    });
    return Math.max(1, count);
  }

  function dimensionCircuit(key) {
    var c = state.dimensionamento.circuits[key];
    c.result = null;
    c.error = null;
    if (!engine || typeof engine.dimensionar !== "function") {
      c.error = "Motor de cálculo indisponível.";
      return null;
    }
    if (engine.isReady && !engine.isReady()) {
      c.error = "Bases de cálculo carregando… aguarde um instante.";
      return null;
    }
    var potencia = num(c.potencia);
    var distancia = num(c.distancia);
    if (potencia <= 0 || distancia <= 0) return null;
    var tensao = voltageNumber();
    var tipoLigacao = connectionForVoltage(tensao);
    var mat = {
      potencia: potencia,
      tensao: tensao,
      comprimento: distancia,
      tipoLigacao: tipoLigacao,
      tipoCircuito: key,
      metodoInstalacao: "B1",
      margem: "minimum",
      material: "copper",
      condicaoAmbiente: "normal",
      circuitosAgrupados: activeCircuitCount(),
      condutoresCarregados: loadedConductorsFor(tipoLigacao),
      quedaTensaoMax: 4,
      fatorPotencia: 0.92
    };
    var res = engine.dimensionar(mat);
    if (!res || !res.ok) {
      c.error = (res && res.error) || "Não foi possível dimensionar este circuito.";
      return null;
    }
    c.result = res;
    return res;
  }

  function dimensionUnit(unit, type, pointId) {
    if (type === "tue") {
      var point = (unit.tue || []).find(function (p) { return num(p.id) === num(pointId); });
      if (!point) return null;
      ensureTueDim(point);
      point.result = null;
      point.error = null;
      var potencia = num(point.potencia);
      var distancia = num(point.distancia);
      if (potencia <= 0 || distancia <= 0) return null;
      var tensao = voltageNumber();
      var tipoLigacao = connectionForVoltage(tensao);
      var mat = {
        potencia: potencia,
        tensao: tensao,
        comprimento: distancia,
        tipoLigacao: tipoLigacao,
        tipoCircuito: type,
        metodoInstalacao: "B1",
        margem: "recommended",
        material: "copper",
        condicaoAmbiente: "normal",
        circuitosAgrupados: activeCircuitCount(),
        condutoresCarregados: loadedConductorsFor(tipoLigacao),
        quedaTensaoMax: 4,
        fatorPotencia: 0.92
      };
      var res = engine.dimensionar(mat);
      if (!res || !res.ok) {
        point.error = (res && res.error) || "Não foi possível dimensionar este circuito.";
        return null;
      }
      point.result = res;
      return res;
    }
    var dim = unit.dimensionamento[type];
    dim.result = null;
    dim.error = null;
    if (!engine || typeof engine.dimensionar !== "function") {
      dim.error = "Motor de cálculo indisponível.";
      return null;
    }
    if (engine.isReady && !engine.isReady()) {
      dim.error = "Bases de cálculo carregando… aguarde um instante.";
      return null;
    }
    var potencia = num(unitPointPower(unit, type));
    var distancia = num(dim.distancia);
    if (potencia <= 0 || distancia <= 0) return null;
    var tensao = voltageNumber();
    var tipoLigacao = connectionForVoltage(tensao);
    var mat = {
      potencia: potencia,
      tensao: tensao,
      comprimento: distancia,
      tipoLigacao: tipoLigacao,
      tipoCircuito: type,
      metodoInstalacao: "B1",
      margem: "recommended",
      material: "copper",
      condicaoAmbiente: "normal",
      circuitosAgrupados: activeCircuitCount(),
      condutoresCarregados: loadedConductorsFor(tipoLigacao),
      quedaTensaoMax: 4,
      fatorPotencia: 0.92
    };
    var res = engine.dimensionar(mat);
    if (!res || !res.ok) {
      dim.error = (res && res.error) || "Não foi possível dimensionar este circuito.";
      return null;
    }
    dim.result = res;
    return res;
  }

  function recomputeDimensioning() {
    CIRCUIT_DEFS.forEach(function (def) {
      dimensionCircuit(def.key);
    });
    flattenUnits().forEach(function (item) {
      var u = item.unit;

      if (unitTugPower(u) > 0) {
        dimensionUnit(u, "tug");
      } else {
        u.dimensionamento.tug.result = null;
        u.dimensionamento.tug.error = null;
      }

      (u.tue || []).forEach(function (p) {
        ensureTueDim(p);
        if (num(p.potencia) > 0) {
          dimensionUnit(u, "tue", p.id);
        } else {
          p.result = null;
          p.error = null;
        }
      });

      if (unitIluminacaoPower(u) > 0) {
        dimensionUnit(u, "iluminacao");
      } else {
        u.dimensionamento.iluminacao.result = null;
        u.dimensionamento.iluminacao.error = null;
      }
    });
  }

  function totalDesignCurrent() {
    var total = 0;
    flattenUnits().forEach(function (item) {
      var u = item.unit;

      if (unitTugPower(u) > 0) {
        var tugRes = u.dimensionamento.tug.result;
        if (tugRes && tugRes.ok && tugRes.ib) total += tugRes.ib;
      }

      (u.tue || []).forEach(function (p) {
        ensureTueDim(p);
        if (num(p.potencia) > 0 && p.result && p.result.ok && p.result.ib) total += p.result.ib;
      });

      if (unitIluminacaoPower(u) > 0) {
        var iluRes = u.dimensionamento.iluminacao.result;
        if (iluRes && iluRes.ok && iluRes.ib) total += iluRes.ib;
      }
    });
    return total;
  }

  function generalBreakerCurrent() {
    return totalDesignCurrent() * 0.7;
  }

  function breakerSeries() {
    var db = engine && typeof engine.getDB === "function" ? engine.getDB() : null;
    var list = db && db.circuitBreakers && db.circuitBreakers.standard_breakers;
    if (Array.isArray(list) && list.length) {
      return list
        .map(function (b) { return b.rated_current_A; })
        .sort(function (a, b) { return a - b; });
    }
    return [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250];
  }

  function maxBranchBreaker() {
    var max = 0;
    flattenUnits().forEach(function (item) {
      var u = item.unit;
      [u.dimensionamento.tug.result, u.dimensionamento.iluminacao.result].forEach(function (r) {
        if (r && r.ok && r.breaker > max) max = r.breaker;
      });
      (u.tue || []).forEach(function (p) {
        ensureTueDim(p);
        if (p.result && p.result.ok && p.breaker > max) max = p.breaker;
      });
    });
    return max;
  }

  // Disjuntor geral: menor valor comercial >= max(Ib total × 0,7; maior disjuntor de circuito)
  function generalBreakerSelection() {
    var soma = totalDesignCurrent();
    var corrente = soma * 0.7;
    var minimo = Math.max(corrente, maxBranchBreaker());
    var series = breakerSeries();
    var chosen = null;
    for (var i = 0; i < series.length; i++) {
      if (series[i] >= minimo) {
        chosen = series[i];
        break;
      }
    }
    return {
      somaIb: soma,
      fator: 0.7,
      correnteAjustada: corrente,
      disjuntorSugerido: chosen,
      excedeSerie: chosen === null
    };
  }

  function generalBreakerText(sel) {
    if (sel.disjuntorSugerido != null) return sel.disjuntorSugerido + " A";
    var series = breakerSeries();
    return "acima de " + series[series.length - 1] + " A";
  }

  function conductorCountFor(res) {
    var conn = res.params.tipoLigacao;
    var phases = conn === "three-phase" ? 3 : conn === "phase-phase" ? 2 : 1;
    var neutral = res.texts.neutral && res.texts.neutral.indexOf("Não aplicável") === -1 ? 1 : 0;
    return phases + neutral + 1;
  }

  function estimatedMetragem(res, distancia) {
    return conductorCountFor(res) * num(distancia);
  }



  var toastEl = null;
  var toastTimer = null;

  function toast(message, type) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "lv-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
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
    var pct = ((step - 1) / 4) * 100;
    els.progressFill.style.transform = "scaleX(" + pct / 100 + ")";
    els.progressLabel.textContent = STEP_LABELS[step] || "";
    document.querySelectorAll(".lv-progress-node").forEach(function (node) {
      var n = parseInt(node.getAttribute("data-node"), 10);
      node.classList.toggle("is-done", n < step);
      node.classList.toggle("is-current", n === step);
    });
  }

  var navToken = 0;

  function goToStep(next) {
    var current = document.querySelector(".lv-panel.is-active");
    var target = document.querySelector('.lv-panel[data-step="' + next + '"]');
    if (!target || next === state.step) return;

    var stage = document.getElementById("lvStage");
    if (stage) stage.style.setProperty("--lv-dir", next > state.step ? "1" : "-1");
    var step0 = document.querySelector('.lv-panel[data-step="0"]');
    if (step0 && state.step === 0) step0.dataset.seen = "1";
    // limpa estados de validação de etapas anteriores
    hideHint(els.clienteHint);
    hideHint(els.ambientesHint);
    hideHint(els.dimensionamentoHint);
    els.clienteNome.classList.remove("is-invalid");
    els.clienteNome.removeAttribute("aria-invalid");
    var token = ++navToken;

    function activate() {
      haptic("step");
      document.querySelectorAll(".lv-panel").forEach(function (panel) {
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
      state.step = next;
      updateProgress(next);
      if (next === 2) renderAmbientes();
      if (next === 3) renderDimensionamento();
      if (next === 4) renderResumo();
      if (next === 5) renderFinal();
      scheduleDraftSave();
      window.scrollTo({ top: 0, behavior: "instant" });
      var title = target.querySelector("h1, h2");
      if (title) {
        title.setAttribute("tabindex", "-1");
        title.focus({ preventScroll: true });
      }
    }

    // mantém .is-active durante a saída para o layout não saltar; só esconde após a animação
    if (current && !current.hidden && !motionReduced()) {
      current.classList.add("is-exit");
      window.setTimeout(function () {
        if (token !== navToken) return;
        current.classList.remove("is-active", "is-exit");
        current.hidden = true;
        activate();
      }, 100);
    } else {
      activate();
    }
  }

  function validateObra() {
    var nome = (els.clienteNome.value || "").trim();
    state.cliente.nome = nome;
    if (!nome) {
      els.clienteNome.classList.remove("is-invalid");
      void els.clienteNome.offsetWidth;
      els.clienteNome.classList.add("is-invalid");
      els.clienteNome.setAttribute("aria-invalid", "true");
      els.clienteNome.focus();
      showHint(els.clienteHint);
      haptic("warning");
      toast("Informe o nome do cliente para continuar.", "error");
      return false;
    }
    hideHint(els.clienteHint);
    return true;
  }

  function validateAmbientes() {
    var ok = getEnabledRooms().length > 0;
    ROOM_DEFS.forEach(function (def) {
      if (!def.required) return;
      var room = state.rooms.find(function (r) { return r.id === def.id; });
      if (!room || !room.enabled || room.units.length < 1) ok = false;
    });
    if (!ok) {
      showHint(els.ambientesHint);
      haptic("warning");
      toast("Inclua ao menos os ambientes obrigatórios: Quartos, Banheiros e Sala.", "error");
      return false;
    }
    hideHint(els.ambientesHint);
    return true;
  }

  function validateDimensionamento() {
    recomputeDimensioning();
    var units = flattenUnits();
    var any = units.some(function (item) {
      return CIRCUIT_DEFS.some(function (def) {
        var tipo = def.key;
        var res = null;
        if (tipo === "tue") {
          res = (item.unit.tue || []).some(function (p) {
            ensureTueDim(p);
            return p.result && p.result.ok;
          });
          return res;
        }
        var dim = item.unit.dimensionamento[tipo];
        return dim && dim.result && dim.result.ok;
      });
    });
    if (!any) {
      showHint(els.dimensionamentoHint);
      haptic("warning");
      toast("Informe potência e distância de ao menos um circuito de ambiente para dimensionar.", "error");
      return false;
    }
    hideHint(els.dimensionamentoHint);
    return true;
  }

  function tryNext() {
    if (state.step === 1 && !validateObra()) return;
    if (state.step === 2 && !validateAmbientes()) return;
    if (state.step === 3 && !validateDimensionamento()) return;
    goToStep(state.step + 1);
  }

  function tryBack() {
    if (state.step <= 0) return;
    goToStep(state.step - 1);
  }



  function renderAmbientes() {
    els.ambientesRoot.innerHTML =
      roomGroupHtml(
        "Ambientes obrigatórios",
        "Sempre incluídos no levantamento",
        state.rooms.filter(function (r) { return r.required; })
      ) +
      roomGroupHtml(
        "Ambientes opcionais",
        "Ative os que fazem parte do projeto",
        state.rooms.filter(function (r) { return !r.required; })
      );
  }

  function roomGroupHtml(title, note, rooms) {
    return (
      '<div class="lv-room-group">' +
        '<div class="lv-room-group-head">' +
          "<strong>" + escapeHtml(title) + "</strong>" +
          "<span>" + escapeHtml(note) + "</span>" +
        "</div>" +
        '<div class="lv-room-group-list">' +
          rooms.map(roomHtml).join("") +
        "</div>" +
      "</div>"
    );
  }

  function roomHtml(room) {
    var unitsHtml = room.units.map(function (unit, index) {
      return unitPointsHtml(room, unit, index);
    }).join("");

    var controls = "";
    if (room.enabled) {
      controls +=
        '<div class="lv-qty-row">' +
          '<span class="lv-qty-label">Qtd.</span>' +
          '<div class="lv-qty-control">' +
            '<button type="button" data-action="qty-dec" aria-label="Diminuir ' + escapeHtml(room.label) + '"' + (room.count <= 1 ? " disabled" : "") + '>' + icon("minus") + "</button>" +
            "<span>" + room.count + "</span>" +
            '<button type="button" data-action="qty-inc" aria-label="Aumentar ' + escapeHtml(room.label) + '"' + (room.count >= 12 ? " disabled" : "") + '>' + icon("plus") + "</button>" +
          "</div>" +
        "</div>";
    }
    if (!room.required) {
      controls +=
        '<button type="button" class="lv-toggle' + (room.enabled ? " is-on" : "") + '" data-action="toggle" aria-pressed="' + room.enabled + '" aria-label="' + (room.enabled ? "Desativar " : "Ativar ") + escapeHtml(room.label) + '"></button>';
    }

    return (
      '<article class="lv-room' + (room.enabled ? "" : " is-disabled") + '" data-room="' + room.id + '">' +
        '<div class="lv-room-head">' +
          '<div class="lv-room-title">' +
            "<strong>" + escapeHtml(room.label) + "</strong>" +
            '<span class="lv-badge' + (room.required ? " is-req" : "") + '">' +
              (room.required ? "Obrigatório" : "Opcional") +
            "</span>" +
          "</div>" +
          '<div class="lv-room-controls">' + controls + "</div>" +
        "</div>" +
        (room.enabled
          ? '<div class="lv-room-body">' +
              '<div class="lv-units">' + unitsHtml + "</div>" +
            "</div>"
          : "") +
      "</article>"
    );
  }

  var POINT_DEFS = {
    tug: { label: "TUG", hint: "Tomadas de uso geral" },
    tue: { label: "TUE", hint: "Tomadas de uso específico" },
    iluminacao: { label: "Iluminação", hint: "Pontos de iluminação" }
  };

  function unitPointsHtml(room, unit, index) {
    return (
      '<div class="lv-unit" data-unit="' + index + '">' +
        '<div class="lv-unit-head">' +
          "<strong>" + escapeHtml(room.unitLabel) + " " + (index + 1) + "</strong>" +
        "</div>" +
        pointGroupHtml(unit, "tug") +
        pointGroupHtml(unit, "tue") +
        pointGroupHtml(unit, "iluminacao") +
        '<div class="lv-unit-foot">' +
          '<div class="lv-metric lv-metric-inline">' +
            "<label>Interruptores</label>" +
            '<input type="number" inputmode="numeric" min="0" step="1" data-field="interruptores" aria-label="Interruptores (pontos)" value="' + escapeHtml(String(clampInt(unit.interruptores || 0, 0, 100000))) + '" />' +
          "</div>" +
          unitTotalsHtml(unit) +
        "</div>" +
      "</div>"
    );
  }

  function pointGroupHtml(unit, type) {
    var def = POINT_DEFS[type];
    var list = unit[type] || [];
    var inputs = list.map(function (p) {
      return (
        '<div class="lv-pt-input">' +
          "<label>" + escapeHtml(def.label + " " + p.id) + "</label>" +
          '<input type="number" inputmode="decimal" min="0" step="any" data-field="' + type + '.potencia" data-idx="' + num(p.id) + '" value="' + escapeHtml(String(num(p.potencia) || 0)) + '" aria-label="Potência ' + escapeHtml(def.label + " " + p.id) + ' (W)" />' +
        "</div>"
      );
    }).join("");
    return (
      '<div class="lv-point-group" data-point="' + type + '">' +
        '<div class="lv-point-head">' +
          '<span class="lv-point-name">' + def.label + "</span>" +
          '<span class="lv-point-hint">' + escapeHtml(def.hint) + "</span>" +
          '<div class="lv-qty-control lv-qty-sm">' +
            '<button type="button" data-action="pt-dec" data-pt="' + type + '" aria-label="Diminuir ' + def.label + '"' + (list.length <= 0 ? " disabled" : "") + '>' + icon("minus") + "</button>" +
            "<span>" + list.length + "</span>" +
            '<button type="button" data-action="pt-inc" data-pt="' + type + '" aria-label="Aumentar ' + def.label + '"' + (list.length >= 40 ? " disabled" : "") + '>' + icon("plus") + "</button>" +
          "</div>" +
        "</div>" +
        (list.length ? '<div class="lv-pt-inputs">' + inputs + "</div>" : "") +
        '<div class="lv-pt-total">' +
          "<span>Total " + def.label + "</span>" +
          '<strong data-live="' + type + '-power">' + formatPower(unitPointPower(unit, type)) + "</strong>" +
        "</div>" +
      "</div>"
    );
  }

  function unitTotalsHtml(unit) {
    return (
      '<div class="lv-calc-row">' +
        '<div class="lv-calc-pill"><span>TUG</span><strong data-live="unit-tug">' + unitTugCount(unit) + " pt · " + formatPower(unitTugPower(unit)) + "</strong></div>" +
        '<div class="lv-calc-pill"><span>TUE</span><strong data-live="unit-tue">' + unitTueCount(unit) + " pt · " + formatPower(unitTuePower(unit)) + "</strong></div>" +
        '<div class="lv-calc-pill"><span>Iluminação</span><strong data-live="unit-ill">' + unitIluminacaoCount(unit) + " pt · " + formatPower(unitIluminacaoPower(unit)) + "</strong></div>" +
        '<div class="lv-calc-pill lv-calc-pill-total"><span>Potência total</span><strong data-live="unit-total">' + formatPower(unitPower(unit)) + "</strong></div>" +
      "</div>"
    );
  }

  function fieldHtml(key, label, value, ariaLabel) {
    return (
      '<div class="lv-metric">' +
        "<label>" + escapeHtml(label) + "</label>" +
        '<input type="number" inputmode="decimal" min="0" step="any" data-field="' + key + '" aria-label="' + escapeHtml(ariaLabel || label) + '" value="' + escapeHtml(String(value || 0)) + '" />' +
      "</div>"
    );
  }

  function dimensoesHtml() {
    var items = flattenUnits();
    return items.map(function (item, globalIndex) {
      var u = item.unit;
      return (
        '<article class="lv-dim-card" data-dim-index="' + globalIndex + '" style="--i:' + Math.min(globalIndex, 8) + '">' +
          '<div class="lv-dim-card-head">' +
            "<strong>" + escapeHtml(item.unitLabel) + "</strong>" +
            '<span class="lv-badge">' + escapeHtml(item.roomLabel) + "</span>" +
          "</div>" +
          '<div class="lv-metrics">' +
            fieldHtml("comprimento", "Comprimento (m)", u.comprimento) +
            fieldHtml("largura", "Largura (m)", u.largura) +
            fieldHtml("altura", "Pé-direito (m)", u.altura) +
          "</div>" +
          '<div class="lv-calc-row">' +
            '<div class="lv-calc-pill"><span>Área</span><strong data-live="area">' + formatNumber(unitArea(u), 2) + " m²</strong></div>" +
            '<div class="lv-calc-pill"><span>Perímetro</span><strong data-live="perimetro">' + formatNumber(unitPerimeter(u), 2) + " m</strong></div>" +
          "</div>" +
        "</article>"
      );
    }).join("") || '<p class="lv-session-note">Nenhum ambiente ativo.</p>';
  }

  function circuitKvHtml(res) {
    var statusClass = res.status.class === "safe" ? "is-safe" : "is-warn";
    return (
      "<dt>Corrente (Ib)</dt><dd>" + formatNumber(res.ib, 2) + " A</dd>" +
      "<dt>Condutor (fase)</dt><dd>" + escapeHtml(res.texts.phase) + "</dd>" +
      "<dt>Neutro</dt><dd>" + escapeHtml(res.texts.neutral) + "</dd>" +
      "<dt>PE</dt><dd>" + escapeHtml(res.texts.pe) + "</dd>" +
      "<dt>Disjuntor</dt><dd>" + res.breaker + " A</dd>" +
      "<dt>Queda de tensão</dt><dd>" + formatNumber(res.dropPct, 2) + " %</dd>" +
      "<dt>Status</dt><dd class='" + statusClass + "'>" + escapeHtml(res.status.text) + "</dd>"
    );
  }

  function circuitResultHtml(key, c, res) {
    var potencia = num(c.potencia);
    var distancia = num(c.distancia);
    if (c.error) {
      return '<p class="lv-circuit-note is-error">' + escapeHtml(c.error) + "</p>";
    }
    if (res && res.ok) {
      var condutores = conductorCountFor(res);
      var metragem = estimatedMetragem(res, distancia);
      return (
        '<div class="lv-circuit-result">' +
          '<dl class="lv-kv">' + circuitKvHtml(res) + "</dl>" +
          '<p class="lv-circuit-meta">Distância informada: ' + formatNumber(distancia, 1) + " m · Metragem estimada: " + formatNumber(metragem, 1) + " m (" + condutores + " condutores × " + formatNumber(distancia, 1) + " m)</p>" +
        "</div>"
      );
    }
    if (potencia > 0 && distancia <= 0) {
      return '<p class="lv-circuit-note">Informe a distância do circuito para dimensionar.</p>';
    }
    if (distancia > 0 && potencia <= 0) {
      return '<p class="lv-circuit-note">Informe a potência do circuito para dimensionar.</p>';
    }
    return '<p class="lv-circuit-note">Informe a potência (W) e a distância (m) para dimensionar este circuito pelo motor de cálculo.</p>';
  }

  function circuitCardHtml(def) {
    var c = state.dimensionamento.circuits[def.key];
    return (
      '<article class="lv-room lv-circuit" data-circuit="' + def.key + '">' +
        '<div class="lv-room-head">' +
          '<div class="lv-room-title">' +
            "<strong>" + escapeHtml(def.label) + "</strong>" +
            '<span class="lv-badge">' + escapeHtml(def.badge) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="lv-room-body">' +
          '<div class="lv-metrics">' +
            fieldHtml("potencia", "Potência (W)", c.potencia) +
            fieldHtml("distancia", "Distância (m)", c.distancia) +
          "</div>" +
          '<div data-result="' + def.key + '">' + circuitResultHtml(def.key, c, c.result) + "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function advancedOptionsHtml() {
    var on = state.dimensionamento.dimsEnabled;
    return (
      '<div class="lv-advanced">' +
        '<div class="lv-adv-row">' +
          '<div class="lv-adv-copy">' +
            "<strong>" + icon("settings") + " Opções avançadas</strong>" +
            "<span>Dimensões dos ambientes: comprimento, largura e pé-direito. Área e perímetro são calculados automaticamente. Opcional.</span>" +
          "</div>" +
          '<button type="button" class="lv-toggle' + (on ? " is-on" : "") + '" data-action="toggle-dims" aria-pressed="' + on + '" aria-label="' + (on ? "Desativar" : "Ativar") + ' dimensões dos ambientes"></button>' +
        "</div>" +
        (on
          ? '<div class="lv-stack lv-dims" id="dimensoesRoot">' + dimensoesHtml() + "</div>"
          : '<div class="lv-stack lv-dims" id="dimensoesRoot" hidden></div>') +
      "</div>"
    );
  }

  function renderDimensionamento() {
    engineLoadPromise.then(function () {
      recomputeDimensioning();
      els.dimensionamentoRoot.innerHTML = circuitTypesDimensionamentoHtml();
      applyStagger(els.dimensionamentoRoot, 5);
      els.advancedRoot.innerHTML = advancedOptionsHtml();
    }).catch(function (err) {
      els.dimensionamentoRoot.innerHTML =
        '<p class="lv-session-note">' + escapeHtml((err && err.message) || "Motor de cálculo indisponível.") + "</p>";
      els.advancedRoot.innerHTML = "";
    });
  }

  function circuitTypesDimensionamentoHtml() {
    var units = flattenUnits();
    if (units.length === 0) {
      return '<p class="lv-session-note">Nenhum ambiente ativo. Volte à etapa de ambientes para incluir ao menos os obrigatórios.</p>';
    }
    var cards = CIRCUIT_DEFS.map(function (def) {
      return circuitTypeCardHtml(def, units);
    }).join("");
    if (!cards) {
      return '<p class="lv-session-note">Nenhum circuito com potência informada. Volte à etapa 2 e informe a potência dos pontos elétricos para dimensionar.</p>';
    }
    return cards;
  }

  function circuitTypeCardHtml(def, units) {
    var tipo = def.key;

    var circuits = [];
    units.forEach(function (item, index) {
      var u = item.unit;
      if (tipo === "tue") {

        (u.tue || []).forEach(function (p) {
          ensureTueDim(p);
          if (num(p.potencia) > 0) {
            circuits.push({ item: item, index: index, point: p, potencia: num(p.potencia) });
          }
        });
      } else {

        var potencia = num(unitPointPower(u, tipo));
        if (potencia > 0) {
          circuits.push({ item: item, index: index, point: null, potencia: potencia });
        }
      }
    });
    if (circuits.length === 0) return '';

    var totalPotencia = circuits.reduce(function (acc, c) { return acc + c.potencia; }, 0);

    var html = '';
    html += '<article class="lv-circuit-type-card" data-circuit-type="' + tipo + '">';
    html += '<div class="lv-circuit-type-head" data-action="toggle-type">';
    html += '<div class="lv-circuit-type-title">';
    html += "<strong>" + escapeHtml(def.label) + "</strong>";
    html += '<span class="lv-badge">' + (circuits.length === 1 ? "1 circuito" : circuits.length + " circuitos") + ' · ' + formatPower(totalPotencia) + '</span>';
    html += '</div>';
    html += '<button type="button" class="lv-toggle-type" data-action="toggle-type" aria-expanded="true" aria-label="Recolher ' + escapeHtml(def.label) + '">' + icon("chevron-up") + '</button>';
    html += '</div>';
    html += '<div class="lv-circuit-type-body">';
    circuits.forEach(function (c) {
      var item = c.item;
      var index = c.index;
      var u = item.unit;
      var res, distancia, dim;
      if (tipo === "tue") {
        var point = c.point;
        ensureTueDim(point);
        res = point.result;
        distancia = num(point.distancia);
        dim = point;
      } else {
        dim = u.dimensionamento[tipo];
        res = dim.result;
        distancia = num(dim.distancia);
      }
      var resultBox = '';
      if (dim.error) {
        resultBox = '<p class="lv-circuit-note is-error">' + escapeHtml(dim.error) + '</p>';
      } else if (res && res.ok) {
        var condutores = conductorCountFor(res);
        var metragem = estimatedMetragem(res, distancia);
        resultBox =
          '<div class="lv-circuit-result">' +
          '<dl class="lv-kv">' +
          "<dt>Corrente (Ib)</dt><dd>" + formatNumber(res.ib, 2) + ' A</dd>' +
          "<dt>Condutor (fase)</dt><dd>" + escapeHtml(res.texts.phase) + '</dd>' +
          "<dt>Disjuntor</dt><dd>" + res.breaker + ' A</dd>' +
          "<dt>Queda de tensão</dt><dd>" + formatNumber(res.dropPct, 2) + ' %</dd>' +
          "<dt>Status</dt><dd class='" + (res.status.class === 'safe' ? 'is-safe' : 'is-warn') + "'>" + escapeHtml(res.status.text) + '</dd>' +
          '</dl>' +
          '<p class="lv-circuit-meta">Distância: ' + formatNumber(distancia, 1) + ' m · Metragem estimada: ' + formatNumber(metragem, 1) + ' m</p>' +
          '</div>';
      } else if (c.potencia > 0 && distancia <= 0) {
        resultBox = '<p class="lv-circuit-note">Informe a distância para dimensionar este circuito.</p>';
      } else {
        resultBox = '<p class="lv-circuit-note">Informe a distância do circuito ' + def.label + ' para dimensionar.</p>';
      }
      var label = tipo === "tue"
        ? (item.unitLabel + ' · ' + def.label + ' ' + c.point.id)
        : item.unitLabel;
      html += '<div class="lv-room-subcard" data-dim-index="' + index + '" data-circuit-type="' + tipo + '"' + (tipo === "tue" ? ' data-point-id="' + c.point.id + '"' : '') + '>';
      html += '<div class="lv-room-subcard-head">';
      html += '<strong>' + escapeHtml(label) + '</strong>';
      html += '<span class="lv-badge">' + formatPower(c.potencia) + '</span>';
      html += '</div>';
      html += '<div class="lv-room-subcard-body">';
      html += '<div class="lv-metrics">';
      if (tipo === "tue") {
        html += '<div class="lv-metric"><label>Distância (m)</label><input type="number" inputmode="decimal" min="0" step="any" data-field="distancia" data-point-id="' + c.point.id + '" aria-label="Distância (m) — ' + escapeHtml(item.unitLabel + " · " + def.label + " " + c.point.id) + '" value="' + escapeHtml(String(c.point.distancia || 0)) + '" /></div>';
      } else {
        html += fieldHtml(tipo + ".distancia", "Distância (m)", dim.distancia, "Distância (m) — " + item.unitLabel + " · " + def.label);
      }
      html += '</div>';
      html += '<div data-result="' + index + '-' + tipo + (tipo === "tue" ? '-' + c.point.id : '') + '">' + resultBox + '</div>';
      html += '</div>';
      html += '</div>';
    });
    html += '</div>';
    html += '</article>';
    return html;
  }

  function prefillCircuitPowers() {
    if (state.dimensionamento.prefilledCircuits) return;
    state.dimensionamento.prefilledCircuits = true;
    var t = computeTotals();
    ["iluminacao", "tug", "tue"].forEach(function (key) {
      var c = state.dimensionamento.circuits[key];
      if (num(c.potencia) === 0 && num(t[key].potencia) > 0) {
        c.potencia = num(t[key].potencia);
      }
    });
  }

  function circuitTotalPower() {
    return flattenUnits().reduce(function (total, item) {
      return total + unitPower(item.unit);
    }, 0);
  }

  function pointsUnit(n) {
    return num(n) === 1 ? "ponto" : "pontos";
  }

  function renderResumo() {
    var t = computeTotals();
    if (t.ambientes === 0) {
      els.resumoGrid.innerHTML =
        '<p class="lv-session-note">Nenhum ambiente ativo. Volte à etapa de ambientes para incluir ao menos os obrigatórios.</p>';
      els.circuitosResumoRoot.innerHTML = "";
      return;
    }
    els.resumoGrid.innerHTML =
      statHtml("Ambientes", t.ambientes) +
      statHtml("TUG", t.tug.pontos, pointsUnit(t.tug.pontos)) +
      statHtml("TUE", t.tue.pontos, pointsUnit(t.tue.pontos)) +
      statHtml("Iluminação", t.iluminacao.pontos, pointsUnit(t.iluminacao.pontos)) +
      statHtml("Interruptores", formatNumber(t.interruptores), pointsUnit(t.interruptores)) +
      statHtml("Potência TUG", formatNumber(t.tug.potencia, 0), "W") +
      statHtml("Potência TUE", formatNumber(t.tue.potencia, 0), "W") +
      statHtml("Potência Iluminação", formatNumber(t.iluminacao.potencia, 0), "W") +
      statHtml("Potência total", formatNumber(t.potencia, 0), "W");
    applyStagger(els.resumoGrid, 6);

    var units = flattenUnits();
    var blocks = '';
    CIRCUIT_DEFS.forEach(function (def) {
      var tipo = def.key;
      units.forEach(function (item) {
        var u = item.unit;
        if (tipo === "tue") {

          (u.tue || []).forEach(function (p) {
            ensureTueDim(p);
            var potencia = num(p.potencia);
            if (potencia <= 0) return;
            var res = p.result;
            var distancia = num(p.distancia);
            var body =
              '<dl class="lv-kv">' +
                "<dt>Potência</dt><dd>" + formatPower(potencia) + "</dd>" +
                "<dt>Distância</dt><dd>" + formatNumber(distancia, 1) + " m</dd>" +
                (res && res.ok ? circuitKvHtml(res) : "<dt>Status</dt><dd>Não dimensionado</dd>") +
              "</dl>";
            blocks += blockHtml(item.unitLabel + " · " + def.label + " " + p.id, body);
          });
        } else {

          var dim = u.dimensionamento[tipo];
          var res = dim.result;
          var distancia = num(dim.distancia);
          var potencia = num(unitPointPower(u, tipo));
          if (potencia <= 0) return;
          var body =
            '<dl class="lv-kv">' +
              "<dt>Potência</dt><dd>" + formatPower(potencia) + "</dd>" +
              "<dt>Distância</dt><dd>" + formatNumber(distancia, 1) + " m</dd>" +
              (res && res.ok ? circuitKvHtml(res) : "<dt>Status</dt><dd>Não dimensionado</dd>") +
            "</dl>";
          blocks += blockHtml(item.unitLabel + " · " + def.label, body);
        }
      });
    });
    if (!blocks) blocks = '<p class="lv-session-note">Nenhum ambiente com dimensionamento.</p>';

    var geral = generalBreakerSelection();
    blocks += blockHtml("Disjuntor geral (fator de diversidade 0,7)",
      '<dl class="lv-kv">' +
        "<dt>Soma Ib de todos os circuitos</dt><dd>" + formatNumber(geral.somaIb, 2) + " A</dd>" +
        "<dt>× 0,7 (diversidade)</dt><dd>" + formatNumber(geral.correnteAjustada, 2) + " A</dd>" +
        "<dt>Disjuntor geral sugerido</dt><dd class='is-safe'>" + generalBreakerText(geral) + "</dd>" +
      "</dl>");

    els.circuitosResumoRoot.innerHTML = blocks;
    applyStagger(els.circuitosResumoRoot, 6);
  }

  function statHtml(label, value, unit) {
    return (
      '<article class="lv-stat">' +
        "<span>" + escapeHtml(label) + "</span>" +
        "<strong>" + escapeHtml(String(value)) +
          (unit ? "<em>" + escapeHtml(unit) + "</em>" : "") +
        "</strong>" +
      "</article>"
    );
  }

  function renderFinal() {
    // volta à etapa 5 sempre com feedback limpo (evita "PDF gerado" de dados antigos)
    resetPdfFeedback();
    var t = computeTotals();
    var units = flattenUnits();

    var rowsPoints = units.map(function (item) {
      var u = item.unit;
      return (
        "<tr>" +
          "<td>" + escapeHtml(item.unitLabel) + "</td>" +
          "<td>" + formatNumber(unitTugCount(u)) + " · " + formatPower(unitTugPower(u)) + "</td>" +
          "<td>" + formatNumber(unitTueCount(u)) + " · " + formatPower(unitTuePower(u)) + "</td>" +
          "<td>" + formatNumber(unitIluminacaoCount(u)) + " · " + formatPower(unitIluminacaoPower(u)) + "</td>" +
          "<td>" + formatNumber(u.interruptores) + "</td>" +
          "<td>" + formatPower(unitPower(u)) + "</td>" +
        "</tr>"
      );
    }).join("");

    var rowsPointsDetail = units.map(function (item) {
      var u = item.unit;
      var rows = "";
      (u.tug || []).forEach(function (p) {
        rows +=
          "<tr>" +
            "<td>" + escapeHtml(item.unitLabel) + "</td>" +
            "<td>TUG</td>" +
            "<td>" + escapeHtml("TUG " + p.id) + "</td>" +
            "<td>" + formatPower(p.potencia) + "</td>" +
          "</tr>";
      });
      (u.tue || []).forEach(function (p) {
        rows +=
          "<tr>" +
            "<td>" + escapeHtml(item.unitLabel) + "</td>" +
            "<td>TUE</td>" +
            "<td>" + escapeHtml("TUE " + p.id) + "</td>" +
            "<td>" + formatPower(p.potencia) + "</td>" +
          "</tr>";
      });
      if (unitIluminacaoCount(u) > 0) {
        (u.iluminacao || []).forEach(function (p) {
          rows +=
            "<tr>" +
              "<td>" + escapeHtml(item.unitLabel) + "</td>" +
              "<td>Iluminação</td>" +
              "<td>" + escapeHtml("Iluminação " + p.id) + "</td>" +
              "<td>" + formatPower(p.potencia) + "</td>" +
            "</tr>";
        });
      }
      if (num(u.interruptores) > 0) {
        rows +=
          "<tr>" +
            "<td>" + escapeHtml(item.unitLabel) + "</td>" +
            "<td>Interruptores</td>" +
            "<td>" + formatNumber(u.interruptores) + (num(u.interruptores) === 1 ? " ponto" : " pontos") + "</td>" +
            "<td>—</td>" +
          "</tr>";
      }
      return rows;
    }).join("");

    var rowsDims = units.map(function (item) {
      var u = item.unit;
      return (
        "<tr>" +
          "<td>" + escapeHtml(item.unitLabel) + "</td>" +
          "<td>" + formatNumber(unitArea(u), 2) + " m²</td>" +
          "<td>" + formatNumber(unitPerimeter(u), 2) + " m</td>" +
          "<td>" + formatNumber(u.altura, 2) + " m</td>" +
        "</tr>"
      );
    }).join("");

    var units = flattenUnits();
    var circuitBlocks = '';
    CIRCUIT_DEFS.forEach(function (def) {
      var tipo = def.key;
      units.forEach(function (item) {
        var u = item.unit;
        if (tipo === "tue") {
          (u.tue || []).forEach(function (p) {
            ensureTueDim(p);
            var potencia = num(p.potencia);
            if (potencia <= 0) return;
            var res = p.result;
            var distancia = num(p.distancia);
            var body =
              '<dl class="lv-kv">' +
                "<dt>Potência</dt><dd>" + formatPower(potencia) + "</dd>" +
                "<dt>Distância</dt><dd>" + formatNumber(distancia, 1) + " m</dd>" +
                (res && res.ok
                  ? circuitKvHtml(res) +
                    "<dt>Metragem estimada</dt><dd>" + formatNumber(estimatedMetragem(res, distancia), 1) + " m</dd>"
                  : "<dt>Status</dt><dd>Não dimensionado</dd>") +
              "</dl>";
            circuitBlocks += blockHtml(item.unitLabel + " · " + def.label + " " + p.id, body);
          });
        } else {
          var dim = u.dimensionamento[tipo];
          var res = dim.result;
          var distancia = num(dim.distancia);
          var potencia = num(unitPointPower(u, tipo));
          if (potencia <= 0) return;
          var body =
            '<dl class="lv-kv">' +
              "<dt>Potência</dt><dd>" + formatPower(potencia) + "</dd>" +
              "<dt>Distância</dt><dd>" + formatNumber(distancia, 1) + " m</dd>" +
              (res && res.ok
                ? circuitKvHtml(res) +
                  "<dt>Metragem estimada</dt><dd>" + formatNumber(estimatedMetragem(res, distancia), 1) + " m</dd>"
                : "<dt>Status</dt><dd>Não dimensionado</dd>") +
            "</dl>";
          circuitBlocks += blockHtml(item.unitLabel + " · " + def.label, body);
        }
      });
    });
    if (!circuitBlocks) circuitBlocks = '<p class="lv-session-note">Nenhum ambiente com dimensionamento.</p>';

    var geral = generalBreakerSelection();
    var geralBlock = blockHtml("Disjuntor geral (fator de diversidade 0,7)",
      '<dl class="lv-kv">' +
        "<dt>Soma Ib dos ambientes</dt><dd>" + formatNumber(geral.somaIb, 2) + " A</dd>" +
        "<dt>× 0,7</dt><dd>" + formatNumber(geral.correnteAjustada, 2) + " A</dd>" +
        "<dt>Disjuntor geral sugerido</dt><dd class='is-safe'>" + generalBreakerText(geral) + "</dd>" +
      "</dl>");

    els.finalRoot.innerHTML =
      blockHtml("Cliente",
        '<dl class="lv-kv">' +
          "<dt>Nome do cliente</dt><dd>" + escapeHtml(state.cliente.nome) + "</dd>" +
        "</dl>"
      ) +
      blockHtml("Dados da obra",
        '<dl class="lv-kv">' +
          "<dt>Tipo</dt><dd>" + escapeHtml(state.obra.tipo) + "</dd>" +
          "<dt>Tensão</dt><dd>" + escapeHtml(state.obra.tensao) + "</dd>" +
        "</dl>"
      ) +
      blockHtml("Ambientes e pontos",
        '<div class="lv-table-wrap"><table class="lv-table"><thead><tr>' +
          "<th>Ambiente</th><th>TUG</th><th>TUE</th><th>Iluminação</th><th>Interruptores</th><th>Potência</th>" +
        "</tr></thead><tbody>" + rowsPoints + "</tbody></table></div>" +
        (rowsPointsDetail
          ? '<div class="lv-table-wrap lv-table-wrap-detail"><table class="lv-table"><thead><tr>' +
              "<th>Ambiente</th><th>Tipo</th><th>Ponto</th><th>Potência</th>" +
            "</tr></thead><tbody>" + rowsPointsDetail + "</tbody></table></div>"
          : "")
      ) +
      blockHtml("Dimensionamento dos ambientes",
        circuitBlocks ||
        '<p class="lv-session-note">Nenhum ambiente foi dimensionado.</p>'
      ) +
      geralBlock +
      (state.dimensionamento.dimsEnabled
        ? blockHtml("Dimensões dos ambientes",
            '<div class="lv-table-wrap"><table class="lv-table"><thead><tr>' +
              "<th>Ambiente</th><th>Área</th><th>Perímetro</th><th>Pé-direito</th>" +
            "</tr></thead><tbody>" + rowsDims + "</tbody></table></div>"
          )
        : "") +
      blockHtml("Resumo geral",
        '<dl class="lv-kv">' +
          "<dt>Total de ambientes</dt><dd>" + formatNumber(t.ambientes) + "</dd>" +
          "<dt>TUG</dt><dd>" + formatNumber(t.tug.pontos) + " " + pointsUnit(t.tug.pontos) + " · " + formatPower(t.tug.potencia) + "</dd>" +
          "<dt>TUE</dt><dd>" + formatNumber(t.tue.pontos) + " " + pointsUnit(t.tue.pontos) + " · " + formatPower(t.tue.potencia) + "</dd>" +
          "<dt>Pontos de iluminação</dt><dd>" + formatNumber(t.iluminacao.pontos) + " " + pointsUnit(t.iluminacao.pontos) + " · " + formatPower(t.iluminacao.potencia) + "</dd>" +
          "<dt>Interruptores</dt><dd>" + formatNumber(t.interruptores) + "</dd>" +
          "<dt>Potência estimada (ambientes)</dt><dd>" + formatPower(t.potencia) + "</dd>" +
          "<dt>Potência dos circuitos</dt><dd>" + formatPower(circuitTotalPower()) + "</dd>" +
          (state.dimensionamento.dimsEnabled
            ? "<dt>Área total</dt><dd>" + formatNumber(t.area, 2) + " m²</dd>"
            : "") +
        "</dl>"
      );

    if (els.finalRoot) applyStagger(els.finalRoot, 6);
    syncDocChoice();
  }

  function blockHtml(title, body) {
    return (
      '<section class="lv-final-block">' +
        "<header><span>" + escapeHtml(title) + "</span></header>" +
        '<div class="lv-final-body">' + body + "</div>" +
      "</section>"
    );
  }



  function syncDocChoice() {
    if (!els.docChoice) return;
    els.docChoice.querySelectorAll(".lv-doc-option").forEach(function (btn) {
      var active = btn.getAttribute("data-doc") === state.docType;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", active ? "true" : "false");
    });
    if (window.DimenVoltSyncSeg) window.DimenVoltSyncSeg(els.docChoice.querySelector(".lv-doc-options"));
    if (state.docType === "materials") {
      renderMaterialsPreview();
    } else {
      if (els.materialsPreview) {
        els.materialsPreview.hidden = true;
        els.materialsPreview.innerHTML = "";
      }
      hideHint(els.materialsHint);
    }
  }

  function renderMaterialsPreview() {
    var container = els.materialsPreview;
    if (!container) return;
    container.hidden = false;
    container.innerHTML =
      '<p class="lv-materials-loading">Carregando catálogo de materiais…</p>';
    hideHint(els.materialsHint);
    ensureMaterialsList()
      .then(function (list) {
        if (state.docType !== "materials") return;
        container.innerHTML = materialsPreviewHtml(list);
      })
      .catch(function (err) {
        console.error(err);
        if (state.docType !== "materials") return;
        container.hidden = true;
        showHint(els.materialsHint);
      });
  }

  // A lista é sempre reconstruída a partir do estado atual (o catálogo JSON é o único cache).
  function ensureMaterialsList() {
    if (!window.DimenVoltMaterials) {
      return Promise.reject(new Error("Serviço de materiais indisponível."));
    }
    return window.DimenVoltMaterials.load()
      .catch(function () {
        throw new Error("Não foi possível carregar o catálogo de materiais. Verifique a conexão e tente novamente.");
      })
      .then(function () {
        var list = window.DimenVoltMaterials.buildMaterialsList({
          totals: computeTotals(),
          units: flattenUnits()
        });
        materialsState.list = list;
        return list;
      });
  }

  function materialsPreviewHtml(list) {
    if (!list || !list.categories || list.categories.length === 0) {
      return '<p class="lv-session-note">Nenhum material identificado para este levantamento.</p>';
    }

    var groups = list.categories.map(function (cat, groupIndex) {
      var rows = cat.items.map(function (item) {
        return (
          '<div class="lv-mat-item' + (item.estimated ? " is-estimated" : "") + '">' +
            '<span class="lv-mat-name">' +
              escapeHtml(item.name) +
              (item.estimated ? '<em>estimado</em>' : "") +
            "</span>" +
            '<span class="lv-mat-qty">' +
              formatNumber(item.quantity) + " " + escapeHtml(item.unit) +
            "</span>" +
          "</div>"
        );
      }).join("");
      return (
        '<section class="lv-mat-group" style="--i:' + Math.min(groupIndex, 6) + '">' +
          '<header>' +
            "<span>" + escapeHtml(cat.name) + "</span>" +
            "<b>" + formatNumber(cat.items.length) + "</b>" +
          "</header>" +
          '<div class="lv-mat-list">' + rows + "</div>" +
        "</section>"
      );
    }).join("");

    var note = list.estimatedItems > 0
      ? '<p class="lv-mat-note">Itens marcados como <b>estimado</b> são aproximações calculadas a partir dos dados do levantamento e devem ser conferidos em campo.</p>'
      : "";

    return (
      '<div class="lv-mat-head">' +
        "<strong>Lista de materiais</strong>" +
        "<span>" + formatNumber(list.totalItems) + " itens" +
          (list.estimatedItems > 0 ? " · " + formatNumber(list.estimatedItems) + " estimados" : "") +
        "</span>" +
      "</div>" +
      groups +
      note
    );
  }

  var pdfReqSeq = 0;

  function resetPdfFeedback() {
    pdfReqSeq++;
    if (els.pdfStatus) {
      els.pdfStatus.classList.remove("is-ok", "is-error");
      els.pdfStatus.textContent = "";
    }
    if (els.btnPdf) {
      els.btnPdf.classList.remove("is-ok", "is-loading");
      els.btnPdf.disabled = false;
      els.btnPdf.setAttribute("aria-busy", "false");
      var label = els.btnPdf.querySelector(".lv-btn-label");
      var tag = els.btnPdf.querySelector("[data-pdf-tag]");
      if (label) label.textContent = "Finalizar levantamento";
      if (tag) tag.textContent = "PDF";
    }
  }

  function selectDoc(type) {
    if (type !== "survey" && type !== "materials") return;
    if (state.docType === type) {
      // clicar na opção já ativa de materiais tenta carregar de novo (ex.: após falha de rede)
      if (type === "materials") renderMaterialsPreview();
      return;
    }
    state.docType = type;
    resetPdfFeedback();
    syncDocChoice();
  }



  function findRoom(id) {
    return state.rooms.find(function (r) { return r.id === id; });
  }

  // Renderiza só o ambiente alterado (mantém o resto da lista estável e permite
  // a animação do toggle/corpo acontecer no elemento recém-criado).
  function rerenderRoom(room, enterSelector) {
    var current = els.ambientesRoot.querySelector('.lv-room[data-room="' + room.id + '"]');
    if (!current) {
      renderAmbientes();
      return;
    }
    // preserva o foco no controle equivalente depois do re-render
    var active = document.activeElement;
    var keepSelector = null;
    if (active && current.contains(active)) {
      var action = active.getAttribute("data-action");
      if (action) {
        keepSelector = '[data-action="' + action + '"]';
        if (active.hasAttribute("data-pt")) keepSelector += '[data-pt="' + active.getAttribute("data-pt") + '"]';
        if (active.closest("[data-unit]")) {
          keepSelector = '[data-unit="' + active.closest("[data-unit]").getAttribute("data-unit") + '"] ' + keepSelector;
        }
      } else if (active.matches && active.matches("input[data-field]")) {
        var f = active.getAttribute("data-field");
        keepSelector = active.hasAttribute("data-idx")
          ? 'input[data-field="' + f + '"][data-idx="' + active.getAttribute("data-idx") + '"]'
          : 'input[data-field="' + f + '"]';
      }
    }
    var oldToggle = current.querySelector('[data-action="toggle"]');
    var holder = document.createElement("div");
    holder.innerHTML = roomHtml(room);
    var next = holder.firstElementChild;
    if (!next) {
      renderAmbientes();
      return;
    }
    var newToggle = oldToggle ? next.querySelector('[data-action="toggle"]') : null;
    current.replaceWith(next);
    // mantém o nó do toggle (já no documento) para o knob transitar nos dois sentidos
    if (oldToggle && newToggle) {
      newToggle.replaceWith(oldToggle);
      void oldToggle.offsetWidth;
      oldToggle.classList.toggle("is-on", room.enabled);
      oldToggle.setAttribute("aria-pressed", room.enabled ? "true" : "false");
      oldToggle.setAttribute("aria-label", (room.enabled ? "Desativar " : "Ativar ") + room.label);
    }
    if (enterSelector) {
      var nodes = next.querySelectorAll(enterSelector);
      if (nodes.length) playEnter(nodes[nodes.length - 1]);
    }
    if (keepSelector) {
      var again = next.querySelector(keepSelector);
      if (again && !again.disabled) {
        again.focus({ preventScroll: true });
      } else if (again) {
        // controle atingiu o limite e ficou desabilitado: foca o irmão habilitado ou o título da sala
        var control = again.closest(".lv-qty-control");
        var sibling = control ? control.querySelector("button:not([disabled])") : null;
        if (sibling) {
          sibling.focus({ preventScroll: true });
        } else {
          var fallback = next.querySelector(".lv-room-title strong");
          if (fallback) {
            fallback.setAttribute("tabindex", "-1");
            fallback.focus({ preventScroll: true });
          }
        }
      }
    }
  }

  els.ambientesRoot.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-action]");
    if (!btn || btn.disabled) return;
    var article = btn.closest("[data-room]");
    if (!article) return;
    var room = findRoom(article.getAttribute("data-room"));
    if (!room) return;
    var action = btn.getAttribute("data-action");
    if (action === "toggle") {
      haptic("medium");
      setRoomEnabled(room, !room.enabled);
      rerenderRoom(room, room.enabled ? ".lv-room-body" : null);
      scheduleDraftSave();
    } else if (action === "qty-inc") {
      haptic("selection");
      syncRoomCount(room, room.count + 1);
      rerenderRoom(room, ".lv-unit");
      scheduleDraftSave();
    } else if (action === "qty-dec") {
      haptic("selection");
      syncRoomCount(room, room.count - 1);
      rerenderRoom(room);
      scheduleDraftSave();
    } else if (action === "pt-inc" || action === "pt-dec") {
      haptic("selection");
      var unitEl = btn.closest("[data-unit]");
      var index = unitEl ? parseInt(unitEl.getAttribute("data-unit"), 10) : -1;
      var type = btn.getAttribute("data-pt");
      var unit = room.units[index];
      if (!unit || !type || !POINT_DEFS[type]) return;
      var delta = action === "pt-inc" ? 1 : -1;
      syncPointCount(unit, type, unit[type].length + delta);
      rerenderRoom(room, action === "pt-inc" ? '[data-point="' + type + '"] .lv-pt-input' : null);
      scheduleDraftSave();
    }
  });

  els.ambientesRoot.addEventListener("input", function (e) {
    var input = e.target.closest("input[data-field]");
    if (!input) return;
    var article = input.closest("[data-room]");
    var unitEl = input.closest("[data-unit]");
    if (!article || !unitEl) return;
    var room = findRoom(article.getAttribute("data-room"));
    var index = parseInt(unitEl.getAttribute("data-unit"), 10);
    if (!room || !room.units[index]) return;
    var unit = room.units[index];
    var field = input.getAttribute("data-field");
    if (field === "tug.potencia" || field === "tue.potencia" || field === "iluminacao.potencia") {
      var type = field.split(".")[0];
      setPointPower(unit, type, parseInt(input.getAttribute("data-idx"), 10), input.value);
      // o elemento da unidade (não o artigo da sala): com 2+ unidades os totais são por unidade
      refreshUnitTotals(unitEl, unit);
    } else if (field === "interruptores") {
      unit[field] = clampInt(input.value, 0, 100000);
    } else {
      // valores negativos são tratados como 0 (o campo é normalizado no blur)
      unit[field] = Math.max(0, num(input.value));
    }
    scheduleDraftSave();
  });

  els.ambientesRoot.addEventListener("change", function (e) {
    var input = e.target.closest("input[data-field]");
    if (!input) return;
    if (input.getAttribute("data-field") === "interruptores") {
      input.value = String(clampInt(input.value, 0, 100000));
    } else if (num(input.value) < 0) {
      input.value = "0";
    }
  });

  function refreshUnitTotals(unitEl, unit) {
    setLive(unitEl.querySelector('[data-live="tug-power"]'), formatPower(unitTugPower(unit)));
    setLive(unitEl.querySelector('[data-live="tue-power"]'), formatPower(unitTuePower(unit)));
    setLive(unitEl.querySelector('[data-live="iluminacao-power"]'), formatPower(unitIluminacaoPower(unit)));
    setLive(unitEl.querySelector('[data-live="unit-tug"]'), unitTugCount(unit) + " pt · " + formatPower(unitTugPower(unit)));
    setLive(unitEl.querySelector('[data-live="unit-tue"]'), unitTueCount(unit) + " pt · " + formatPower(unitTuePower(unit)));
    setLive(unitEl.querySelector('[data-live="unit-ill"]'), unitIluminacaoCount(unit) + " pt · " + formatPower(unitIluminacaoPower(unit)));
    setLive(unitEl.querySelector('[data-live="unit-total"]'), formatPower(unitPower(unit)));
  }

  els.dimensionamentoRoot.addEventListener("click", function (e) {
    var hit = e.target.closest("[data-action='toggle-type']");
    if (!hit) return;
    haptic("light");
    var card = hit.closest(".lv-circuit-type-card");
    if (!card) return;
    var body = card.querySelector(".lv-circuit-type-body");
    var toggle = card.querySelector(".lv-toggle-type");
    if (!body || !toggle) return;
    var expanded = !body.hidden;
    toggle.setAttribute("aria-expanded", expanded ? "false" : "true");
    toggle.classList.toggle("is-collapsed", expanded);
    var nameEl = card.querySelector(".lv-circuit-type-title strong");
    var name = nameEl ? nameEl.textContent : "";
    toggle.setAttribute("aria-label", (expanded ? "Expandir " : "Recolher ") + name);
    card.classList.toggle("is-expanded", !expanded);
    body.classList.remove("is-collapsing", "is-expanding");
    if (motionReduced()) {
      body.hidden = expanded;
      return;
    }
    if (expanded) {
      body.classList.add("is-collapsing");
      window.setTimeout(function () {
        if (!body.classList.contains("is-collapsing")) return;
        body.classList.remove("is-collapsing");
        body.hidden = true;
      }, 120);
    } else {
      body.hidden = false;
      void body.offsetWidth;
      body.classList.add("is-expanding");
      window.setTimeout(function () {
        body.classList.remove("is-expanding");
      }, 200);
    }
  });

  els.dimensionamentoRoot.addEventListener("input", function (e) {
    var input = e.target.closest("input[data-field]");
    if (!input) return;
    var field = input.getAttribute("data-field");
    var subCard = input.closest("[data-dim-index][data-circuit-type]");
    if (!subCard) return;
    var index = parseInt(subCard.getAttribute("data-dim-index"), 10);
    var tipo = subCard.getAttribute("data-circuit-type");
    var items = flattenUnits();
    var item = items[index];
    if (!item) return;
    var pointId = input.getAttribute("data-point-id");
    var res;
    var distancia = Math.max(0, num(input.value));
    if (pointId) {

      var point = (item.unit.tue || []).find(function (p) { return num(p.id) === num(pointId); });
      if (!point) return;
      ensureTueDim(point);
      point.distancia = distancia;
      res = dimensionUnit(item.unit, tipo, pointId);
    } else {

      item.unit.dimensionamento[tipo].distancia = distancia;
      res = dimensionUnit(item.unit, tipo);
    }
    var resultKey = index + '-' + tipo + (pointId ? '-' + pointId : '');
    var box = subCard.querySelector('[data-result="' + resultKey + '"]');
    if (box) {
      var hadResult = !!box.querySelector(".lv-circuit-result");
      box.innerHTML = circuitResultHtmlForUnit(item.unit, tipo, res, pointId);
      if (!hadResult) {
        playEnter(box.querySelector(".lv-circuit-result"));
        if (box.querySelector(".lv-circuit-result")) haptic("selection");
      }
      if (box.querySelector(".lv-circuit-result")) hideHint(els.dimensionamentoHint);
    }
    scheduleDraftSave();
  });

  els.dimensionamentoRoot.addEventListener("change", function (e) {
    var input = e.target.closest("input[data-field]");
    if (input && num(input.value) < 0) input.value = "0";
  });

  function circuitResultHtmlForUnit(u, tipo, res, pointId) {
    var dim, distancia, potencia, error;
    if (tipo === "tue" && pointId) {
      var point = (u.tue || []).find(function (p) { return num(p.id) === num(pointId); });
      if (!point) return '';
      ensureTueDim(point);
      dim = point;
      distancia = num(point.distancia);
      potencia = num(point.potencia);
      error = point.error;
    } else {
      dim = u.dimensionamento[tipo];
      distancia = num(dim.distancia);
      potencia = num(unitPointPower(u, tipo));
      error = dim.error;
    }
    var def = CIRCUIT_DEFS.find(function (d) { return d.key === tipo; });
    if (error) {
      return '<p class="lv-circuit-note is-error">' + escapeHtml(error) + "</p>";
    }
    if (res && res.ok) {
      var condutores = conductorCountFor(res);
      var metragem = estimatedMetragem(res, distancia);
      return (
        '<div class="lv-circuit-result">' +
        '<dl class="lv-kv">' +
        "<dt>Corrente (Ib)</dt><dd>" + formatNumber(res.ib, 2) + ' A</dd>' +
        "<dt>Condutor (fase)</dt><dd>" + escapeHtml(res.texts.phase) + '</dd>' +
        "<dt>Disjuntor</dt><dd>" + res.breaker + ' A</dd>' +
        "<dt>Queda de tensão</dt><dd>" + formatNumber(res.dropPct, 2) + ' %</dd>' +
        "<dt>Status</dt><dd class='" + (res.status.class === 'safe' ? 'is-safe' : 'is-warn') + "'>" + escapeHtml(res.status.text) + '</dd>' +
        '</dl>' +
        '<p class="lv-circuit-meta">Distância: ' + formatNumber(distancia, 1) + ' m · Metragem estimada: ' + formatNumber(metragem, 1) + ' m</p>' +
        '</div>'
      );
    }
    if (potencia > 0 && distancia <= 0) {
      return '<p class="lv-circuit-note">Informe a distância para dimensionar este circuito.</p>';
    }
    return '<p class="lv-circuit-note">Informe a distância do circuito ' + (def ? def.label : tipo) + ' para dimensionar.</p>';
  }

  els.advancedRoot.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-action]");
    if (!btn) return;
    if (btn.getAttribute("data-action") === "toggle-dims") {
      haptic("medium");
      state.dimensionamento.dimsEnabled = !state.dimensionamento.dimsEnabled;
      var on = state.dimensionamento.dimsEnabled;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", (on ? "Desativar" : "Ativar") + " dimensões dos ambientes");
      var root = document.getElementById("dimensoesRoot");
      if (!root) return;
      if (on) {
        root.hidden = false;
        root.innerHTML = dimensoesHtml();
        playEnter(root.querySelector(".lv-dim-card"));
      } else {
        root.hidden = true;
        root.innerHTML = "";
      }
      scheduleDraftSave();
    }
  });

  els.advancedRoot.addEventListener("input", function (e) {
    var input = e.target.closest("input[data-field]");
    if (!input) return;
    var article = input.closest("[data-dim-index]");
    if (!article) return;
    var index = parseInt(article.getAttribute("data-dim-index"), 10);
    var items = flattenUnits();
    var item = items[index];
    if (!item) return;
    item.unit[input.getAttribute("data-field")] = Math.max(0, num(input.value));
    var areaEl = article.querySelector('[data-live="area"]');
    var periEl = article.querySelector('[data-live="perimetro"]');
    if (areaEl) areaEl.textContent = formatNumber(unitArea(item.unit), 2) + " m²";
    if (periEl) periEl.textContent = formatNumber(unitPerimeter(item.unit), 2) + " m";
    scheduleDraftSave();
  });

  els.advancedRoot.addEventListener("change", function (e) {
    var input = e.target.closest("input[data-field]");
    if (input && num(input.value) < 0) input.value = "0";
  });

  document.querySelectorAll(".lv-seg").forEach(function (group) {
    group.addEventListener("click", function (e) {
      var btn = e.target.closest(".lv-seg-btn");
      if (!btn) return;
      haptic("selection");
      group.querySelectorAll(".lv-seg-btn").forEach(function (b) {
        var active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-checked", active ? "true" : "false");
      });
      var key = group.getAttribute("data-group");
      state.obra[key] = btn.getAttribute("data-value");
      if (window.DimenVoltSyncSeg) window.DimenVoltSyncSeg(group);
      positionSegPill(group);
      scheduleDraftSave();
    });
  });

  els.docChoice.addEventListener("click", function (e) {
    var btn = e.target.closest(".lv-doc-option");
    if (!btn) return;
    haptic("selection");
    selectDoc(btn.getAttribute("data-doc"));
    scheduleDraftSave();
  });

  function positionSegPill(group) {
    var pill = group.querySelector(".lv-seg-pill");
    var btn = group.querySelector(".lv-seg-btn.is-active");
    if (!pill || !btn || btn.offsetWidth === 0) return;
    pill.style.width = btn.offsetWidth + "px";
    pill.style.height = btn.offsetHeight + "px";
    pill.style.transform = "translate(" + btn.offsetLeft + "px, " + btn.offsetTop + "px)";
  }

  function positionSegPills() {
    document.querySelectorAll(".lv-seg").forEach(positionSegPill);
  }

  function initSegPills() {
    document.querySelectorAll(".lv-seg").forEach(function (group) {
      var pill = group.querySelector(".lv-seg-pill");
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
      positionSegPills();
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

  els.clienteNome.addEventListener("input", function () {
    state.cliente.nome = els.clienteNome.value;
    hideHint(els.clienteHint);
    els.clienteNome.classList.remove("is-invalid");
    els.clienteNome.removeAttribute("aria-invalid");
    scheduleDraftSave();
  });

  document.getElementById("formObra").addEventListener("submit", function (e) {
    e.preventDefault();
    tryNext();
  });



  function buildPdfPayload() {
    var totals = computeTotals();
    var units = flattenUnits();
    var payload = {
      generatedAt: new Date().toISOString(),
      cliente: {
        nome: state.cliente.nome || "Cliente sem identificação"
      },
      obra: {
        tipo: state.obra.tipo,
        tensao: state.obra.tensao
      },
      units: units.map(function (item) {
        var u = item.unit;
        var dim = u.dimensionamento;
        var circuitos = [];
        CIRCUIT_DEFS.forEach(function (def) {
          var tipo = def.key;
          if (tipo === "tue") {
            (u.tue || []).forEach(function (p) {
              ensureTueDim(p);
              var potencia = num(p.potencia);
              if (potencia <= 0) return;
              var res = p.result;
              var distancia = num(p.distancia);
              circuitos.push({
                tipo: tipo,
                badge: def.badge,
                label: def.label,
                ponto: p.id,
                potencia: potencia,
                distancia: distancia,
                resultado: res && res.ok ? {
                  corrente: res.ib,
                  disjuntor: res.breaker,
                  secao: res.section,
                  quedaTensao: res.dropPct,
                  status: res.status.text,
                  condutores: conductorCountFor(res),
                  metragem: Math.round(conductorCountFor(res) * distancia * 10) / 10,
                  motivo: res.reason
                } : null,
                erro: p.error || null
              });
            });
          } else {
            var d = dim[tipo];
            var res = d.result;
            var distancia = num(d.distancia);
            var potencia = num(unitPointPower(u, tipo));
            if (potencia <= 0) return;
            circuitos.push({
              tipo: tipo,
              badge: def.badge,
              label: def.label,
              potencia: potencia,
              distancia: distancia,
              resultado: res && res.ok ? {
                corrente: res.ib,
                disjuntor: res.breaker,
                secao: res.section,
                quedaTensao: res.dropPct,
                status: res.status.text,
                condutores: conductorCountFor(res),
                metragem: Math.round(conductorCountFor(res) * distancia * 10) / 10,
                motivo: res.reason
              } : null,
              erro: d.error || null
            });
          }
        });
        return {
          label: item.unitLabel,
          room: item.roomLabel,
          tug: (u.tug || []).map(function (p) {
            return { id: num(p.id), potencia: num(p.potencia) };
          }),
          tue: (u.tue || []).map(function (p) {
            return { id: num(p.id), potencia: num(p.potencia) };
          }),
          iluminacao: (u.iluminacao || []).map(function (p) {
            return { id: num(p.id), potencia: num(p.potencia) };
          }),
          interruptores: num(u.interruptores),
          potencia: unitPower(u),
          comprimento: num(u.comprimento),
          largura: num(u.largura),
          altura: num(u.altura),
          circuitos: circuitos
        };
      }),
      totals: {
        ambientes: totals.ambientes,
        tug: { pontos: totals.tug.pontos, potencia: totals.tug.potencia },
        tue: { pontos: totals.tue.pontos, potencia: totals.tue.potencia },
        iluminacao: { pontos: totals.iluminacao.pontos, potencia: totals.iluminacao.potencia },
        interruptores: totals.interruptores,
        pontos: totals.tug.pontos + totals.tue.pontos + totals.iluminacao.pontos + totals.interruptores,
        potencia: totals.potencia,
        area: totals.area,
        perimetro: totals.perimetro
      },
      dimensoesAtivadas: state.dimensionamento.dimsEnabled,
      disjuntorGeral: generalBreakerSelection(),
      circuits: CIRCUIT_DEFS.map(function (def) {
        var key = def.key;
        var potencia = 0;
        var distancia = 0;
        flattenUnits().forEach(function (item) {
          var u = item.unit;
          if (key === "tue") {
            (u.tue || []).forEach(function (p) {
              ensureTueDim(p);
              if (num(p.potencia) > 0) {
                potencia += num(p.potencia);
                distancia = Math.max(distancia, num(p.distancia));
              }
            });
          } else if (unitPointPower(u, key) > 0) {
            potencia += unitPointPower(u, key);
            distancia = Math.max(distancia, num(u.dimensionamento[key].distancia));
          }
        });
        return {
          key: key,
          label: def.label,
          badge: def.badge,
          potencia: potencia,
          distancia: distancia
        };
      })
    };

    if (state.docType === "materials" && materialsState.list) {
      payload.includeMaterials = true;
      payload.materials = materialsState.list.items.map(function (item) {
        return {
          id: item.id,
          name: item.name,
          description: item.description,
          unit: item.unit,
          category: item.category,
          categoryName: item.categoryName,
          quantity: item.quantity,
          estimated: item.estimated
        };
      });
    }

    return payload;
  }

  function generatePdf() {
    if (!window.DimenVoltReport) {
      return Promise.reject(new Error("Infraestrutura de PDF indisponível."));
    }

    var includeMaterials = state.docType === "materials";

    return Promise.resolve()
      .then(function () {
        if (!includeMaterials) return;
        return ensureMaterialsList().then(function (list) {
          hideHint(els.materialsHint);
          if (els.materialsPreview && els.materialsPreview.hidden) {
            els.materialsPreview.hidden = false;
            els.materialsPreview.innerHTML = materialsPreviewHtml(list);
          }
        });
      })
      .then(function () {
        var payload = buildPdfPayload();
        var safeName = String(state.cliente.nome || "levantamento")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^\w\-]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 40) || "levantamento";
        var suffix = includeMaterials ? "-Materiais" : "";
        return window.DimenVoltReport.download(
          "/api/report/levantamento",
          payload,
          "DimenVolt-Studio-Levantamento" + suffix + "-" + safeName + ".pdf"
        );
      });
  }

  els.btnPdf.addEventListener("click", function () {
    haptic("heavy");
    var reqId = ++pdfReqSeq;
    els.btnPdf.disabled = true;
    els.btnPdf.classList.add("is-loading");
    els.btnPdf.classList.remove("is-ok");
    var btnPdfLabel = els.btnPdf.querySelector(".lv-btn-label");
    var btnPdfTag = els.btnPdf.querySelector("[data-pdf-tag]");
    if (btnPdfLabel) btnPdfLabel.textContent = "Gerando PDF…";
    els.pdfStatus.classList.remove("is-ok", "is-error");
    els.pdfStatus.textContent =
      state.docType === "materials"
        ? "Gerando relatório com materiais…"
        : "Gerando relatório…";
    generatePdf()
      .then(function (res) {
        if (reqId !== pdfReqSeq) return;
        haptic("success");
        els.pdfStatus.classList.add("is-ok");
        if (res && res.fallback) {
          els.pdfStatus.textContent = "Janela de impressão aberta — salve como PDF.";
          if (btnPdfLabel) btnPdfLabel.textContent = "Finalizar levantamento";
          if (btnPdfTag) btnPdfTag.textContent = "PDF";
          return;
        }
        els.pdfStatus.textContent = "PDF gerado com sucesso.";
        els.btnPdf.classList.add("is-ok");
        if (btnPdfLabel) btnPdfLabel.textContent = "Levantamento concluído";
        if (btnPdfTag) btnPdfTag.textContent = "Pronto";
      })
      .catch(function (err) {
        if (reqId !== pdfReqSeq) return;
        haptic("error");
        console.error(err);
        els.pdfStatus.classList.add("is-error");
        els.pdfStatus.textContent =
          (err && err.message) || "Falha ao gerar o PDF.";
        if (btnPdfLabel) btnPdfLabel.textContent = "Finalizar levantamento";
        if (btnPdfTag) btnPdfTag.textContent = "PDF";
      })
      .finally(function () {
        if (reqId !== pdfReqSeq) return;
        els.btnPdf.disabled = false;
        els.btnPdf.classList.remove("is-loading");
      });
  });

  updateProgress(0);
  initDraft();
})();
