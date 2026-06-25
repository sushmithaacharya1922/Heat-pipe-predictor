(function () {
  const FIELDS = [
    { key: "r", label: "Thermal Resistance", unit: "K/W", input: "thermalResistance" },
    { key: "q", label: "Heat Input", unit: "W", input: "heatInput" }
  ];

  const INFERRED = [
    { key: "angle", label: "Inclination Angle", unit: "deg" },
    { key: "fr", label: "Filling Ratio", unit: "%" },
    { key: "n", label: "Number of Turns", unit: "" }
  ];

  const TARGETS = [
    { key: "di", label: "Di", name: "Inner Diameter", unit: "mm" },
    { key: "do", label: "Do", name: "Outer Diameter", unit: "mm" },
    { key: "le", label: "Le", name: "Evaporator Length", unit: "mm" },
    { key: "lc", label: "Lc", name: "Condenser Length", unit: "mm" }
  ];

  const DATA = window.HP_DATA || [];
  const stats = buildStats(DATA);
  const form = document.getElementById("predictForm");

  document.getElementById("datasetStatus").textContent = `${DATA.length.toLocaleString()} datapoints from Final_combined_datapoints.xlsx`;
  document.getElementById("batchTab").addEventListener("click", () => {
    alert("Batch mode can be added next by reading a CSV and applying the same predictor row-by-row.");
  });
  document.getElementById("resetBtn").addEventListener("click", () => {
    document.getElementById("thermalResistance").value = "";
    document.getElementById("heatInput").value = "";
    document.getElementById("neighbors").value = "12";
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    predict();
  });

  function buildStats(rows) {
    const result = {};
    [...FIELDS, ...INFERRED, ...TARGETS].forEach((field) => {
      const values = rows.map((row) => row[field.key]).filter(Number.isFinite);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
      const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(values.length - 1, 1);
      result[field.key] = { min, max, mean, sd: Math.sqrt(variance) || 1 };
    });
    return result;
  }

  function readInputs() {
    const sample = {};
    FIELDS.forEach((field) => {
      sample[field.key] = Number(document.getElementById(field.input).value);
    });
    return sample;
  }

  function distance(row, sample) {
    return Math.sqrt(FIELDS.reduce((sum, field) => {
      const zRow = (row[field.key] - stats[field.key].mean) / stats[field.key].sd;
      const zSample = (sample[field.key] - stats[field.key].mean) / stats[field.key].sd;
      return sum + (zRow - zSample) ** 2;
    }, 0));
  }

  function weightedQuantile(items, targetKey, quantile) {
    const sorted = [...items].sort((a, b) => a.row[targetKey] - b.row[targetKey]);
    const total = sorted.reduce((sum, item) => sum + item.weight, 0);
    let cumulative = 0;
    for (const item of sorted) {
      cumulative += item.weight;
      if (cumulative / total >= quantile) return item.row[targetKey];
    }
    return sorted[sorted.length - 1].row[targetKey];
  }

  function predict() {
    if (!DATA.length) return;
    const rInput = document.getElementById("thermalResistance").value;
    const qInput = document.getElementById("heatInput").value;
    if (rInput === "" || qInput === "") return;
    const sample = readInputs();
    const k = Math.max(3, Math.min(50, Number(document.getElementById("neighbors").value) || 12));
    const ranked = DATA
      .map((row) => ({ row, d: distance(row, sample) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, k)
      .map((item) => ({ ...item, weight: 1 / Math.max(item.d, 0.000001) ** 2 }));

    const weightTotal = ranked.reduce((sum, item) => sum + item.weight, 0);
    const predictions = TARGETS.map((target) => {
      const mean = ranked.reduce((sum, item) => sum + item.row[target.key] * item.weight, 0) / weightTotal;
      const lo = weightedQuantile(ranked, target.key, 0.1);
      const hi = weightedQuantile(ranked, target.key, 0.9);
      return { ...target, mean, lo, hi };
    });
    const inferred = INFERRED.map((target) => {
      const mean = ranked.reduce((sum, item) => sum + item.row[target.key] * item.weight, 0) / weightTotal;
      const lo = weightedQuantile(ranked, target.key, 0.1);
      const hi = weightedQuantile(ranked, target.key, 0.9);
      return { ...target, mean, lo, hi };
    });

    renderPredictions(predictions);
    renderInferred(inferred);
    renderMatches(ranked.slice(0, 10));
    renderStats(sample, ranked);
  }

  function fmt(value, digits = 2) {
    return Number(value).toLocaleString(undefined, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function renderPredictions(predictions) {
    const container = document.getElementById("dimensionCards");
    container.innerHTML = predictions.map((pred) => `
      <div class="dim-card">
        <span>${pred.name}</span>
        <strong>${fmt(pred.mean)} ${pred.unit}</strong>
        <small>${pred.label}: ${fmt(pred.lo)}-${fmt(pred.hi)} ${pred.unit} nearby range</small>
      </div>
    `).join("");
  }

  function renderInferred(inferred) {
    const container = document.getElementById("inferredCards");
    container.innerHTML = inferred.map((pred) => `
      <div class="inferred-card">
        <span>${pred.label}</span>
        <strong>${fmt(pred.mean, pred.key === "n" ? 0 : 2)} ${pred.unit}</strong>
        <small>${fmt(pred.lo, pred.key === "n" ? 0 : 2)}-${fmt(pred.hi, pred.key === "n" ? 0 : 2)} ${pred.unit} nearby range</small>
      </div>
    `).join("");
  }

  function renderMatches(matches) {
    const body = document.getElementById("matchesBody");
    body.innerHTML = matches.map((item, index) => {
      const row = item.row;
      return `
        <tr>
          <td>${index + 1}</td>
          <td>${fmt(row.r, 4)}</td>
          <td>${fmt(row.q)}</td>
          <td>${fmt(row.angle)}</td>
          <td>${fmt(row.fr, 0)}</td>
          <td>${fmt(row.n, 0)}</td>
          <td>${fmt(row.di)}</td>
          <td>${fmt(row.do)}</td>
          <td>${fmt(row.le)}</td>
          <td>${fmt(row.lc)}</td>
          <td title="${row.ref || "Not listed"}">${row.ref || "Not listed"}</td>
        </tr>
      `;
    }).join("");
  }

  function renderStats(sample, matches) {
    const minDistance = matches[0] ? matches[0].d : 0;
    const outside = FIELDS.filter((field) => sample[field.key] < stats[field.key].min || sample[field.key] > stats[field.key].max);
    const badge = document.getElementById("confidenceBadge");
    badge.textContent = outside.length ? "Outside dataset range" : minDistance < 0.35 ? "High similarity" : "Moderate similarity";
    badge.style.color = outside.length ? "var(--warn)" : "var(--good)";

    document.getElementById("rangeWarning").textContent = outside.length
      ? `Caution: ${outside.map((field) => field.label).join(", ")} is outside the experimental range, so treat the estimate as extrapolation.`
      : "";

    const statsEl = document.getElementById("modelStats");
    statsEl.innerHTML = `
      <dt>Rows used</dt><dd>${DATA.length.toLocaleString()}</dd>
      <dt>Nearest neighbors</dt><dd>${matches.length}</dd>
      <dt>Closest distance</dt><dd>${fmt(minDistance, 3)}</dd>
      <dt>Thermal R range</dt><dd>${fmt(stats.r.min, 3)}-${fmt(stats.r.max, 3)} K/W</dd>
      <dt>Heat input range</dt><dd>${fmt(stats.q.min, 1)}-${fmt(stats.q.max, 1)} W</dd>
    `;
  }

  predict();
})();
