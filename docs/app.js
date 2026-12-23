
"use strict";

/* =========================================================
   WEALTHLENS — APLICAÇÃO FRONT-END
   API obrigatória para resultados financeiros.
   Nenhuma métrica de mercado é inventada no navegador.
========================================================= */

const API_BASE = "";
const STORAGE_KEY = "wealthlens_v3_history";

const PROFILES = {
  Conservador: {
    name: "Conservador",
    description:
      "Preservação de capital, baixa tolerância a oscilações e prioridade à liquidez.",
    target_rf_pct: 75,
    target_rv_pct: 25,
  },

  Moderado: {
    name: "Moderado",
    description:
      "Equilíbrio entre renda recorrente, proteção real e crescimento de longo prazo.",
    target_rf_pct: 50,
    target_rv_pct: 50,
  },

  Arrojado: {
    name: "Arrojado",
    description:
      "Horizonte estendido e maior tolerância ao risco de mercado, com foco no crescimento.",
    target_rf_pct: 20,
    target_rv_pct: 80,
  },
};

let currentProfile = "Moderado";
let lastExportPayload = null;
let isApiAvailable = false;
let availableProfiles = [];

let chartState = {
  points: [],
  simulationPoints: [],
  frontierEstimated: false,
  optPoint: null,
  rfRate: 0.105,
  bounds: null,
  hoverIdx: -1,
  pinnedIdx: -1,
  coords: [],
  viewMode: "3d",
  rotationX: -0.34,
  rotationY: -0.52,
};

let toastTimeout = null;

/* =========================================================
   ELEMENTOS E FUNÇÕES AUXILIARES
========================================================= */

function getElement(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return entities[character];
  });
}

function showToast(message) {
  const element = getElement("toast");

  if (!element) return;

  element.textContent = message;
  element.classList.add("is-visible");

  if (toastTimeout) {
    clearTimeout(toastTimeout);
  }

  toastTimeout = setTimeout(() => {
    element.classList.remove("is-visible");
  }, 3200);
}

function formatPercentage(value, decimals = 2) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return `${(number * 100).toFixed(decimals)}%`;
}

function formatNumber(value, decimals = 2) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return number.toFixed(decimals);
}

function formatDate(value) {
  if (!value) return "—";

  return escapeHtml(value);
}

function setText(id, value) {
  const element = getElement(id);

  if (element) {
    element.textContent = value;
  }
}

function setApiStatus(available, message) {
  isApiAvailable = available;

  const badge = getElement("mode-badge");
  const source = getElement("source-tag");

  if (badge) {
    badge.textContent = message;
  }

  if (source && !lastExportPayload) {
    source.textContent = available
      ? "FastAPI + SQLite"
      : "API indisponível";
  }
}

function setMarketDataStatus(status, resultSource = null) {
  const badge = getElement("market-data-status");
  const detail = getElement("market-data-detail");
  if (!badge || !detail) return;

  badge.classList.remove("is-checking", "is-historical", "is-demo", "is-unavailable");
  if (resultSource === "synthetic_demo") {
    badge.textContent = "Demonstração sintética";
    badge.classList.add("is-demo");
    detail.textContent = "Esta execução usa séries simuladas reproduzíveis; não representa preços de mercado.";
    return;
  }
  if (resultSource === "yfinance") {
    badge.textContent = "Histórico via yfinance";
    badge.classList.add("is-historical");
    detail.textContent = "Dados históricos sob demanda. Cotação em tempo real não habilitada nem validada.";
    return;
  }

  if (!status) {
    badge.textContent = "Status da fonte indisponível";
    badge.classList.add("is-unavailable");
    detail.textContent = "Reinicie a API para consultar as capacidades de dados desta instalação.";
    return;
  }
  if (status.historical_status !== "available") {
    badge.textContent = "Fonte histórica indisponível";
    badge.classList.add("is-unavailable");
    detail.textContent = "A otimização poderá recorrer à demonstração sintética.";
    return;
  }
  badge.textContent = "Histórico via yfinance";
  badge.classList.add("is-historical");
  detail.textContent = "Cotações em tempo real não estão configuradas. A origem de cada execução aparece no histórico.";
}

