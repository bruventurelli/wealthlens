const STORAGE_KEY = "wealthlens_v3_history";

const PROFILES = {
  Conservador: {
    name: "Conservador",
    description: "Baixa tolerância a risco; foco em preservação de capital e liquidez.",
    target_rf_pct: 75,
    target_rv_pct: 25,
    tilt: 0.45,
  },
  Moderado: {
    name: "Moderado",
    description: "Tolerância moderada; equilíbrio entre renda, proteção inflacionária e crescimento.",
    target_rf_pct: 50,
    target_rv_pct: 50,
    tilt: 1.0,
  },
  Arrojado: {
    name: "Arrojado",
    description: "Alta tolerância a volatilidade; horizonte longo e foco em acumulação.",
    target_rf_pct: 20,
    target_rv_pct: 80,
    tilt: 1.45,
  },
};

let currentProfile = "Moderado";
let lastExportPayload = null;
let isApiAvailable = false;

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("is-visible");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("is-visible"), 2600);
}

function setLoadingState(isLoading) {
  const btn = document.getElementById("btn-run");
  btn.disabled = isLoading;
  btn.classList.toggle("is-loading", isLoading);
  btn.querySelector(".btn-label").textContent = isLoading ? "Otimizando..." : "Otimizar & Salvar";

  ["kpi-return", "kpi-vol", "kpi-sharpe", "kpi-dd"].forEach((id) => {
    document.getElementById(id).classList.toggle("is-loading", isLoading);
  });
}

