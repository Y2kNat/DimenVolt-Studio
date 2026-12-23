(function() {
  'use strict';

  var engine = window.DimenVoltMotor;

  function haptic(name) {
    var h = window.DimenVoltHaptics;
    if (h && typeof h[name] === 'function') h[name]();
  }

  var advancedToggle = document.getElementById('advanced-toggle');
  var advancedSection = document.getElementById('advanced-section');

  function setAdvancedOpen(open) {
    if (!advancedToggle || !advancedSection) return;
    advancedToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    advancedToggle.classList.toggle('open', open);
    advancedSection.classList.toggle('visible', open);
    if (open) {
      advancedSection.removeAttribute('inert');
    } else {
      advancedSection.setAttribute('inert', '');
    }
  }

  if (advancedToggle && advancedSection) {
    advancedToggle.addEventListener('click', function() {
      haptic('light');
      setAdvancedOpen(!advancedSection.classList.contains('visible'));
    });
  }

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  var powerFactorSelect = document.getElementById('powerFactorSelect');

  function getUserPowerFactor() {
    if (powerFactorSelect) {
      var val = parseFloat(powerFactorSelect.value);
      if (!isNaN(val) && val > 0 && val <= 1) return val;
    }
    return 0.92;
  }

  // Aceita vírgula ou ponto como separador decimal; qualquer outro texto vira NaN.
  function parseDecimal(raw) {
    var s = String(raw == null ? '' : raw).trim().replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return parseFloat(s);
  }

  function fmt2(value) {
    return Number(value).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function fmt1(value) {
    return Number(value).toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    });
  }

  function fmtCurrent(value) {
    if (Math.abs(Number(value)) < 0.01) {
      return Number(value).toLocaleString('pt-BR', {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4
      }) + ' A';
    }
    return fmt2(value) + ' A';
  }

  function fmtSection(value) {
    return String(value).replace('.', ',');
  }

  var LIMITS = {
    voltage: { min: 1, max: 1000 },
    power: { min: 1, max: 5000000 },
    length: { min: 0.1, max: 10000 },
    groupedCircuits: { min: 1, max: 20 },
    maxDrop: { min: 0.5, max: 15 }
  };

  function icon(name) {
    return window.DimenVoltIcon ? window.DimenVoltIcon(name) : '';
  }

  var form = document.getElementById('calc-form');
  var resultContainer = document.getElementById('result-container');
  var calcReport = document.getElementById('calculation-report');
  var reportAlternative = document.getElementById('report-alternative');
  var readoutIdle = document.getElementById('readoutIdle');
  var submitBtn = document.querySelector('.btn-calculate');
  var voltageInput = document.getElementById('voltage');
  var powerInput = document.getElementById('power');
  var lengthInput = document.getElementById('length');
  var connectionTypeSelect = document.getElementById('connectionType');
  var circuitTypeSelect = document.getElementById('circuitType');
  var installMethodSelect = document.getElementById('installMethod');
  var safetyMarginSelect = document.getElementById('safetyMargin');
  var materialSelect = document.getElementById('material');
  var ambientConditionSelect = document.getElementById('ambientCondition');
  var groupedCircuitsInput = document.getElementById('groupedCircuits');
  var loadedConductorsSelect = document.getElementById('loadedConductors');
  var maxDropInput = document.getElementById('maxDrop');

  var allInputs = [voltageInput, powerInput, lengthInput, connectionTypeSelect, circuitTypeSelect, installMethodSelect, safetyMarginSelect, materialSelect, ambientConditionSelect, groupedCircuitsInput, loadedConductorsSelect, maxDropInput];
  if (powerFactorSelect) allInputs.push(powerFactorSelect);

  function errorElFor(input) {
    if (!input) return null;
    var id = input.getAttribute('aria-describedby');
    return id ? document.getElementById(id) : null;
  }

  function clearFieldError(input) {
    if (!input) return;
    input.classList.remove('error');
    input.removeAttribute('aria-invalid');
    var err = errorElFor(input);
    if (err) err.classList.remove('visible');
  }

  function clearFieldErrors() {
    allInputs.forEach(clearFieldError);
  }

  function showFieldError(inputEl, errorEl, message) {
    if (inputEl) {
      inputEl.setAttribute('aria-invalid', 'true');
      inputEl.classList.remove('error');
      void inputEl.offsetWidth;
      inputEl.classList.add('error');
    }
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.remove('visible');
      void errorEl.offsetWidth;
      errorEl.classList.add('visible');
    }
  }

  function validateField(inputEl, label, min, max, integer) {
    var raw = String(inputEl.value == null ? '' : inputEl.value).trim();
    var value = parseDecimal(raw);
    if (!raw || isNaN(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      showFieldError(inputEl, errorElFor(inputEl), label);
      return null;
    }
    clearFieldError(inputEl);
    return value;
  }

  function hideResults() {
    var wasVisible = resultContainer.style.display !== 'none';
    resultContainer.style.display = 'none';
    calcReport.style.display = 'none';
    reportAlternative.style.display = 'none';
    var readout = document.querySelector('.calc-readout');
    if (readout) readout.classList.remove('has-result');
    if (readoutIdle) readoutIdle.hidden = false;
    if (!wasVisible) return;
    var cleared = ['res-current', 'res-ampacity', 'res-drop-v', 'res-drop-pct', 'res-breaker'];
    cleared.forEach(function (id) {
      var el = document.getElementById(id);
      el.textContent = '0';
      el.removeAttribute('data-value');
    });
    document.getElementById('res-cable').textContent = '--';
    document.getElementById('res-factors').textContent = '--';
    var status = document.getElementById('res-status');
    status.textContent = '--';
    status.removeAttribute('data-status');
    document.getElementById('safety-message').innerHTML = '';
  }

  function performCalculation(e) {
    if (e) e.preventDefault();
    if (!engine || !engine.isReady()) {
      alert('Bases de dados ainda estão carregando. Aguarde.');
      return;
    }

    var voltage = validateField(voltageInput, 'Informe uma tensão entre 1 e 1000 V.', LIMITS.voltage.min, LIMITS.voltage.max);
    var power = validateField(powerInput, 'Informe uma potência entre 1 e 5.000.000 W.', LIMITS.power.min, LIMITS.power.max);
    var length = validateField(lengthInput, 'Informe um comprimento entre 0,1 e 10.000 m.', LIMITS.length.min, LIMITS.length.max);
    var groupedCircuits = validateField(groupedCircuitsInput, 'Informe um número inteiro de 1 a 20 circuitos agrupados.', LIMITS.groupedCircuits.min, LIMITS.groupedCircuits.max, true);
    var maxDrop = validateField(maxDropInput, 'Informe uma queda máxima entre 0,5 e 15 %.', LIMITS.maxDrop.min, LIMITS.maxDrop.max);

    var invalid = form.querySelector('input[aria-invalid="true"], select[aria-invalid="true"]');
    if (invalid) {
      haptic('warning');
      hideResults();
      var inAdvanced = advancedSection && advancedSection.contains(invalid);
      var wasClosed = inAdvanced && !advancedSection.classList.contains('visible');
      if (wasClosed) setAdvancedOpen(true);
      invalid.focus({ preventScroll: wasClosed });
      if (wasClosed) {
        // espera a seção expandir (grid-template-rows 300ms) antes de rolar até o campo
        window.setTimeout(function () {
          invalid.focus({ preventScroll: true });
          invalid.scrollIntoView({
            behavior: prefersReduced() ? 'instant' : 'smooth',
            block: 'center'
          });
        }, 320);
      } else {
        invalid.scrollIntoView({
          behavior: prefersReduced() ? 'instant' : 'smooth',
          block: 'center'
        });
      }
      return;
    }

    var mat = {
      potencia: power,
      tensao: voltage,
      comprimento: length,
      tipoLigacao: connectionTypeSelect.value,
      tipoCircuito: circuitTypeSelect.value,
      metodoInstalacao: installMethodSelect.value,
      margem: safetyMarginSelect.value,
      material: materialSelect.value,
      condicaoAmbiente: ambientConditionSelect.value,
      circuitosAgrupados: Math.round(groupedCircuits),
      condutoresCarregados: parseInt(loadedConductorsSelect.value, 10) || 2,
      quedaTensaoMax: maxDrop,
      fatorPotencia: getUserPowerFactor()
    };

    var result = engine.dimensionar(mat);
    if (!result.ok) {
      haptic('error');
      hideResults();
      showFieldError(powerInput, errorElFor(powerInput), result.error || 'Não foi possível dimensionar o circuito.');
      powerInput.focus();
      return;
    }

    haptic('medium');
    renderResult(result);
  }

  function renderResult(result) {
    var Ib = result.ib;
    var finalSection = result.section;
    var finalCorrectedAmp = result.correctedAmpacity;
    var vDrop = result.dropVolts;
    var dropPct = result.dropPct;
    var ft = result.ft;
    var fg = result.fg;
    var fc = result.fc;
    var ftotal = result.ftotal;
    var thermalEval = result.thermalEval;
    var alternativeSection = result.alternativeSection;
    var breaker = result.breaker;
    var statusText = result.status.text;
    var statusClass = result.status.class;
    var phaseConductorsText = result.texts.phase;
    var neutralText = result.texts.neutral;
    var peText = result.texts.pe;
    var connLabel = result.texts.connLabel;
    var reasonText = result.reason;

    // "Alerta" é o caso crítico do motor (status.class "warning" cobre Atenção e Alerta)
    var tone = statusClass === 'safe' ? 'safe' : /^Alerta/.test(statusText) ? 'error' : 'warning';
    var maxDrop = result.params.quedaTensaoMax;
    haptic(tone === 'safe' ? 'success' : tone === 'error' ? 'error' : 'warning');

    // mensagem deve explicar o motivo real do status, não só a avaliação térmica
    var msgText = thermalEval.message;
    if (tone !== 'safe') {
      if (dropPct > maxDrop) {
        msgText = 'Queda de tensão de ' + fmt2(dropPct) + ' % acima do limite de ' + fmt2(maxDrop) + ' %.';
      } else if (breaker < Ib) {
        msgText = 'Não há disjuntor comercial entre a corrente de projeto (' + fmtCurrent(Ib) + ') e a capacidade corrigida do cabo (' + fmt2(finalCorrectedAmp) + ' A).';
      } else if (breaker > finalCorrectedAmp) {
        msgText = 'Não há disjuntor comercial de corrente menor ou igual à capacidade corrigida do cabo (' + fmt2(finalCorrectedAmp) + ' A).';
      } else if (thermalEval.level === 'safe' && /^Atenção/.test(statusText)) {
        msgText = statusText.replace(/^Atenção\s*-\s*/, '') + '.';
      } else if (thermalEval.level === 'safe') {
        msgText = statusText;
      }
    }

    setResultValue('res-current', fmtCurrent(Ib), Ib);
    setResultValue('res-cable', phaseConductorsText, null);
    setResultValue('res-breaker', breaker + ' A (Curva C)', breaker);
    setResultValue('res-ampacity', fmt2(finalCorrectedAmp) + ' A', finalCorrectedAmp);
    setResultValue('res-drop-v', fmt2(vDrop) + ' V', vDrop);
    setResultValue('res-drop-pct', fmt2(dropPct) + ' %', dropPct);
    setResultValue('res-factors', 'Temp: ' + fmt2(ft) + ' | Agrup: ' + fmt2(fg) + ' | Cond: ' + fmt2(fc) + ' (Total: ' + fmt2(ftotal) + ')', null);

    var st = document.getElementById('res-status');
    st.textContent = statusText;
    st.setAttribute('data-status', tone);

    var msg = document.getElementById('safety-message');
    if (tone === 'safe') {
      msg.innerHTML = icon('circle-check') + ' <span>' + msgText + '</span>';
      msg.className = 'safety-message safe';
      msg.setAttribute('data-status', 'safe');
    } else {
      msg.innerHTML = icon('alert-triangle') + ' <span>' + msgText + '</span>';
      msg.className = 'safety-message ' + tone;
      msg.setAttribute('data-status', tone);
    }

    document.getElementById('report-connection-type').textContent = connLabel;
    document.getElementById('report-phase-conductors').textContent = phaseConductorsText;
    document.getElementById('report-neutral').textContent = neutralText;
    document.getElementById('report-pe').textContent = peText;
    document.getElementById('report-ib').textContent = fmtCurrent(Ib);
    document.getElementById('report-breaker').textContent = breaker + ' A (Curva C)';
    document.getElementById('report-iz').textContent = fmt2(finalCorrectedAmp) + ' A';
    document.getElementById('report-vd').textContent = fmt2(dropPct) + '% (' + fmt2(vDrop) + ' V)';
    document.getElementById('report-thermal-margin').textContent = fmt1(thermalEval.marginPercent) + '%';
    var reportStatus = document.getElementById('report-status-text');
    reportStatus.textContent = statusText;
    reportStatus.setAttribute('data-status', tone);
    document.getElementById('report-reason-text').textContent = reasonText;

    if (alternativeSection && (thermalEval.level === 'warning' || thermalEval.level === 'attention')) {
      reportAlternative.style.display = 'flex';
      document.getElementById('report-alternative-text').textContent = 'Considere utilizar ' + fmtSection(alternativeSection) + ' mm² para obter maior margem de segurança térmica e flexibilidade para expansões futuras. O cabo atual de ' + fmtSection(finalSection) + ' mm² atende aos critérios mínimos da NBR 5410, mas opera com margem reduzida (Ib = ' + fmt1(Ib) + ' A, Iz = ' + fmt1(finalCorrectedAmp) + ' A, margem = ' + fmt1(thermalEval.marginPercent) + '%).';
    } else {
      reportAlternative.style.display = 'none';
    }

    if (readoutIdle) readoutIdle.hidden = true;
    var readout = document.querySelector('.calc-readout');
    if (readout) readout.classList.add('has-result');
    calcReport.style.display = 'block';
    resultContainer.style.display = 'block';

    // entrada em cascata (classe one-shot) — sem animação aninhada no container + mensagem
    if (window.DimenVoltMotion) {
      window.DimenVoltMotion.playOnce(resultContainer, 'is-fresh', 520);
    } else {
      resultContainer.classList.remove('is-fresh');
      void resultContainer.offsetWidth;
      resultContainer.classList.add('is-fresh');
    }

    resultContainer.scrollIntoView({
      behavior: prefersReduced() ? 'instant' : 'smooth',
      block: 'start'
    });
  }

  function setResultValue(id, text, raw) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    if (raw !== null && raw !== undefined) el.setAttribute('data-value', String(raw));
    else el.removeAttribute('data-value');
  }

  // Índice de seções: destaca o item conforme a rolagem (inclui o último bloco no fim da página)
  var indexLinks = document.querySelectorAll('.calc-index a');
  indexLinks.forEach(function(link) {
    link.addEventListener('click', function() {
      haptic('selection');
    });
  });
  if (indexLinks.length) {
    var sections = [];
    indexLinks.forEach(function(link) {
      var id = link.getAttribute('href');
      var el = id && id.length > 1 ? document.querySelector(id) : null;
      if (el) sections.push({ link: link, el: el });
    });
    var lastActive = null;
    var updateIndex = function() {
      if (!sections.length) return;
      // a linha de referência acompanha scroll-padding-top + scroll-margin-top dos alvos
      var pad = parseFloat(window.getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      var margin = parseFloat(window.getComputedStyle(sections[0].el).scrollMarginTop) || 0;
      var y = window.pageYOffset + pad + margin + 8;
      var atBottom = window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 2;
      var active = sections[0];
      if (atBottom) {
        active = sections[sections.length - 1];
      } else {
        sections.forEach(function(item) {
          if (item.el.offsetTop <= y) active = item;
        });
      }
      if (active === lastActive) return;
      lastActive = active;
      sections.forEach(function(item) {
        var on = item === active;
        item.link.classList.toggle('is-active', on);
        if (on) item.link.setAttribute('aria-current', 'location');
        else item.link.removeAttribute('aria-current');
      });
      // mantém o link ativo visível no índice com rolagem horizontal (telas estreitas)
      var nav = active.link.parentElement;
      if (nav && nav.scrollWidth > nav.clientWidth + 1) {
        nav.scrollTo({
          left: Math.max(0, active.link.offsetLeft - 12),
          behavior: prefersReduced() ? 'instant' : 'smooth'
        });
      }
    };
    var indexTicking = false;
    var requestIndexUpdate = function() {
      if (indexTicking) return;
      indexTicking = true;
      window.requestAnimationFrame(function() {
        indexTicking = false;
        updateIndex();
      });
    };
    window.addEventListener('scroll', requestIndexUpdate, { passive: true });
    window.addEventListener('resize', requestIndexUpdate);
    window.addEventListener('load', requestIndexUpdate);
    window.addEventListener('hashchange', requestIndexUpdate);
    updateIndex();
  }

  allInputs.forEach(function(inp) {
    inp.addEventListener('input', function() {
      hideResults();
      clearFieldError(inp);
    });
    inp.addEventListener('change', function() {
      hideResults();
      clearFieldError(inp);
    });
  });

  form.addEventListener('submit', performCalculation);

  // índices para o stagger da entrada do parecer, do memorial e das tabelas
  Array.prototype.forEach.call(document.querySelectorAll('.result-grid .result-card'), function(card, i) {
    card.style.setProperty('--i', i);
  });
  Array.prototype.forEach.call(document.querySelectorAll('#calculation-report .report-item'), function(item, i) {
    item.style.setProperty('--i', i);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.data-table tbody'), function(tbody) {
    Array.prototype.forEach.call(tbody.rows, function(row, i) {
      row.style.setProperty('--r', i);
    });
  });

  async function initApp() {
    if (submitBtn) submitBtn.disabled = true;
    try {
      await engine.load();
    } catch (err) {
      console.warn('Boot com dados incompletos: ', err);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      document.body.classList.add('loaded');
    }
  }

  initApp();

})();