async function fetchJson(url, options = {}) {
  let response;

  try {
    response = await fetch(`${API_BASE}${url}`, {
      ...options,
      signal: options.signal || AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      throw new Error("A solicitação demorou demais. Tente novamente; a busca de preços agora usa fallback após 10 segundos.");
    }

    throw error;
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }

  if (!response.ok) {
    const detail =
      typeof data.detail === "string"
        ? data.detail
        : "Não foi possível concluir a solicitação.";

    throw new Error(detail);
  }

  return data;
}

/* =========================================================
   PERFIL DO INVESTIDOR
========================================================= */

function syncPillGlider() {
  const pills = [
    ...document.querySelectorAll(".pill-btn"),
  ];

  const index = Math.max(
    0,
    pills.findIndex(
      (pill) => pill.dataset.profile === currentProfile
    )
  );

  pills.forEach((pill, pillIndex) => {
    const active = pillIndex === index;

    pill.classList.toggle("is-active", active);

    pill.setAttribute(
      "aria-selected",
      String(active)
    );
  });

  const glider = getElement("pill-glider");

  if (glider) {
    glider.style.transform = `translateX(${index * 100}%)`;
  }

  const profile = PROFILES[currentProfile];

  if (!profile) return;

  setText(
    "profile-desc",
    `${profile.description} Alocação de referência: ${profile.target_rf_pct}% em Renda Fixa / ${profile.target_rv_pct}% em Renda Variável.`
  );
}

function setupProfileSelection() {
  document.querySelectorAll(".pill-btn").forEach((pill) => {
    pill.addEventListener("click", () => {
      const profileName = pill.dataset.profile;

      if (!PROFILES[profileName]) return;

      currentProfile = profileName;

      syncPillGlider();
      if (lastExportPayload?.exposure) {
        renderSuitability(PROFILES[currentProfile], lastExportPayload.exposure, true);
      } else {
        renderSuitabilityPreview(currentProfile);
      }
    });
  });
}

/* =========================================================
   ESTADO DE CARREGAMENTO
========================================================= */

function setLoadingState(isLoading) {
  const button = getElement("btn-run");

  if (button) {
    button.disabled = isLoading;
    button.classList.toggle("is-loading", isLoading);

    const label = button.querySelector(".btn-label");

    if (label) {
      label.textContent = isLoading
        ? "Otimizando carteira..."
        : "Otimizar carteira";
    }
  }

  [
    "kpi-return",
    "kpi-vol",
    "kpi-sharpe",
    "kpi-dd",
  ].forEach((id) => {
    const element = getElement(id);

    if (element) {
      element.classList.toggle("is-loading", isLoading);
    }
  });
}

/* =========================================================
   HISTÓRICO
========================================================= */

function renderHistory(rows) {
  const tbody = getElement("history-body");

  if (!tbody) return;

  if (!Array.isArray(rows) || rows.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="meta-label">
          Nenhuma simulação registrada.
        </td>
      </tr>
    `;

    return;
  }

  tbody.innerHTML = rows
    .map((row) => {
      const allocations = Object.entries(
        row.allocations || {}
      )
        .map(([ticker, weight]) => {
          return `${escapeHtml(ticker)}: ${formatPercentage(weight, 0)}`;
        })
        .join(" | ");

      return `
        <tr>
          <td>#${escapeHtml(row.id)}</td>
          <td>${formatDate(row.created_at)}</td>
          <td>${escapeHtml(row.profile)}</td>
          <td>${escapeHtml(row.source)}</td>
          <td>${escapeHtml(row.benchmark_symbol || "—")}</td>
          <td>${formatPercentage(row.expected_return)}</td>
          <td>${formatPercentage(row.volatility)}</td>
          <td>${formatNumber(row.sharpe)}</td>
          <td>${allocations || "—"}</td>
          <td><a class="table-action-link" href="/api/history/${encodeURIComponent(row.id)}/report.pdf">PDF</a></td>
        </tr>
      `;
    })
    .join("");
}

async function refreshHistory() {
  const storageLabel = getElement("storage-label");

  if (!isApiAvailable) {
    renderHistory([]);

    if (storageLabel) {
      storageLabel.textContent = "Aguardando conexão com a API";
    }

    return;
  }

  try {
    const rows = await fetchJson("/api/history");

    renderHistory(rows);

    if (storageLabel) {
      storageLabel.textContent = "SQLite · FastAPI";
    }
  } catch (error) {
    if (storageLabel) {
      storageLabel.textContent = "Falha ao consultar histórico";
    }

    renderHistory([]);

    console.error("Erro ao carregar histórico:", error);
  }
}

/* =========================================================
   INDICADORES FINANCEIROS
========================================================= */

function renderMetrics(metrics) {
  if (!metrics) {
    throw new Error("O servidor não retornou as métricas da carteira.");
  }

  setText(
    "kpi-return",
    formatPercentage(metrics.expected_return)
  );

  setText(
    "kpi-vol",
    formatPercentage(metrics.volatility)
  );

  setText(
    "kpi-sharpe",
    formatNumber(metrics.sharpe)
  );

  setText(
    "kpi-dd",
    formatPercentage(metrics.benchmark_drawdown)
  );

  [
    "kpi-return",
    "kpi-vol",
    "kpi-sharpe",
    "kpi-dd",
  ].forEach((id) => {
    const element = getElement(id);

    if (element) {
      element.classList.remove("skeleton-text");
    }
  });
}

function clearMetrics() {
  setText("kpi-return", "—");
  setText("kpi-vol", "—");
  setText("kpi-sharpe", "—");
  setText("kpi-dd", "—");

  [
    "kpi-return",
    "kpi-vol",
    "kpi-sharpe",
    "kpi-dd",
  ].forEach((id) => {
    const element = getElement(id);

    if (element) {
      element.classList.remove("is-loading");
    }
  });
}

/* =========================================================
   ALOCAÇÃO DE ATIVOS
========================================================= */

function renderWeights(weights, profile, exposure) {
  const container = getElement("weights-bars");
  const suitabilityBox = getElement("suitability-box");

  if (!container || !suitabilityBox) return;

  if (!weights || typeof weights !== "object") {
    throw new Error("O servidor não retornou as alocações.");
  }

  const entries = Object.entries(weights);

  if (entries.length === 0) {
    throw new Error("A carteira retornou sem ativos.");
  }

  container.innerHTML = entries
    .map(([ticker, weight]) => {
      const numericWeight = Number(weight);

      if (!Number.isFinite(numericWeight)) {
        return "";
      }

      const percentage = Math.min(
        100,
        Math.max(0, numericWeight * 100)
      );

      return `
        <div class="bar-row">
          <div class="bar-header">
            <span>${escapeHtml(ticker)}</span>
            <strong>${percentage.toFixed(1)}%</strong>
          </div>

          <div class="bar-track">
            <div
              class="bar-fill"
              style="width: ${percentage.toFixed(2)}%"
            ></div>
          </div>
        </div>
      `;
    })
    .join("");

  renderSuitability(profile, exposure);
  renderExposure(exposure);
}

function exposureRows(rows, emptyLabel) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return `<p class="exposure-empty">${escapeHtml(emptyLabel)}</p>`;
  }

  return rows.map((row) => {
    const weight = Math.max(0, Math.min(1, Number(row.weight) || 0));
    return `
      <div class="exposure-row">
        <div class="exposure-row-label"><span>${escapeHtml(row.name)}</span><strong>${(weight * 100).toFixed(1)}%</strong></div>
        <div class="exposure-track" aria-hidden="true"><span style="width:${(weight * 100).toFixed(2)}%"></span></div>
      </div>
    `;
  }).join("");
}

function renderExposure(exposure) {
  const box = getElement("exposure-box");
  if (!box) return;

  if (!exposure || typeof exposure !== "object") {
    box.innerHTML = '<p class="exposure-empty">A classificação por mercado não foi retornada pelo servidor. Reinicie a API e execute a otimização novamente.</p>';
    return;
  }

  box.innerHTML = `
    <div class="exposure-columns">
      <section><h3>Mercado de listagem</h3>${exposureRows(exposure.regions, "Sem dados de mercado")}</section>
      <section><h3>Classe de ativo</h3>${exposureRows(exposure.asset_classes, "Sem classes classificadas")}</section>
      <section><h3>Setores</h3>${exposureRows(exposure.sectors, "Sem setores classificados")}</section>
    </div>
  `;
  renderMarketGlobe(exposure);
}

function renderSuitabilityPreview(profileName = currentProfile) {
  const box = getElement("suitability-box");
  const profile = PROFILES[profileName] || PROFILES.Moderado;
  if (!box || !profile) return;

  const referenceBar = (label, target) => `
    <div class="suitability-row">
      <div class="suitability-row-label"><span>${label}</span><strong>${target.toFixed(0)}% <small>referência</small></strong></div>
      <div class="suitability-track is-reference" role="img" aria-label="${label}: referência de ${target.toFixed(0)} por cento"><span style="width:${Math.min(100, target).toFixed(1)}%"></span></div>
    </div>`;

  box.innerHTML = `
    <div class="suitability-result is-preview">
      <div class="suitability-result-head"><strong>Diretriz ${escapeHtml(profile.name)}</strong><span>Referência do perfil</span></div>
      <p>${escapeHtml(profile.description)}</p>
      ${referenceBar("Renda fixa", Number(profile.target_rf_pct) || 0)}
      ${referenceBar("Renda variável", Number(profile.target_rv_pct) || 0)}
      <div class="suitability-preview-note"><strong>Próximo passo</strong><span>Execute a otimização para comparar a carteira calculada com essas referências.</span></div>
      <small class="suitability-footnote">Parâmetros educativos do protótipo. Esta visualização não substitui o questionário nem a análise de suitability exigidos para atendimento a clientes.</small>
    </div>
  `;
}

function renderSuitability(profile, exposure, isLastResult = false) {
  const box = getElement("suitability-box");
  if (!box) return;

  const name = profile?.name || currentProfile;
  const target = profile || PROFILES[name] || PROFILES.Moderado;
  if (!Array.isArray(exposure?.asset_classes)) {
    box.innerHTML = '<div class="suitability-result is-review"><div class="suitability-result-head"><strong>Dados de adequação indisponíveis</strong><span>Atualizar análise</span></div><p>Execute uma nova otimização com a API atualizada para calcular o enquadramento do perfil.</p></div>';
    return;
  }
  const actualByClass = new Map((exposure?.asset_classes || []).map((row) => [row.name, Number(row.weight) || 0]));
  const actualRf = actualByClass.get("Renda Fixa") || 0;
  const actualRv = actualByClass.get("Renda Variável") || 0;
  const unclassified = actualByClass.get("Não classificado") || 0;
  const targetRf = Number(target.target_rf_pct) / 100;
  const targetRv = Number(target.target_rv_pct) / 100;
  const difference = Math.max(Math.abs(actualRf - targetRf), Math.abs(actualRv - targetRv));
  const aligned = difference <= 0.10 && unclassified < 0.05;
  const gapRf = targetRf - actualRf;
  const guidance = unclassified >= 0.05
    ? `${(unclassified * 100).toFixed(1)}% da carteira não tem classe reconhecida no catálogo.`
    : aligned
      ? "A composição está próxima da referência definida para este perfil."
      : gapRf > 0.10
        ? `Renda fixa está ${(gapRf * 100).toFixed(1)} p.p. abaixo da referência do perfil.`
        : gapRf < -0.10
          ? `Renda fixa está ${(Math.abs(gapRf) * 100).toFixed(1)} p.p. acima da referência do perfil.`
          : "A composição de renda variável está fora da faixa de referência.";
  const status = unclassified >= 0.05 ? "Revisar ativos sem classificação" : aligned ? "Dentro da faixa de referência" : "Fora da faixa de referência";
  const bar = (label, actual, goal) => `
    <div class="suitability-row">
      <div class="suitability-row-label"><span>${label}</span><strong>${(actual * 100).toFixed(1)}% <small>alvo ${(goal * 100).toFixed(0)}%</small></strong></div>
      <div class="suitability-track"><span style="width:${(Math.min(1, actual) * 100).toFixed(2)}%"></span><i style="left:${(Math.min(1, goal) * 100).toFixed(2)}%" aria-hidden="true"></i></div>
    </div>`;

  box.innerHTML = `
    <div class="suitability-result ${aligned ? "is-aligned" : "is-review"}">
      <div class="suitability-result-head"><strong>${escapeHtml(name)}</strong><span>${status}</span></div>
      ${isLastResult ? '<div class="suitability-scope-note">Comparação do último resultado calculado com o perfil selecionado. Execute novamente para aplicar o perfil à otimização atual.</div>' : ""}
      <div class="suitability-guidance">${escapeHtml(guidance)}</div>
      <p>Comparação da carteira calculada com a alocação de referência do perfil.</p>
      ${bar("Renda fixa", actualRf, targetRf)}
      ${bar("Renda variável", actualRv, targetRv)}
      <small class="suitability-footnote">Referência educativa do protótipo. A classificação depende dos ativos reconhecidos no catálogo e não substitui análise de suitability regulamentar.</small>
    </div>
  `;
}

/* =========================================================
   FRONTEIRA EFICIENTE
   Identidade visual institucional — tema claro.
========================================================= */

function sharpeOfPoint(point, riskFreeRate) {
  const supplied = Number(point.sharpe);
  if (Number.isFinite(supplied)) return supplied;
  return (Number(point.return) - riskFreeRate) / Math.max(Number(point.volatility), 0.001);
}

function groupByRelativeSharpe(points, riskFreeRate) {
  const ranked = points
    .map((point, index) => ({ index, score: sharpeOfPoint(point, riskFreeRate) }))
    .sort((left, right) => left.score - right.score);
  const colors = ["#d87570", "#d8b25f", "#4dc99b"];
  const groups = [[], [], []];
  if (!ranked.length) return groups;
  const scoreRange = ranked[ranked.length - 1].score - ranked[0].score;
  ranked.forEach((item, rank) => {
    const groupIndex = scoreRange < 0.05
      ? 1
      : Math.min(2, Math.floor((rank / ranked.length) * 3));
    groups[groupIndex].push({ ...points[item.index], __color: colors[groupIndex], __index: item.index });
  });
  return groups;
}

function sampledFrontier(points) {
  const sorted = points
    .filter((point) => Number.isFinite(Number(point.volatility)) && Number.isFinite(Number(point.return)))
    .slice()
    .sort((left, right) => Number(left.volatility) - Number(right.volatility));
  if (sorted.length < 2) return sorted;

  const minimumRisk = Number(sorted[0].volatility);
  const maximumRisk = Number(sorted[sorted.length - 1].volatility);
  const binCount = Math.min(28, Math.max(12, Math.round(Math.sqrt(sorted.length))));
  const binWidth = Math.max((maximumRisk - minimumRisk) / binCount, 1e-9);
  const buckets = Array.from({ length: binCount }, () => []);
  for (const point of sorted) {
    const index = Math.min(binCount - 1, Math.floor((Number(point.volatility) - minimumRisk) / binWidth));
    buckets[index].push(point);
  }

  const envelope = [];
  let bestReturn = Number.NEGATIVE_INFINITY;
  for (const bucket of buckets) {
    if (!bucket.length) continue;
    const candidate = bucket.reduce((best, point) =>
      Number(point.return) > Number(best.return) ? point : best
    );
    if (Number(candidate.return) > bestReturn + 1e-6) {
      envelope.push(candidate);
      bestReturn = Number(candidate.return);
    }
  }
  return envelope.length >= 2 ? envelope : sorted.slice(-Math.min(12, sorted.length));
}

function normalizeOptimizationData(data) {
  const simulations = Array.isArray(data.monte_carlo_points) ? data.monte_carlo_points : [];
  const frontier = Array.isArray(data.frontier_points) ? data.frontier_points : [];
  if (simulations.length || frontier.length <= 100) {
    return { ...data, frontier_estimated: false };
  }

  // Older API versions sent the Monte Carlo cloud in frontier_points.
  return {
    ...data,
    frontier_points: sampledFrontier(frontier),
    monte_carlo_points: frontier,
    frontier_estimated: true,
  };
}

function renderFrontier3D(points) {
  const target = getElement("frontier-3d");
  if (!target) return;
  if (!window.Plotly) {
    target.innerHTML = '<p class="chart-unavailable">A visualização 3D não carregou. A vista 2D continua disponível.</p>';
    return;
  }

  const allMc = (chartState.simulationPoints || []).filter((point) =>
    Number.isFinite(Number(point.volatility)) &&
    Number.isFinite(Number(point.return)) &&
    Number.isFinite(Number(point.sharpe))
  );
  const mcStride = Math.max(1, Math.ceil(allMc.length / 180));
  const mc = allMc.filter((_, index) => index % mcStride === 0);
  const frontier = points
    .filter((point) => Number.isFinite(Number(point.volatility)) && Number.isFinite(Number(point.return)))
    .slice()
    .sort((left, right) => Number(left.volatility) - Number(right.volatility));
  const frontierReturn = frontier.map((point) => Number(point.return));
  const frontierVolatility = frontier.map((point) => Number(point.volatility));
  const frontierSharpe = frontier.map((point) => sharpeOfPoint(point, chartState.rfRate));
  const rangePoints = [...mc, ...frontier];
  const percentFormatter = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
  const decimalFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
  const formatRange = (values, formatter) => {
    if (!values.length) return "—";
    return `${formatter.format(Math.min(...values))}–${formatter.format(Math.max(...values))}`;
  };
  const riskRange = getElement("axis-risk-range");
  const returnRange = getElement("axis-return-range");
  const sharpeRange = getElement("axis-sharpe-range");
  if (riskRange) riskRange.textContent = formatRange(rangePoints.map((point) => Number(point.volatility)), percentFormatter);
  if (returnRange) returnRange.textContent = formatRange(rangePoints.map((point) => Number(point.return)), percentFormatter);
  if (sharpeRange) sharpeRange.textContent = formatRange(rangePoints.map((point) => sharpeOfPoint(point, chartState.rfRate)), decimalFormatter);
  const groups = groupByRelativeSharpe(mc, chartState.rfRate);
  const groupNames = ["Sharpe menor", "Sharpe intermedi\u00e1rio", "Sharpe maior"];
  const groupColors = ["#d87570", "#d8b25f", "#4dc99b"];
  const scenarioTraces = groups.map((group, index) => ({
    type: "scatter3d",
    mode: "markers",
    name: groupNames[index],
    x: group.map((point) => Number(point.volatility)),
    y: group.map((point) => Number(point.return)),
    z: group.map((point) => sharpeOfPoint(point, chartState.rfRate)),
    marker: { size: 3.5, color: groupColors[index], opacity: 0.74 },
    hoverinfo: "skip",
  })).filter((trace) => trace.x.length);
  const frontierTrace = {
    type: "scatter3d", mode: "lines", name: chartState.frontierEstimated ? "Contorno estimado" : "Fronteira eficiente",
    x: frontierVolatility, y: frontierReturn, z: frontierSharpe,
    line: { color: "#43d8aa", width: 7 },
    hoverinfo: "skip",
  };
  const traces = [...scenarioTraces, frontierTrace];
  const optimal = chartState.optPoint;
  if (optimal) {
    const ret = Number(optimal.expected_return ?? optimal.return);
    const vol = Number(optimal.volatility);
    const sharpe = Number(optimal.sharpe ?? ((ret - chartState.rfRate) / Math.max(vol, 0.001)));
    if (Number.isFinite(ret) && Number.isFinite(vol) && Number.isFinite(sharpe)) {
      traces.push({ type: "scatter3d", mode: "markers", name: "Carteira otimizada", x: [vol], y: [ret], z: [sharpe], marker: { size: 8, color: "#f1c76a", line: { color: "#fff3cc", width: 2 }, symbol: "diamond" }, hoverinfo: "skip" });
    }
  }
  const axis = () => ({ title: { text: "" }, showticklabels: false, showgrid: true, gridcolor: "#273638", zerolinecolor: "#40534e", backgroundcolor: "#101719", showbackground: true, showspikes: false });
  const layout = {
    autosize: true,
    margin: { l: 4, r: 4, t: 2, b: 2 },
    paper_bgcolor: "#0e1517",
    showlegend: false,
    uirevision: "wealthlens-frontier-3d-v2",
    font: { family: "DM Sans, sans-serif", color: "#a8b8b2", size: 10 },
    scene: {
      bgcolor: "#0e1517",
      aspectmode: "manual",
      aspectratio: { x: 2.2, y: 1.6, z: 1.25 },
      xaxis: axis(),
      yaxis: axis(),
      zaxis: axis(),
      camera: { eye: { x: 1.65, y: -1.9, z: 1.45 } },
    },
  };
  window.Plotly.react(target, traces, layout, {
    responsive: true,
    displaylogo: false,
    displayModeBar: true,
    scrollZoom: true,
    doubleClick: false,
    modeBarButtonsToRemove: ["lasso3d", "select3d", "hoverClosest3d"],
  });
}

function renderFrontierCanvas() {
  const canvas = getElement("frontier-canvas");

  if (!canvas) return;

  const target3d = getElement("frontier-3d");
  if (chartState.viewMode === "3d") {
    canvas.hidden = true;
    if (target3d) target3d.hidden = false;
    const axisKey = getElement("frontier-axis-key");
    if (axisKey) axisKey.hidden = false;
    document.querySelectorAll(".chart-axis-label, .chart-x-label").forEach((label) => { label.hidden = true; });
    const resetButton = getElement("chart-reset");
    if (resetButton) resetButton.hidden = false;
    const readout = getElement("chart-readout");
    const frontierNote = chartState.frontierEstimated
      ? " A linha mostra um contorno aproximado da simul\u00e7\u00e3o; reinicie a API para calcular a fronteira de Markowitz."
      : " A linha verde mostra a fronteira eficiente.";
    if (readout) readout.textContent = `Arraste para girar; use o scroll ou a pin\u00e7a para aproximar. As cores mostram Sharpe menor, intermedi\u00e1rio e maior. Losango dourado = carteira otimizada.${frontierNote}`;
    if (chartState.points.length) renderFrontier3D(chartState.points);
    else if (target3d) target3d.innerHTML = '<p class="chart-unavailable">Execute uma otimizacao para explorar os cenarios de carteira.</p>';
    return;
  }
  canvas.hidden = false;
  if (target3d) target3d.hidden = true;
  const axisKey = getElement("frontier-axis-key");
  if (axisKey) axisKey.hidden = true;
  document.querySelectorAll(".chart-axis-label, .chart-x-label").forEach((label) => { label.hidden = false; });
  const resetButton = getElement("chart-reset");
  if (resetButton) resetButton.hidden = true;
  const readout = getElement("chart-readout");
  if (readout) readout.textContent = chartState.frontierEstimated
    ? "Passe o cursor sobre um ponto para ver os indicadores. A linha mostra um contorno aproximado da simul\u00e7\u00e3o."
    : "Passe o cursor sobre um ponto para ver os indicadores. A linha verde marca a fronteira eficiente.";

  const context = canvas.getContext("2d");

  if (!context) return;

  const rectangle = canvas.getBoundingClientRect();
  if (!rectangle.width || !rectangle.height) return;

  const pixelRatio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(rectangle.width * pixelRatio);
  const pixelHeight = Math.round(rectangle.height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  const width = rectangle.width;
  const height = rectangle.height;
  const padding = 52;

  context.clearRect(0, 0, width, height);

  /* Fundo */

  context.fillStyle = "#0e1517";
  context.fillRect(0, 0, width, height);

  const {
    points,
    simulationPoints,
    optPoint,
    rfRate,
    hoverIdx,
    pinnedIdx,
  } = chartState;

  const tooltip = getElement("chart-tooltip");

  const sourcePoints = Array.isArray(simulationPoints) && simulationPoints.length
    ? simulationPoints
    : points;
  if ((!Array.isArray(sourcePoints) || sourcePoints.length === 0) && (!Array.isArray(points) || points.length === 0)) {
    context.fillStyle = "#91a29f";
    context.font = "13px DM Sans, sans-serif";
    context.textAlign = "center";

    context.fillText(
      "Aguardando dados da otimização",
      width / 2,
      height / 2
    );

    if (tooltip) {
      tooltip.hidden = true;
    }

    if (readout) {
      readout.textContent =
        "Execute uma otimização para visualizar a fronteira eficiente.";
    }

    return;
  }

  const allValidPoints = (Array.isArray(sourcePoints) ? sourcePoints : []).filter((point) => {
    return (
      Number.isFinite(Number(point.volatility)) &&
      Number.isFinite(Number(point.return))
    );
  });
  const pointStride = Math.max(1, Math.ceil(allValidPoints.length / 420));
  const validPoints = allValidPoints.filter((_, index) => index % pointStride === 0);
  const validFrontierPoints = (Array.isArray(points) ? points : []).filter((point) =>
    Number.isFinite(Number(point.volatility)) && Number.isFinite(Number(point.return))
  );

  if (validPoints.length === 0 && validFrontierPoints.length === 0) {
    context.fillStyle = "#91a29f";
    context.font = "13px DM Sans, sans-serif";
    context.textAlign = "center";

    context.fillText(
      "Não há pontos válidos para exibição",
      width / 2,
      height / 2
    );

    return;
  }

  const scalePoints = [...validPoints, ...validFrontierPoints];
  const volatilities = scalePoints.map((point) =>
    Number(point.volatility)
  );

  const returns = scalePoints.map((point) =>
    Number(point.return)
  );

  const minX = Math.min(...volatilities) * 0.92;
  const maxX = Math.max(...volatilities) * 1.08;

  const minY = Math.min(...returns) * 0.92;
  const maxY = Math.max(...returns) * 1.08;

  const rangeX = maxX - minX || 1;
  const rangeY = maxY - minY || 1;

  const toX = (value) =>
    padding +
    ((value - minX) / rangeX) *
      (width - padding * 2);

  const toY = (value) =>
    height -
    padding -
    ((value - minY) / rangeY) *
      (height - padding * 2);

  chartState.bounds = {
    minX,
    maxX,
    minY,
    maxY,
    toX,
    toY,
  };

  /* Grade */

  context.strokeStyle = "#253235";
  context.lineWidth = 1;

  for (let index = 0; index <= 4; index += 1) {
    const y =
      padding +
      (index / 4) * (height - padding * 2);

    context.beginPath();
    context.moveTo(padding, y);
    context.lineTo(width - padding, y);
    context.stroke();
  }

  /* Eixos */

  context.strokeStyle = "#536663";
  context.lineWidth = 1.2;

  context.beginPath();
  context.moveTo(padding, padding);
  context.lineTo(padding, height - padding);
  context.lineTo(width - padding, height - padding);
  context.stroke();

  /* Rótulos */

  context.fillStyle = "#667085";
  context.font = "11px DM Sans, sans-serif";
  context.textAlign = "left";

  context.fillText(
    `${(maxY * 100).toFixed(0)}%`,
    7,
    padding + 4
  );

  context.fillText(
    `${(minY * 100).toFixed(0)}%`,
    7,
    height - padding
  );

  context.fillText(
    `Volatilidade ${(minX * 100).toFixed(0)}%`,
    padding,
    height - 14
  );

  context.textAlign = "right";

  context.fillText(
    `Volatilidade ${(maxX * 100).toFixed(0)}%`,
    width - padding,
    height - 14
  );

  /* Pontos simulados pelo backend */

  chartState.coords = validPoints.map((point) => ({
    x: toX(Number(point.volatility)),
    y: toY(Number(point.return)),
  }));

  const sharpeGroups = groupByRelativeSharpe(validPoints, rfRate);
  const pointColors = new Map(sharpeGroups.flatMap((group) => group.map((item) => [item.__index, item.__color])));

  chartState.coords.forEach((coordinate, index) => {
    const selected =
      index === hoverIdx ||
      index === pinnedIdx;

    context.beginPath();

    context.arc(
      coordinate.x,
      coordinate.y,
      selected ? 5 : 2.1,
      0,
      Math.PI * 2
    );

    context.fillStyle = selected ? "#f1c76a" : pointColors.get(index) || "#d8b25f";

    context.fill();
  });

  if (validFrontierPoints.length > 1) {
    const frontierCoordinates = validFrontierPoints.map((point) => ({
      x: toX(Number(point.volatility)),
      y: toY(Number(point.return)),
    }));
    context.beginPath();
    context.moveTo(frontierCoordinates[0].x, frontierCoordinates[0].y);
    frontierCoordinates.slice(1).forEach((coordinate) => context.lineTo(coordinate.x, coordinate.y));
    context.strokeStyle = "#43d8aa";
    context.lineWidth = 3;
    context.lineJoin = "round";
    context.stroke();
  }

  /* Carteira otimizada */

  if (optPoint) {
    const optimalVolatility = Number(
      optPoint.volatility
    );

    const optimalReturn = Number(
      optPoint.expected_return ?? optPoint.return
    );

    if (
      Number.isFinite(optimalVolatility) &&
      Number.isFinite(optimalReturn)
    ) {
      const optimalX = toX(optimalVolatility);
      const optimalY = toY(optimalReturn);

      context.beginPath();
      context.arc(
        optimalX,
        optimalY,
        10,
        0,
        Math.PI * 2
      );

      context.strokeStyle = "#fff3cc";
      context.lineWidth = 2;
      context.stroke();

      context.beginPath();
      context.arc(
        optimalX,
        optimalY,
        5,
        0,
        Math.PI * 2
      );

      context.fillStyle = "#f1c76a";
      context.fill();
    }
  }

  /* Informações do ponto selecionado */

  const activeIndex =
    hoverIdx >= 0 ? hoverIdx : pinnedIdx;

  if (
    activeIndex >= 0 &&
    validPoints[activeIndex]
  ) {
    const point = validPoints[activeIndex];

    const pointReturn = Number(point.return);
    const pointVolatility = Number(point.volatility);

    const sharpe =
      (pointReturn - rfRate) /
      Math.max(pointVolatility, 0.001);

    if (tooltip) {
      tooltip.hidden = false;

      tooltip.textContent =
        `Retorno: ${(pointReturn * 100).toFixed(2)}% | ` +
        `Volatilidade: ${(pointVolatility * 100).toFixed(2)}% | ` +
        `Sharpe: ${sharpe.toFixed(2)}`;
    }

    if (readout) {
      readout.textContent =
        `${pinnedIdx >= 0 ? "Ponto fixado" : "Inspeção"}: ` +
        `Retorno ${(pointReturn * 100).toFixed(2)}%, ` +
        `Volatilidade ${(pointVolatility * 100).toFixed(2)}%, ` +
        `Sharpe ${sharpe.toFixed(2)}.`;
    }
  } else {
    if (tooltip) {
      tooltip.hidden = true;
    }

    if (readout) {
      readout.textContent =
        "Passe o mouse ou toque em um ponto para inspecionar; clique para fixar.";
    }
  }
}

function setupChartInteractivity() {
  const canvas = getElement("frontier-canvas");

  if (!canvas) return;

  function findNearestPoint(clientX, clientY) {
    const coordinates = chartState.coords || [];

    if (coordinates.length === 0) {
      return -1;
    }

    const rectangle = canvas.getBoundingClientRect();

    if (!rectangle.width || !rectangle.height) {
      return -1;
    }

    const x = clientX - rectangle.left;
    const y = clientY - rectangle.top;

    let nearestIndex = -1;
    let nearestDistance = 25;

    coordinates.forEach((coordinate, index) => {
      const distance = Math.hypot(
        coordinate.x - x,
        coordinate.y - y
      );

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    return nearestIndex;
  }

  canvas.addEventListener("pointermove", (event) => {
    if (dragging && lastPointer) {
      const dx = event.clientX - lastPointer.x;
      const dy = event.clientY - lastPointer.y;
      if (Math.abs(dx) + Math.abs(dy) > 1) movedDuringDrag = true;
      chartState.rotationY += dx * 0.009;
      chartState.rotationX = Math.max(-1.1, Math.min(1.1, chartState.rotationX + dy * 0.009));
      lastPointer = { x: event.clientX, y: event.clientY };
      renderFrontierCanvas();
      return;
    }

    chartState.hoverIdx = findNearestPoint(
      event.clientX,
      event.clientY
    );

    renderFrontierCanvas();
  });

  function stopDragging() {
    dragging = false;
    lastPointer = null;
    canvas.classList.remove("is-rotating");
  }

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("pointerleave", () => {
    chartState.hoverIdx = -1;
    renderFrontierCanvas();
  });

  window.addEventListener("resize", () => renderFrontierCanvas());

  document.querySelectorAll("[data-chart-view]").forEach((button) => {
    button.addEventListener("click", () => {
      chartState.viewMode = button.dataset.chartView;
      chartState.hoverIdx = -1;
      document.querySelectorAll("[data-chart-view]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      renderFrontierCanvas();
    });
  });

  getElement("chart-reset")?.addEventListener("click", () => {
    const graph = getElement("frontier-3d");
    if (!graph || !window.Plotly) return;
    window.Plotly.relayout(graph, {
      "scene.camera.eye": { x: 1.65, y: -1.9, z: 1.45 },
      "scene.camera.center": { x: 0, y: 0, z: 0 },
      "scene.camera.up": { x: 0, y: 0, z: 1 },
    });
  });

  canvas.addEventListener("click", (event) => {
    const index = findNearestPoint(
      event.clientX,
      event.clientY
    );

    if (index < 0) return;

    chartState.pinnedIdx =
      chartState.pinnedIdx === index
        ? -1
        : index;

    renderFrontierCanvas();
  });
}

function resetChart() {
  const viewMode = chartState.viewMode || "3d";
  const rotationX = chartState.rotationX ?? -0.34;
  const rotationY = chartState.rotationY ?? -0.52;
  chartState = {
    points: [], simulationPoints: [], frontierEstimated: false, optPoint: null, rfRate: 0.105, bounds: null,
    hoverIdx: -1, pinnedIdx: -1, coords: [], viewMode, rotationX, rotationY,
  };
  document.querySelectorAll("[data-chart-view]").forEach((button) => {
    const active = button.dataset.chartView === viewMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  renderFrontierCanvas();
}
/* =========================================================
   EXPORTAÇÃO DE ARQUIVOS
========================================================= */

function downloadFile(filename, content, mimeType) {
  const blob = new Blob(
    [content],
    { type: mimeType }
  );

  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;

  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function exportJson() {
  if (!lastExportPayload) {
    showToast("Execute uma otimização antes de exportar.");
    return;
  }

  downloadFile(
    "wealthlens-simulacao.json",
    JSON.stringify(lastExportPayload, null, 2),
    "application/json;charset=utf-8"
  );

  showToast("Arquivo JSON exportado.");
}

function exportCsv() {
  if (!lastExportPayload) {
    showToast("Execute uma otimização antes de exportar.");
    return;
  }

  const weights = lastExportPayload.weights || {};

  const lines = [
    ["Ativo", "Peso"],
    ...Object.entries(weights),
  ];

  const csv = lines
    .map((line) => {
      return line
        .map((value) => {
          const text = String(value ?? "");

          return `"${text.replace(/"/g, '""')}"`;
        })
        .join(",");
    })
    .join("\r\n");

  downloadFile(
    "wealthlens-alocacao.csv",
    "\uFEFF" + csv,
    "text/csv;charset=utf-8"
  );

  showToast("Arquivo CSV exportado.");
}