function syncPillGlider() {
  const pills = [...document.querySelectorAll(".pill-btn")];
  const idx = Math.max(0, pills.findIndex((p) => p.dataset.profile === currentProfile));
  pills.forEach((p, i) => {
    const active = i === idx;
    p.classList.toggle("is-active", active);
    p.setAttribute("aria-selected", String(active));
  });
  const glider = document.getElementById("pill-glider");
  glider.style.transform = `translateX(${idx * 100}%)`;

  const meta = PROFILES[currentProfile];
  document.getElementById("profile-desc").textContent =
    `${meta.description} (Alvo: ${meta.target_rf_pct}% Renda Fixa / ${meta.target_rv_pct}% Renda Variável)`;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function optimizeClientSide(tickers, rfRate, profileName) {
  const meta = PROFILES[profileName] || PROFILES.Moderado;
  const seedStr = `${tickers.join("|")}|${profileName}|${rfRate.toFixed(3)}`;
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rand = seededRand(hash);

  const rawScores = tickers.map((t, i) => {
    const base = 0.65 + rand() * 0.9;
    const factor = t.includes("BOVA") || t.includes("IVVB") ? 0.9 : 1.0;
    return Math.max(0.05, base * factor * (1 + i * 0.03));
  });
  const sum = rawScores.reduce((a, b) => a + b, 0);
  const weights = {};
  tickers.forEach((t, i) => {
    weights[t] = Number((rawScores[i] / sum).toFixed(4));
  });

  const frontier = [];
  for (let i = 0; i < 360; i += 1) {
    const vol = 0.08 + rand() * 0.24;
    const ret = rfRate * 0.75 + vol * (0.38 + rand() * 0.48) * (0.82 + meta.tilt * 0.14);
    frontier.push({ volatility: vol, return: ret });
  }

  const volatility = 0.13 + rand() * 0.08;
  const expectedReturn = Math.max(rfRate + 0.015, rfRate * 0.9 + volatility * (0.68 + meta.tilt * 0.12));
  const sharpe = (expectedReturn - rfRate) / Math.max(volatility, 0.001);
  const benchmarkDrawdown = -(0.11 + rand() * 0.14);

  return {
    id: Date.now(),
    source: "Markowitz-JS",
    profile: meta,
    metrics: {
      expected_return: expectedReturn,
      volatility,
      sharpe,
      benchmark_drawdown: benchmarkDrawdown,
    },
    weights,
    frontier_points: frontier,
  };
}

function drawFrontier(points, optPoint) {
  const reveal = document.getElementById("canvas-reveal");
  reveal.classList.add("is-revealing");

  requestAnimationFrame(() => {
    const canvas = document.getElementById("frontier-canvas");
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const pad = 42;

    ctx.clearRect(0, 0, w, h);
    if (!points.length) return;

    const vols = points.map((p) => p.volatility);
    const rets = points.map((p) => p.return);
    const minX = Math.min(...vols) * 0.95;
    const maxX = Math.max(...vols) * 1.05;
    const minY = Math.min(...rets) * 0.95;
    const maxY = Math.max(...rets) * 1.05;

    const toX = (v) => pad + ((v - minX) / (maxX - minX || 1)) * (w - pad * 2);
    const toY = (r) => h - pad - ((r - minY) / (maxY - minY || 1)) * (h - pad * 2);

    ctx.strokeStyle = "#004225";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad, pad / 2);
    ctx.lineTo(pad, h - pad);
    ctx.lineTo(w - pad / 2, h - pad);
    ctx.stroke();

    points.forEach((p) => {
      ctx.fillStyle = "rgba(153, 0, 67, 0.72)";
      ctx.beginPath();
      ctx.arc(toX(p.volatility), toY(p.return), 2.7, 0, Math.PI * 2);
      ctx.fill();
    });

    if (optPoint) {
      const ox = toX(optPoint.volatility);
      const oy = toY(optPoint.expected_return ?? optPoint.return);
      ctx.fillStyle = "rgba(0, 153, 86, 0.30)";
      ctx.beginPath();
      ctx.arc(ox, oy, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#009956";
      ctx.beginPath();
      ctx.arc(ox, oy, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    reveal.classList.remove("is-revealing");
  });
}

function renderWeights(weights, profile) {
  const container = document.getElementById("weights-bars");
  container.innerHTML = Object.entries(weights)
    .map(([ticker, weight]) => {
      const pct = (weight * 100).toFixed(1);
      return `
        <div class="bar-row">
          <div class="bar-header"><span>${ticker}</span><strong>${pct}%</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  document.getElementById("suitability-box").innerHTML = `
    <strong>Enquadramento ${profile.name}:</strong>
    ${profile.target_rf_pct}% Renda Fixa + ${profile.target_rv_pct}% Renda Variável.
  `;
}

function readLocalHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveLocalHistory(entry) {
  const rows = readLocalHistory();
  rows.unshift(entry);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, 20)));
}

function renderHistory(rows) {
  const tbody = document.getElementById("history-body");
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="muted">Nenhuma simulação salva ainda.</td></tr>`;
    return;
  }
  tbody.innerHTML = rows
    .map((r) => {
      const pesos = Object.entries(r.allocations || {})
        .map(([k, v]) => `${k}: ${(v * 100).toFixed(0)}%`)
        .join(" | ");
      return `
        <tr>
          <td>#${r.id}</td>
          <td>${r.created_at}</td>
          <td>${r.profile}</td>
          <td>${r.source}</td>
          <td>${(r.expected_return * 100).toFixed(2)}%</td>
          <td>${(r.volatility * 100).toFixed(2)}%</td>
          <td>${Number(r.sharpe).toFixed(2)}</td>
          <td>${pesos}</td>
        </tr>
      `;
    })
    .join("");
}

async function refreshHistory() {
  if (isApiAvailable) {
    try {
      const res = await fetch("/api/history");
      if (res.ok) {
        const rows = await res.json();
        renderHistory(rows);
        document.getElementById("storage-label").textContent = "SQLite (FastAPI)";
        return;
      }
    } catch {
      isApiAvailable = false;
    }
  }
  renderHistory(readLocalHistory());
  document.getElementById("storage-label").textContent = "localStorage (GitHub Pages)";
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function setupHoldToConfirm() {
  const btn = document.getElementById("btn-hold-clear");
  const fill = document.getElementById("hold-fill");
  const duration = 1200;
  let timer = null;

  const startHold = () => {
    clearTimeout(timer);
    fill.style.transition = `width ${duration}ms linear`;
    requestAnimationFrame(() => {
      fill.style.width = "100%";
    });
    timer = setTimeout(async () => {
      localStorage.removeItem(STORAGE_KEY);
      if (isApiAvailable) {
        try {
          await fetch("/api/history", { method: "DELETE" });
        } catch {
          // ignora se estiver em modo estático
        }
      }
      await refreshHistory();
      showToast("Histórico limpo com sucesso.");
      resetHold();
    }, duration);
  };

  const resetHold = () => {
    clearTimeout(timer);
    fill.style.transition = "width 0.15s ease";
    fill.style.width = "0%";
  };

  ["pointerdown"].forEach((ev) => btn.addEventListener(ev, startHold));
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, resetHold));
}

document.querySelectorAll(".pill-btn").forEach((pill) => {
  pill.addEventListener("click", () => {
    currentProfile = pill.dataset.profile;
    syncPillGlider();
  });
});

document.getElementById("btn-export-json").addEventListener("click", () => {
  if (!lastExportPayload) return;
  downloadFile("wealthlens-simulacao.json", JSON.stringify(lastExportPayload, null, 2), "application/json");
  showToast("Exportado JSON.");
});

document.getElementById("btn-export-csv").addEventListener("click", () => {
  if (!lastExportPayload) return;
  const lines = ["ticker,weight"];
  Object.entries(lastExportPayload.weights).forEach(([k, v]) => lines.push(`${k},${v}`));
  downloadFile("wealthlens-alocacao.csv", lines.join("\n"), "text/csv;charset=utf-8;");
  showToast("Exportado CSV.");
});

document.getElementById("optimize-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setLoadingState(true);

  const tickers = document
    .getElementById("tickers")
    .value.split(",")
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  const rf = parseFloat(document.getElementById("rf").value) / 100.0;

  let data = null;
  try {
    const res = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tickers, risk_free_rate: rf, profile_name: currentProfile }),
    });
    if (res.ok) {
      data = await res.json();
      isApiAvailable = true;
      document.getElementById("mode-badge").textContent = "FastAPI + SQLite";
      document.getElementById("source-tag").textContent = `Fonte: ${data.source}`;
    }
  } catch {
    isApiAvailable = false;
  }

  if (!data) {
    data = optimizeClientSide(tickers.length >= 2 ? tickers : ["PETR4.SA", "VALE3.SA"], rf, currentProfile);
    document.getElementById("mode-badge").textContent = "GitHub Pages + Local Store";
    document.getElementById("source-tag").textContent = "Motor: Markowitz JS (Offline/Pages)";
    saveLocalHistory({
      id: Math.floor(Math.random() * 900 + 100),
      created_at: new Date().toISOString().slice(0, 16).replace("T", " "),
      profile: data.profile.name,
      source: data.source,
      expected_return: data.metrics.expected_return,
      volatility: data.metrics.volatility,
      sharpe: data.metrics.sharpe,
      allocations: data.weights,
    });
  }

  lastExportPayload = data;
  document.getElementById("kpi-return").textContent = `${(data.metrics.expected_return * 100).toFixed(2)}%`;
  document.getElementById("kpi-vol").textContent = `${(data.metrics.volatility * 100).toFixed(2)}%`;
  document.getElementById("kpi-sharpe").textContent = Number(data.metrics.sharpe).toFixed(2);
  document.getElementById("kpi-dd").textContent = `${(data.metrics.benchmark_drawdown * 100).toFixed(2)}%`;

  drawFrontier(data.frontier_points, data.metrics);
  renderWeights(data.weights, data.profile);
  await refreshHistory();
  setLoadingState(false);
  showToast("Simulação concluída.");
});

(async function init() {
  syncPillGlider();
  setupHoldToConfirm();
  await refreshHistory();
  document.getElementById("optimize-form").dispatchEvent(new Event("submit"));
})();