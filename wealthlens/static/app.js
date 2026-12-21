let profilesCache = [];

async function loadProfiles() {
  const res = await fetch("/api/profiles");
  profilesCache = await res.json();
  const select = document.getElementById("profile");
  select.innerHTML = profilesCache
    .map((p) => `<option value="${p.name}" ${p.name === "Moderado" ? "selected" : ""}>${p.name}</option>`)
    .join("");
  updateProfileDesc();
}

function updateProfileDesc() {
  const selected = document.getElementById("profile").value;
  const found = profilesCache.find((p) => p.name === selected);
  document.getElementById("profile-desc").textContent = found
    ? `Regra Suitability: ${found.description} (Alvo: ${found.target_rf_pct}% Renda Fixa / ${found.target_rv_pct}% Renda Variável)`
    : "";
}

function drawFrontier(points, optPoint) {
  const canvas = document.getElementById("frontier-canvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const pad = 38;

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

  points.forEach((p) => {
    ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
    ctx.beginPath();
    ctx.arc(toX(p.volatility), toY(p.return), 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  if (optPoint) {
    ctx.fillStyle = "#10b981";
    ctx.beginPath();
    ctx.arc(toX(optPoint.volatility), toY(optPoint.expected_return ?? optPoint.return), 6, 0, Math.PI * 2);
    ctx.fill();
  }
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

async function loadHistory() {
  const res = await fetch("/api/history");
  const rows = await res.json();
  const tbody = document.getElementById("history-body");
  tbody.innerHTML = rows
    .map((r) => {
      const pesos = Object.entries(r.allocations)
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
          <td>${r.sharpe.toFixed(2)}</td>
          <td>${pesos}</td>
        </tr>
      `;
    })
    .join("");
}

document.getElementById("profile").addEventListener("change", updateProfileDesc);

document.getElementById("optimize-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-run");
  btn.disabled = true;
  btn.textContent = "Calculando...";
  try {
    const tickers = document.getElementById("tickers").value.split(",");
    const rf = parseFloat(document.getElementById("rf").value) / 100.0;
    const profile_name = document.getElementById("profile").value;

    const res = await fetch("/api/optimize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tickers, risk_free_rate: rf, profile_name }),
    });
    const data = await res.json();

    document.getElementById("kpi-return").textContent = `${(data.metrics.expected_return * 100).toFixed(2)}%`;
    document.getElementById("kpi-vol").textContent = `${(data.metrics.volatility * 100).toFixed(2)}%`;
    document.getElementById("kpi-sharpe").textContent = data.metrics.sharpe.toFixed(2);
    document.getElementById("kpi-dd").textContent = `${(data.metrics.benchmark_drawdown * 100).toFixed(2)}%`;

    drawFrontier(data.frontier_points, data.metrics);
    renderWeights(data.weights, data.profile);
    await loadHistory();
  } finally {
    btn.disabled = false;
    btn.textContent = "Otimizar & Salvar no SQL";
  }
});

(async function init() {
  await loadProfiles();
  await loadHistory();
  document.getElementById("optimize-form").dispatchEvent(new Event("submit"));
})();