async function exportPdf() {
  if (!lastExportPayload?.id) {
    showToast("Execute uma otimização antes de exportar o relatório.");
    return;
  }

  try {
    const response = await fetch(`/api/history/${encodeURIComponent(lastExportPayload.id)}/report.pdf`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      throw new Error("Não foi possível gerar o relatório PDF.");
    }
    const pdf = await response.blob();
    const url = URL.createObjectURL(pdf);
    const link = document.createElement("a");
    link.href = url;
    link.download = `wealthlens-carteira-${lastExportPayload.id}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Relatório executivo exportado.");
  } catch (error) {
    showToast(error.message || "Falha ao exportar o relatório PDF.");
  }
}

/* =========================================================
   LIMPEZA DO HISTÓRICO
========================================================= */

function setupHoldToConfirm() {
  const button = getElement("btn-hold-clear");
  const fill = getElement("hold-fill");
  const label = getElement("hold-text");

  if (!button || !fill || !label) return;

  const duration = 1200;

  let animationFrame = null;
  let startTime = 0;

  function stopHold() {
    if (animationFrame !== null) {
      cancelAnimationFrame(animationFrame);
    }

    animationFrame = null;

    button.classList.remove("is-holding");
    fill.style.width = "0%";

    label.textContent =
      "Segure por 1,2 s para limpar o histórico";
  }

  function step(currentTime) {
    const elapsed = currentTime - startTime;

    const percentage = Math.min(
      100,
      (elapsed / duration) * 100
    );

    fill.style.width = `${percentage}%`;

    if (percentage >= 100) {
      stopHold();

      showToast(
        "A exclusão do histórico SQLite será habilitada após a implementação dessa função no backend."
      );

      return;
    }

    animationFrame = requestAnimationFrame(step);
  }

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();

    if (animationFrame !== null) {
      cancelAnimationFrame(animationFrame);
    }

    startTime = performance.now();

    button.classList.add("is-holding");

    label.textContent = "Confirmando...";

    animationFrame = requestAnimationFrame(step);
  });

  [
    "pointerup",
    "pointerleave",
    "pointercancel",
    "lostpointercapture",
  ].forEach((eventName) => {
    button.addEventListener(eventName, stopHold);
  });
}

/* =========================================================
   OTIMIZAÇÃO DA CARTEIRA
========================================================= */

function validateForm() {
  const tickerInput = getElement("tickers");
  const riskInput = getElement("rf");
  const benchmarkInput = getElement("benchmark-symbol");

  if (!tickerInput || !riskInput || !benchmarkInput) {
    throw new Error("Não foi possível localizar os parâmetros da carteira.");
  }

  const tickers = [
    ...new Set(
      tickerInput.value
        .split(",")
        .map((ticker) => ticker.trim().toUpperCase())
        .filter(Boolean)
    ),
  ];

  const riskFreeRate = Number(riskInput.value) / 100;

  if (tickers.length < 2) {
    throw new Error("Informe pelo menos dois ativos diferentes.");
  }

  if (
    !Number.isFinite(riskFreeRate) ||
    riskFreeRate < 0 ||
    riskFreeRate > 1
  ) {
    throw new Error("Informe uma taxa livre de risco válida.");
  }

  return {
    tickers,
    riskFreeRate,
    profileName: currentProfile,
    benchmarkSymbol: benchmarkInput.value,
  };
}

function validateOptimizationResponse(data) {
  if (!data || typeof data !== "object") {
    throw new Error("O servidor não retornou dados válidos.");
  }

  if (!data.metrics) {
    throw new Error("As métricas não foram retornadas pelo servidor.");
  }

  if (!data.weights || Object.keys(data.weights).length === 0) {
    throw new Error("A otimização não retornou alocações.");
  }

  if (
    !Array.isArray(data.frontier_points) ||
    data.frontier_points.length === 0
  ) {
    throw new Error("A fronteira eficiente não foi retornada.");
  }

  return true;
}

async function runOptimization(event) {
  event.preventDefault();

  if (!isApiAvailable) {
    showToast(
      "A API não está disponível. Inicie o servidor FastAPI."
    );

    return;
  }

  let parameters;

  try {
    parameters = validateForm();
  } catch (error) {
    showToast(error.message);
    return;
  }

  setLoadingState(true);

  try {
    const response = await fetchJson("/api/optimize", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        tickers: parameters.tickers,
        risk_free_rate: parameters.riskFreeRate,
        profile_name: parameters.profileName,
        benchmark_symbol: parameters.benchmarkSymbol,
      }),
    });

    const data = normalizeOptimizationData(response);

    validateOptimizationResponse(data);

    lastExportPayload = data;

    setText("mode-badge", "FastAPI + SQLite");
    setMarketDataStatus(null, data.source);
    setText("benchmark-name", data.benchmark?.name || parameters.benchmarkSymbol);
    setText("frontier-label", data.frontier_estimated ? "Contorno estimado" : "Fronteira eficiente");

    setText(
      "source-tag",
      `Fonte: ${data.source || "Não informada"}`
    );

    renderMetrics(data.metrics);
    renderPerformanceComparison(data.performance, data.source);

    renderWeights(
      data.weights,
      data.profile || PROFILES[currentProfile],
      data.exposure
    );

    chartState = {
      points: data.frontier_points,
      simulationPoints: data.monte_carlo_points || [],
      frontierEstimated: Boolean(data.frontier_estimated),
      optPoint: data.metrics,
      rfRate: parameters.riskFreeRate,
      bounds: null,
      hoverIdx: -1,
      pinnedIdx: -1,
      coords: [],
      viewMode: chartState.viewMode || "3d",
      rotationX: chartState.rotationX ?? -0.34,
      rotationY: chartState.rotationY ?? -0.52,
    };

    renderFrontierCanvas();

    await refreshHistory();

    showToast("Otimização concluída e registrada.");
  } catch (error) {
    console.error("Erro na otimização:", error);

    showToast(error.message || "Falha ao otimizar a carteira.");
  } finally {
    setLoadingState(false);
  }
}

/* =========================================================
   INICIALIZAÇÃO
========================================================= */

async function initializeApplication() {
  setupPremiumUX();
  syncPillGlider();

  setupProfileSelection();
  setupChartInteractivity();
  setupHoldToConfirm();

  const optimizeForm = getElement("optimize-form");

  if (optimizeForm) {
    optimizeForm.addEventListener(
      "submit",
      runOptimization
    );
  }

  const exportJsonButton = getElement("btn-export-json");

  if (exportJsonButton) {
    exportJsonButton.addEventListener("click", exportJson);
  }

  const exportCsvButton = getElement("btn-export-csv");

  if (exportCsvButton) {
    exportCsvButton.addEventListener("click", exportCsv);
  }

  const exportPdfButton = getElement("btn-export-pdf");
  if (exportPdfButton) {
    exportPdfButton.addEventListener("click", exportPdf);
  }

  clearMetrics();

  resetChart();

  setText(
    "weights-bars",
    ""
  );

  const suitabilityBox = getElement("suitability-box");

  if (suitabilityBox) {
    renderSuitabilityPreview(currentProfile);
  }

  try {
    try {
      const status = await fetchJson("/api/status");
      setMarketDataStatus(status.market_data);
    } catch (statusError) {
      console.warn("Status do provedor de dados indisponível:", statusError);
      setMarketDataStatus(null);
    }
    availableProfiles = await fetchJson("/api/profiles");

    if (!Array.isArray(availableProfiles)) {
      throw new Error("Resposta inválida ao consultar os perfis.");
    }

    setApiStatus(true, "FastAPI conectado");

    const storageLabel = getElement("storage-label");

    if (storageLabel) {
      storageLabel.textContent = "SQLite · FastAPI";
    }

    await refreshHistory();

    showToast("WealthLens conectado ao backend.");
  } catch (error) {
    console.error("Falha na conexão com a API:", error);

    setApiStatus(false, "API indisponível");

    renderHistory([]);

    const storageLabel = getElement("storage-label");

    if (storageLabel) {
      storageLabel.textContent = "Backend não conectado";
    }

    showToast(
      "Não foi possível conectar ao FastAPI. Inicie o servidor para utilizar a plataforma."
    );
  }
}

document.addEventListener(
  "DOMContentLoaded",
  initializeApplication
);

/* =========================================================
   NAVEGAÇÃO, MOVIMENTO E EXPOSIÇÃO GLOBAL
   Animações nativas: sem dependência obrigatória de runtime.
========================================================= */
function setupPremiumUX() {
  const topbar = document.querySelector(".topbar");
  const sidebar = document.querySelector(".sidebar");
  if (!topbar || !sidebar) return;

  const menuButton = document.createElement("button");
  menuButton.className = "mobile-menu-button";
  menuButton.type = "button";
  menuButton.textContent = "Menu";
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "Abrir navegação");
  topbar.querySelector(".topbar-actions")?.prepend(menuButton);

  const scrim = document.createElement("button");
  scrim.className = "navigation-scrim";
  scrim.type = "button";
  scrim.setAttribute("aria-label", "Fechar navegação");
  document.body.append(scrim);
  const closeMenu = () => {
    sidebar.classList.remove("is-open");
    scrim.classList.remove("is-visible");
    menuButton.setAttribute("aria-expanded", "false");
    document.body.classList.remove("navigation-open");
  };
  menuButton.addEventListener("click", () => {
    const open = !sidebar.classList.contains("is-open");
    sidebar.classList.toggle("is-open", open);
    scrim.classList.toggle("is-visible", open);
    menuButton.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("navigation-open", open);
  });
  scrim.addEventListener("click", closeMenu);
  sidebar.querySelectorAll(".nav-item").forEach((link) => link.addEventListener("click", closeMenu));

  let scrollFrame = 0;
  const updateScroll = () => {
    scrollFrame = 0;
    document.body.classList.toggle("is-scrolled", window.scrollY > 18);
    const title = document.querySelector(".page-heading");
    if (title && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const y = Math.min(window.scrollY, 300) * -0.018;
      title.style.setProperty("--scroll-parallax-y", `${y.toFixed(1)}px`);
    }
  };
  window.addEventListener("scroll", () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll);
  }, { passive: true });
  updateScroll();

  const motionOff = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!motionOff && "IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const panel = entry.target;
        const siblings = [...panel.parentElement.querySelectorAll(":scope > .panel, :scope > .kpi")];
        const stagger = Math.max(0, siblings.indexOf(panel)) * 55;
        panel.animate([
          { opacity: 0, transform: "translate3d(0, 16px, 0) scale(.992)" },
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
        ], { duration: 620, delay: Math.min(stagger, 220), easing: "cubic-bezier(.2, 1.28, .35, 1)", fill: "both" });
        observer.unobserve(panel);
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -28px 0px" });
    document.querySelectorAll(".page-content > section, .page-content .panel, .page-content .kpi").forEach((item) => revealObserver.observe(item));
  }

  const trigger = document.createElement("button");
  trigger.className = "quick-search-trigger";
  trigger.type = "button";
  trigger.innerHTML = '<span aria-hidden="true">⌕</span><span>Buscar</span>';
  trigger.setAttribute("aria-label", "Buscar uma área do WealthLens");
  const searchLayer = document.createElement("div");
  searchLayer.className = "quick-search";
  searchLayer.setAttribute("aria-hidden", "true");
  searchLayer.innerHTML = '<div class="quick-search-backdrop" data-search-close></div><section class="quick-search-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-search-title"><div class="quick-search-top"><h2 id="quick-search-title">Ir para uma área</h2><button type="button" class="quick-search-close" data-search-close aria-label="Fechar busca">Esc</button></div><label class="quick-search-field"><span aria-hidden="true">⌕</span><input type="search" placeholder="Buscar carteira, otimização, adequação…" autocomplete="off"></label><div class="quick-search-results"></div><p class="quick-search-hint">Use ↑ ↓ para navegar · Enter para abrir</p></section>';
  document.body.append(trigger, searchLayer);
  const searchInput = searchLayer.querySelector("input");
  const resultsBox = searchLayer.querySelector(".quick-search-results");
  const destinations = [...document.querySelectorAll(".sidebar .nav-item[href^='#']")].map((link) => ({
    label: link.textContent.trim().replace(/\s+/g, " "), href: link.getAttribute("href"),
  }));
  let selectedResult = 0;
  const paintResults = () => {
    const query = searchInput.value.trim().toLocaleLowerCase("pt-BR");
    const items = destinations.filter((item) => !query || item.label.toLocaleLowerCase("pt-BR").includes(query));
    selectedResult = Math.min(selectedResult, Math.max(0, items.length - 1));
    resultsBox.innerHTML = items.length ? items.map((item, index) => `<a class="quick-search-result${index === selectedResult ? " is-selected" : ""}" href="${item.href}"><span>${escapeHtml(item.label)}</span><span aria-hidden="true">↗</span></a>`).join("") : '<p class="quick-search-empty">Nenhuma área encontrada.</p>';
    return items;
  };
  const openSearch = () => {
    closeMenu();
    searchLayer.classList.add("is-open");
    searchLayer.setAttribute("aria-hidden", "false");
    searchInput.value = "";
    paintResults();
    window.setTimeout(() => searchInput.focus(), 70);
  };
  const closeSearch = () => {
    searchLayer.classList.remove("is-open");
    searchLayer.setAttribute("aria-hidden", "true");
    trigger.focus();
  };
  trigger.addEventListener("click", openSearch);
  searchLayer.querySelectorAll("[data-search-close]").forEach((item) => item.addEventListener("click", closeSearch));
  searchInput.addEventListener("input", () => { selectedResult = 0; paintResults(); });
  searchLayer.addEventListener("keydown", (event) => {
    const items = [...resultsBox.querySelectorAll("a")];
    if (event.key === "Escape") { event.preventDefault(); closeSearch(); }
    if (!items.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selectedResult = (selectedResult + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      paintResults();
    }
    if (event.key === "Enter") { event.preventDefault(); items[selectedResult]?.click(); closeSearch(); }
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openSearch(); }
    if (event.key === "Escape" && sidebar.classList.contains("is-open")) closeMenu();
  });
  resultsBox.addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (link) { closeSearch(); document.querySelector(link.getAttribute("href"))?.scrollIntoView({ behavior: motionOff ? "auto" : "smooth" }); }
  });

  const exposureBox = getElement("exposure-box");
  if (exposureBox && !getElement("market-globe-wrap")) {
    const globe = document.createElement("div");
    globe.className = "market-globe-wrap";
    globe.id = "market-globe-wrap";
    globe.hidden = true;
    globe.innerHTML = '<div class="market-globe-heading"><div><span class="eyebrow">MAPA DE MERCADOS</span><h3>Onde a carteira está investida</h3></div><span class="map-data-note">Ponderado pela alocação otimizada</span></div><div id="market-globe" role="img" aria-label="Globo interativo da exposição por mercado"></div><p class="map-caption">A posição e o tamanho dos marcadores refletem os mercados de listagem classificados pelo sistema.</p>';
    exposureBox.insertAdjacentElement("afterend", globe);
  }

  const kpiGrid = document.querySelector(".kpi-grid");
  if (kpiGrid && !getElement("performance-comparison")) {
    const comparison = document.createElement("section");
    comparison.className = "panel performance-panel";
    comparison.id = "performance-comparison";
    comparison.innerHTML = '<div class="panel-head"><div><div class="eyebrow">DESEMPENHO RELATIVO</div><h2>Carteira e índice de referência</h2><p class="panel-description">Evolução histórica rebased para 100 no início do período.</p></div><span class="panel-tag" id="performance-source">AGUARDANDO OTIMIZAÇÃO</span></div><div class="performance-summary" id="performance-summary"><p>Execute a otimização para comparar a carteira com o índice selecionado.</p></div><div class="performance-chart" id="performance-chart" role="img" aria-label="Comparação histórica da carteira com o índice de referência"></div><p class="performance-disclosure">Estudo retrospectivo: os pesos foram otimizados usando o período exibido, portanto não é uma validação fora da amostra e pode conter viés retrospectivo. Não inclui custos, impostos ou rebalanceamento e não representa desempenho efetivamente obtido.</p>';
    kpiGrid.insertAdjacentElement("afterend", comparison);
  }

  enhanceEmptyState();
}

function enhanceEmptyState() {
  const icon = document.querySelector("#exposure-box .empty-state-icon");
  if (!icon) return;
  icon.innerHTML = '<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M12 58c4-12 14-18 24-18s20 6 24 18" fill="#e8edf1" stroke="#516d7b" stroke-width="2.2" stroke-linecap="round"/><path d="M24 32c0-11 5-18 13-18s13 7 13 18-5 17-13 17-13-6-13-17Z" fill="#d9b49c" stroke="#516d7b" stroke-width="2.2"/><path d="M23 30c0-12 6-19 15-19 7 0 12 5 13 13-4-2-8-4-14-4-4 4-8 6-14 7Z" fill="#2e4d5c"/><path d="M31 33h.5m11 0h.5m-9 7c2 2 4 2 6 0" stroke="#274452" stroke-width="2" stroke-linecap="round"/><circle cx="58" cy="17" r="8" fill="#d4bc8a"/><path d="m54 17 3 3 5-6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  icon.setAttribute("aria-label", "Ilustração de análise de carteira");
}

function renderMarketGlobe(exposure) {
  const wrap = getElement("market-globe-wrap");
  const target = getElement("market-globe");
  if (!wrap || !target || !Array.isArray(exposure?.regions) || !window.Plotly) return;
  const countryByRegion = [
    { test: /brasil|b3/i, name: "Brasil", code: "BRA", lat: -10, lon: -52 },
    { test: /estados unidos|united states|\bus\b/i, name: "Estados Unidos", code: "USA", lat: 39, lon: -98 },
  ];
  const points = exposure.regions.map((row) => {
    const match = countryByRegion.find((country) => country.test.test(String(row.name || "")));
    return match ? { ...match, weight: Number(row.weight) || 0 } : null;
  }).filter((point) => point && point.weight > 0);
  if (!points.length) return;
  wrap.hidden = false;
  const weights = points.map((point) => point.weight * 100);
  const trace = {
    type: "scattergeo", mode: "markers+text", lon: points.map((point) => point.lon), lat: points.map((point) => point.lat),
    text: points.map((point) => `${point.name}<br>${(point.weight * 100).toFixed(1)}%`), textposition: "top center",
    hovertemplate: "%{text}<extra></extra>", marker: { size: weights.map((weight) => Math.max(13, Math.min(36, 11 + weight * 0.42))), color: "#b99862", opacity: 0.92, line: { color: "#f4f0e7", width: 1.4 } },
  };
  window.Plotly.newPlot(target, [trace], {
    margin: { l: 0, r: 0, t: 4, b: 0 }, paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    geo: { projection: { type: "orthographic", rotation: { lon: -38, lat: -8 }, scale: 1.16 }, showland: true, landcolor: "#e8eeec", showocean: true, oceancolor: "#f7f9f7", showcountries: true, countrycolor: "#c8d1cd", showcoastlines: true, coastlinecolor: "#b4c0bb", bgcolor: "rgba(0,0,0,0)", lataxis: { showgrid: true, gridcolor: "#dce4e0", gridwidth: 0.5 }, lonaxis: { showgrid: true, gridcolor: "#dce4e0", gridwidth: 0.5 } },
    showlegend: false, font: { family: "DM Sans, sans-serif", color: "#405660", size: 11 },
  }, { displayModeBar: false, responsive: true });
}

function renderPerformanceComparison(series, source) {
  const target = getElement("performance-chart");
  const summary = getElement("performance-summary");
  if (!target || !summary) return;
  const dates = Array.isArray(series?.dates) ? series.dates : [];
  const portfolio = Array.isArray(series?.portfolio_index) ? series.portfolio_index.map(Number) : [];
  const benchmark = Array.isArray(series?.benchmark_index) ? series.benchmark_index.map(Number) : [];
  if (dates.length < 2 || portfolio.length !== dates.length || benchmark.length !== dates.length || !window.Plotly) {
    summary.innerHTML = '<p>Não há série histórica comparável retornada pelo servidor. Execute uma nova otimização.</p>';
    return;
  }
  const portfolioReturn = (portfolio.at(-1) / portfolio[0] - 1) * 100;
  const benchmarkReturn = (benchmark.at(-1) / benchmark[0] - 1) * 100;
  const relativeReturn = portfolioReturn - benchmarkReturn;
  const sign = relativeReturn > 0 ? "+" : "";
  summary.innerHTML = `<div class="performance-stat"><span>Carteira</span><strong>${portfolioReturn >= 0 ? "+" : ""}${portfolioReturn.toFixed(1)}%</strong></div><div class="performance-stat"><span>${escapeHtml(series.benchmark_name || "Referência")}</span><strong>${benchmarkReturn >= 0 ? "+" : ""}${benchmarkReturn.toFixed(1)}%</strong></div><div class="performance-relative"><span>Diferença acumulada</span><strong>${sign}${relativeReturn.toFixed(1)} p.p.</strong></div>`;
  setText("performance-source", `SÉRIE HISTÓRICA · ${source || "FONTE INDISPONÍVEL"}`);
  window.Plotly.react(target, [
    { x: dates, y: portfolio, type: "scatter", mode: "lines", name: "Carteira otimizada", line: { color: "#174d5c", width: 2.6 }, hovertemplate: "%{x|%d %b %Y}<br>Carteira · %{y:.1f}<extra></extra>" },
    { x: dates, y: benchmark, type: "scatter", mode: "lines", name: series.benchmark_name || "Referência", line: { color: "#b99862", width: 2.2 }, hovertemplate: "%{x|%d %b %Y}<br>Referência · %{y:.1f}<extra></extra>" },
  ], {
    autosize: true, height: 292, margin: { l: 48, r: 18, t: 10, b: 38 }, paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: "DM Sans, sans-serif", color: "#62757a", size: 10 }, hovermode: "x unified",
    xaxis: { showgrid: false, zeroline: false, tickfont: { size: 9 }, linecolor: "#d9e1df" },
    yaxis: { title: { text: "Índice (base 100)", font: { size: 9 } }, gridcolor: "#e7ecea", zeroline: false, tickfont: { size: 9 }, ticksuffix: "" },
    legend: { orientation: "h", x: 0, y: 1.12, font: { size: 10 } },
    shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 100, y1: 100, line: { color: "#aebcba", width: 1, dash: "dot" } }],
  }, { displayModeBar: false, responsive: true });
}
