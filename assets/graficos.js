// Gráficos (Plotly) compartidos por la página de secuencia y el informe
const PL_CFG = { responsive: true, displaylogo: false, locale: "es" };
const PL_FONT = { family: "Source Sans 3, Segoe UI, sans-serif", size: 12 };

function horaEtiqueta(i, inicio, paso) {
  const m = inicio * 60 + i * paso;
  const h = Math.floor(m / 60) % 24, mm = m % 60;
  return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function graficoCalor(div, d, soloUtiles = false, alto = 520) {
  const c = d.calor;
  const z = c.mpsas.map((fila, i) => fila.map((v, j) => (soloUtiles && !c.util[i][j] ? null : v)));
  const x = c.mpsas[0] ? c.mpsas[0].map((_, j) => horaEtiqueta(j, c.inicio_hora, c.paso_min)) : [];
  Plotly.newPlot(div, [{
    type: "heatmap", z, x, y: c.noches, zmin: 17, zmax: 22.3, colorscale: ESCALA_PLOTLY,
    colorbar: { title: { text: "mpsas", side: "right" }, thickness: 12 },
    hovertemplate: "%{y} %{x}<br>%{z:.2f} mag/arcsec²<extra></extra>", hoverongaps: false,
  }], {
    font: PL_FONT, height: alto, margin: { l: 80, r: 10, t: 10, b: 40 },
    xaxis: { title: "Hora local", nticks: 9 }, yaxis: { autorange: "reversed", type: "category", nticks: 12 },
    plot_bgcolor: "#e9ecf1",
  }, PL_CFG);
}

function graficoSerie(div, d, alto = 360) {
  // Estilo Unihedron: línea continua roja con todo el registro (eje invertido), cortada en los huecos;
  // altura de la Luna en el eje derecho y, encima, las muestras útiles.
  const s = d.serie, t0 = new Date(s.t0_utc.replace(" ", "T") + "Z").getTime();
  const x = [], y = [], xl = [], yl = [], xu = [], yu = [];
  for (let i = 0; i < s.t_min.length; i++) {
    if (i > 0 && s.t_min[i] - s.t_min[i - 1] > 15) { x.push(null); y.push(null); if (yl.length && yl[yl.length - 1] !== null) { xl.push(null); yl.push(null); } }
    const t = new Date(t0 + s.t_min[i] * 60000);
    x.push(t); y.push(s.mpsas[i]);
    // la altura de la Luna sólo de noche (Sol < −12°): se ven los arcos lunares sin tapar la curva roja
    if (s.sol[i] < -12) { xl.push(t); yl.push(s.luna[i]); } else if (yl.length && yl[yl.length - 1] !== null) { xl.push(null); yl.push(null); }
    if (s.util[i]) { xu.push(t); yu.push(s.mpsas[i]); }
  }
  const rm = d.resumen?.mpsas;
  // eje X ajustado al período con noches medidas (sin márgenes vacíos)
  const p = d.periodo || {}, aT = (v) => new Date(String(v).replace(" ", "T") + "Z");
  const rango = p.desde_utc && p.hasta_utc ? [new Date(aT(p.desde_utc) - 6 * 3600e3), new Date(aT(p.hasta_utc).getTime() + 6 * 3600e3)] : undefined;
  Plotly.newPlot(div, [
    { type: "scattergl", mode: "lines", name: "Brillo de cielo", x, y, line: { color: "#d62020", width: 1 },
      hovertemplate: "%{x|%Y-%m-%d %H:%M} UTC<br>%{y:.2f} mag/arcsec²<extra></extra>" },
    { type: "scattergl", mode: "lines", name: "Altura de la Luna", x: xl, y: yl, yaxis: "y2", line: { color: "rgba(30,70,140,.7)", width: 1.2 }, hoverinfo: "skip" },
    { type: "scattergl", mode: "markers", name: "Lecturas útiles", x: xu, y: yu, marker: { size: 3, color: "#1f66b0" }, hoverinfo: "skip" },
  ], {
    font: PL_FONT, height: alto, margin: { l: 55, r: 50, t: 28, b: 40 },
    legend: { orientation: "h", x: 0, xanchor: "left", y: 1.02, yanchor: "bottom", font: { size: 10 } },
    xaxis: { title: "Fecha (UTC)", range: rango },
    yaxis: { title: "mag/arcsec²", autorange: "reversed" },
    yaxis2: { title: "Luna (°)", overlaying: "y", side: "right", range: [-90, 90], showgrid: false, zeroline: false, tickvals: [-90, -45, 0, 45, 90] },
    shapes: rm ? [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: rm, y1: rm, line: { color: "#1f2937", dash: "dot", width: 1 } }] : [],
  }, PL_CFG);
}

