(function () {
  function haptic(name) {
    var h = window.DimenVoltHaptics;
    if (h && typeof h[name] === "function") h[name]();
  }

  function text(id) {
    var el = document.getElementById(id);
    return el ? String(el.textContent || "").trim() : "";
  }

  function value(id) {
    var el = document.getElementById(id);
    return el ? String(el.value || "").trim() : "";
  }

  function parseNumber(raw) {
    if (!raw) return NaN;
    var cleaned = String(raw).replace(/[^\d.,-]/g, "").replace(",", ".");
    return parseFloat(cleaned);
  }

  // Texto já formatado em pt-BR (ex.: "1.363,64 A", "4,41 V", "2,00 %") → número
  function parseDisplayNumber(raw) {
    if (raw == null || raw === "") return NaN;
    var s = String(raw).replace(/[^\d.,-]/g, "");
    if (s.indexOf(",") !== -1) s = s.replace(/\./g, "").replace(",", ".");
    return parseFloat(s);
  }

  // Prefere o valor numérico bruto (data-value) exposto pela tela ao texto formatado
  function resultNumber(id) {
    var el = document.getElementById(id);
    if (el && el.dataset && el.dataset.value !== undefined && el.dataset.value !== "") {
      var v = parseFloat(el.dataset.value);
      if (isFinite(v)) return v;
    }
    return parseDisplayNumber(text(id));
  }

  var PDF_FIELD_LABELS = {
    voltage: "Tensão (V)",
    power: "Potência (W)",
    length: "Comprimento do cabo (m)",
    connectionType: "Tipo de ligação",
    circuitType: "Tipo de circuito",
    installMethod: "Método de instalação",
    material: "Material do condutor",
    ambientCondition: "Condição ambiente",
    groupedCircuits: "Circuitos agrupados",
    loadedConductors: "Condutores carregados",
    maxDrop: "Queda de tensão máxima (%)",
    powerFactor: "Fator de potência",
    safetyMargin: "Margem de segurança",
    currentIb: "Corrente de projeto (Ib)",
    ampacityIz: "Capacidade do cabo (Iz)",
    breakerA: "Disjuntor (A)",
    dropV: "Queda de tensão (V)",
    dropPct: "Queda de tensão (%)",
    cable: "Cabo recomendado",
    factors: "Fatores de correção",
    status: "Status de segurança",
    sectionMm2: "Seção do condutor (mm²)",
    reason: "Justificativa técnica",
    neutral: "Condutor neutro",
    pe: "Condutor PE",
    thermalMargin: "Margem térmica",
    alternative: "Recomendação",
  };

  function prettyError(message) {
    var msg = String(message || "");
    var m = msg.match(/^(Campo [^:]+):\s*(.+)$/);
    if (!m) return msg;
    var field = m[2].split(".")[0].split("[")[0].trim();
    var label = PDF_FIELD_LABELS[field];
    return label ? m[1] + ": " + label : msg;
  }

  function extractSectionMm2(cableText) {
    var match = String(cableText).match(/(\d+(?:[.,]\d+)?)\s*mm/i);
    if (!match) return NaN;
    return parseFloat(match[1].replace(",", "."));
  }

  function collectPayload() {
    var cable = text("res-cable");
    var factors = text("res-factors");
    var status = text("res-status");
    var reason = text("report-reason-text");
    var alternativeEl = document.getElementById("report-alternative");
    var alternative =
      alternativeEl && alternativeEl.style.display !== "none"
        ? text("report-alternative-text")
        : "";

    return {
      generatedAt: new Date().toISOString(),
      inputs: {
        voltage: parseNumber(value("voltage")),
        power: parseNumber(value("power")),
        length: parseNumber(value("length")),
        connectionType: value("connectionType"),
        circuitType: value("circuitType"),
        installMethod: value("installMethod"),
        material: value("material"),
        ambientCondition: value("ambientCondition"),
        groupedCircuits: Math.round(parseNumber(value("groupedCircuits"))),
        loadedConductors: parseNumber(value("loadedConductors")),
        maxDrop: parseNumber(value("maxDrop")),
        powerFactor: parseNumber(value("powerFactorSelect")),
        safetyMargin: value("safetyMargin") || "recommended",
      },
      results: {
        currentIb: resultNumber("res-current"),
        ampacityIz: resultNumber("res-ampacity"),
        breakerA: resultNumber("res-breaker"),
        dropV: resultNumber("res-drop-v"),
        dropPct: resultNumber("res-drop-pct"),
        cable: cable,
        factors: factors,
        status: status,
        sectionMm2: extractSectionMm2(cable),
        reason: reason && reason !== "--" ? reason : "",
        neutral: text("report-neutral"),
        pe: text("report-pe"),
        thermalMargin: text("report-thermal-margin"),
        alternative: alternative,
      },
    };
  }

  var pdfOkTimer = null;

  function setButtonState(btn, loading) {
    if (!btn) return;
    btn.disabled = !!loading;
    btn.classList.toggle("is-loading", !!loading);
    btn.setAttribute("aria-busy", loading ? "true" : "false");
    if (loading) btn.classList.remove("is-ok");
    var label = btn.querySelector(".pdf-btn-label");
    if (label) {
      label.textContent = loading ? "Gerando PDF..." : "Gerar relatório PDF";
    }
  }

  function downloadFromEndpoint(endpoint, payload, filename) {
    // No app Android (Capacitor) o PDF é gerado no próprio aparelho.
    if (window.DimenVoltNativePdf && typeof window.DimenVoltNativePdf.download === "function") {
      return window.DimenVoltNativePdf.download(endpoint, payload, filename);
    }
    return fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(function (response) {
      if (!response.ok) {
        return response
          .json()
          .catch(function () {
            return {};
          })
          .then(function (errBody) {
            throw new Error(
              (errBody && errBody.error) || "Não foi possível gerar o relatório PDF."
            );
          });
      }
      return response.blob();
    }).then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }).catch(function (serverErr) {
      return clientSideFallback(endpoint, payload, serverErr);
    });
  }

  function clientSideFallback(endpoint, payload, serverErr) {
    if (!window.DimenVoltPdf) {
      throw serverErr;
    }
    var Pdf = window.DimenVoltPdf;
    var html;
    if (endpoint.indexOf("/api/report/pdf") !== -1) {
      html = Pdf.buildReportHtml(Pdf.validateReportPayload(payload));
    } else if (endpoint.indexOf("/api/report/levantamento") !== -1) {
      html = Pdf.buildLevantamentoHtml(Pdf.validateLevantamentoPayload(payload));
    } else if (endpoint.indexOf("/api/report/quadro") !== -1) {
      html = Pdf.buildQuadroHtml(Pdf.validateQuadroPayload(payload));
    } else {
      throw serverErr;
    }
    return printHtml(html);
  }

  function printHtml(html) {
    return new Promise(function (resolve, reject) {
      var iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.style.cssText =
        "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0.01;pointer-events:none;";
      document.body.appendChild(iframe);
      var win = iframe.contentWindow;
      var doc = win.document;
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(function () {
        try {
          win.focus();
          win.print();
          resolve({ fallback: true });
        } catch (err) {
          reject(err);
        } finally {
          setTimeout(function () {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 500);
        }
      }, 250);
    });
  }

  window.DimenVoltReport = {
    download: downloadFromEndpoint,
  };

  function showToast(message) {
    var el = document.querySelector(".dv-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "dv-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
      void el.offsetWidth;
    }
    el.textContent = message;
    el.classList.add("is-error", "is-show");
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () {
      el.classList.remove("is-show");
    }, 3200);
  }

  async function downloadPdf() {
    var btn = document.getElementById("btn-generate-pdf");
    var resultContainer = document.getElementById("result-container");
    if (!resultContainer || resultContainer.style.display === "none") {
      haptic("warning");
      showToast("Calcule o dimensionamento antes de gerar o relatório.");
      return;
    }

    var payload = collectPayload();
    if (
      !Number.isFinite(payload.results.currentIb) ||
      !Number.isFinite(payload.results.ampacityIz) ||
      !payload.results.cable ||
      payload.results.cable === "--"
    ) {
      haptic("warning");
      showToast("Resultados incompletos. Calcule novamente antes de gerar o PDF.");
      return;
    }

    haptic("heavy");
    window.clearTimeout(pdfOkTimer);
    setButtonState(btn, true);

    var succeeded = false;
    try {
      var now = new Date();
      var stamp =
        now.getFullYear() +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(now.getDate()).padStart(2, "0");
      var filename = "DimenVolt-Relatorio-" + stamp + ".pdf";
      var result = await downloadFromEndpoint("/api/report/pdf", payload, filename);
      succeeded = true;
      haptic("success");
      setButtonState(btn, false);
      if (btn) btn.classList.add("is-ok");
      var label = btn ? btn.querySelector(".pdf-btn-label") : null;
      if (label) label.textContent = result && result.fallback ? "Janela de impressão aberta" : "Relatório gerado";
      pdfOkTimer = window.setTimeout(function () {
        if (!btn) return;
        btn.classList.remove("is-ok");
        setButtonState(btn, false);
      }, 1200);
    } catch (err) {
      haptic("error");
      console.error(err);
      showToast(prettyError(err && err.message) || "Falha ao gerar o PDF.");
    } finally {
      if (!succeeded) setButtonState(btn, false);
    }
  }

  function init() {
    var btn = document.getElementById("btn-generate-pdf");
    if (!btn) return;
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      downloadPdf();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