function graficoHistograma(div, d, alto = 320, compacto = false) {
  const h = d.histograma, x = h.util.map((_, i) => h.bordes_inicio + (i + 0.5) * h.paso);
  // rango ajustado a los datos (sin la zona vacía de valores brillantes)
  const tot = h.oscuro_sin_luna.map((v, i) => v + h.util[i]), mx = Math.max(...tot);
  const con = tot.map((v, i) => (v > mx * 0.01 ? i : -1)).filter((i) => i >= 0);
  const rangoX = con.length ? [x[con[0]] - 0.2, x[con[con.length - 1]] + 0.2] : [18, 23];
  const rm = d.resumen?.mpsas, mo = d.resumen?.moda;
  const lineas = [], notas = [];
  if (mo != null && mo !== rm) {
    lineas.push({ type: "line", x0: mo, x1: mo, yref: "paper", y0: 0, y1: 1, line: { color: "#5b6576", width: 1.5, dash: "dot" } });
    notas.push({ x: mo, yref: "paper", y: 0.92, text: `moda ${mo.toFixed(2)}`, showarrow: false, xanchor: "right", font: { color: "#5b6576" } });
  }
  if (rm != null) {
    lineas.push({ type: "line", x0: rm, x1: rm, yref: "paper", y0: 0, y1: 1, line: { color: "#b5562f", width: 2 } });
    notas.push({ x: rm, yref: "paper", y: 1, text: `${d.resumen.indicador === "envolvente" ? "envolvente" : "moda"} ${rm.toFixed(2)}`, showarrow: false, xanchor: "left", font: { color: "#b5562f" } });
  }
  Plotly.newPlot(div, [
    { type: "bar", x, y: h.oscuro_sin_luna, name: "Sin Luna (con nubes)", marker: { color: "#c3cbd8" } },
    { type: "bar", x, y: h.util, name: "Útiles (despejado)", marker: { color: "#1f66b0" } },
  ], {
    font: PL_FONT, height: alto, barmode: "overlay", bargap: 0, margin: { l: compacto ? 40 : 50, r: 8, t: compacto ? 30 : 10, b: 40 },
    legend: { orientation: "h", x: 0, y: 1.02, yanchor: "bottom", font: { size: compacto ? 9.5 : 12 } },
    xaxis: { title: "mag/arcsec²", range: rangoX }, yaxis: { title: compacto ? "" : "muestras" },
    shapes: lineas, annotations: notas,
  }, PL_CFG);
}

function graficoNoches(div, d, alto = 320) {
  const n = d.noches.filter((x) => x.mediana != null || x.nublado_mediana != null);
  Plotly.newPlot(div, [
    { type: "scatter", mode: "markers", name: "Mediana despejada", x: n.map((x) => x.noche), y: n.map((x) => x.mediana), marker: { color: "#1f66b0", size: 7 } },
    { type: "scatter", mode: "markers", name: "Falco 01–02 h", x: n.map((x) => x.noche), y: n.map((x) => x.falco_01_02), marker: { color: "#2f8a5b", size: 5, symbol: "diamond" } },
    { type: "scatter", mode: "markers", name: "Mediana nublada", x: n.map((x) => x.noche), y: n.map((x) => x.nublado_mediana), marker: { color: "#9aa7bb", size: 5, symbol: "x" } },
  ], {
    font: PL_FONT, height: alto, margin: { l: 55, r: 10, t: 10, b: 40 }, legend: { orientation: "h", y: 1.1 },
    yaxis: { title: "mag/arcsec²", autorange: "reversed" },
  }, PL_CFG);
}

function graficoTass(div, d, alto = 520) {
  const p = d.puntos;
  const porAlt = {};
  p.forEach((q) => { (porAlt[q.alt] = porAlt[q.alt] || []).push(q); });
  const r = [], base = [], th = [], w = [], col = [], txt = [];
  for (const [alt, qs] of Object.entries(porAlt)) {
    const a = Number(alt);
    for (const q of qs) {
      base.push(Math.max(0, 90 - a - 5)); r.push(a >= 89.5 ? 5 : 10); th.push(q.az);
      w.push(a >= 89.5 ? 360 : 360 / qs.length); col.push(q.mag); txt.push(`alt ${a}° az ${q.az}°<br>${q.mag.toFixed(2)} mag/arcsec²`);
    }
  }
  Plotly.newPlot(div, [{
    type: "barpolar", r, base, theta: th, width: w, text: txt, hoverinfo: "text",
    marker: { color: col, colorscale: ESCALA_PLOTLY, cmin: 15, cmax: 21.5, line: { width: 0 },
      colorbar: { title: { text: "mag/arcsec²", side: "right" }, thickness: 12 } },
  }], {
    font: PL_FONT, height: alto, margin: { l: 30, r: 30, t: 30, b: 30 },
    polar: {
      angularaxis: { rotation: 90, direction: "clockwise", tickvals: [0, 90, 180, 270], ticktext: ["N", "E", "S", "O"] },
      radialaxis: { range: [0, 85], tickvals: [0, 30, 60, 80], ticktext: ["90°", "60°", "30°", "10°"], angle: 90 },
    },
  }, PL_CFG);
}
