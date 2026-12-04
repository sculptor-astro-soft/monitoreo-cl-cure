// Tendencias de la luz artificial (VIIRS Black Marble mensual): textos, gráficos y capa del mapa.

const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pctTxt = (x) => (x > 0 ? "+" : "") + String(x).replace(".", ",") + " %";
const mesTxt = (ym) => { const [a, m] = ym.split("-").map(Number); return `${MESES_ES[m - 1]} de ${a}`; };

function fraseTendencia(a, sujeto) {
  if (!a || !a.suficiente) return "";
  const desde = a.desde.slice(0, 4), hasta = a.hasta.slice(0, 4);
  let t;
  if (!a.significativa) t = `${sujeto} no muestra una tendencia clara entre ${desde} y ${hasta} (${pctTxt(a.tendencia_pct_anual)} por año, no significativo).`;
  else t = `${sujeto} ${a.tendencia_pct_anual > 0 ? "creció" : "disminuyó"} en promedio ${pctTxt(Math.abs(a.tendencia_pct_anual)).replace("+", "")} por año entre ${desde} y ${hasta}.`;
  const q = a.quiebre;
  if (q) {
    const acelera = q.despues_pct_anual > q.antes_pct_anual;
    t += ` Desde ${mesTxt(q.fecha)} el ritmo ${acelera ? "se aceleró" : "cambió"}: pasó de ${pctTxt(q.antes_pct_anual)} a ${pctTxt(q.despues_pct_anual)} por año.`;
  }
  return t;
}

// una serie que no llega hasta los últimos ~18 meses no describe el presente (p. ej. mientras se completa la descarga)
function serieAlDia(a) {
  if (!a?.suficiente || !a.hasta) return false;
  const [y, m] = a.hasta.split("-").map(Number);
  const hoy = new Date();
  return (hoy.getFullYear() - y) * 12 + (hoy.getMonth() + 1 - m) <= 18;
}

function textoTendencia(tend) {
  if (!tend || !serieAlDia(tend.cielo)) return "";
  let t = fraseTendencia(tend.cielo, "La luz artificial de la región que llega al cielo de este sitio");
  const l = tend.local;
  if (l?.suficiente) {
    if ((l.nivel_ultimo_anio ?? 0) < 1) t += " En el entorno inmediato (1 km) el satélite no detecta luces artificiales.";
    else t += " " + fraseTendencia(l, "En el entorno inmediato (1 km), la luz");
  }
  return t;
}

function bloqueTendencia(d, compacto = false) {
  const t = textoTendencia(d.tendencia);
  if (!t) return "";
  if (compacto) return `<p class="nota" style="margin:.2rem 0"><b>Cómo cambia la luz (VIIRS mensual, no ve bien los LED):</b> ${t}</p>`;
  const sid = slug(d.meta?.sitio?.nombre || "");
  return `<h2>Cómo cambia la luz</h2><p>${t}</p>
    <p class="nota">Datos satelitales VIIRS Black Marble mensuales (NASA). Gráfico y detalle en la <a href="sitio.html?id=${encodeURIComponent(sid)}">página del sitio</a> y en <a href="tendencias.html">Tendencias</a>.</p>`;
}

// índice 100 = mediana de los primeros 12 meses con dato
function indiceSerie(serie) {
  const base = serie.filter((x) => x.v != null).slice(0, 12).map((x) => x.v).sort((a, b) => a - b);
  const b = base.length ? base[Math.floor(base.length / 2)] : null;
  return { base: b, y: serie.map((x) => (x.v != null && b > 0 ? (100 * x.v) / b : null)) };
}

function mediaMovil(y, n = 12) {
  return y.map((_, i) => {
    const v = y.slice(Math.max(0, i - n + 1), i + 1).filter((x) => x != null).sort((a, b) => a - b);
    return i >= n - 1 && v.length >= n / 2 ? v[Math.floor(v.length / 2)] : null;
  });
}

function decimalMes(ym) { const [a, m] = ym.split("-").map(Number); return a + (m - 0.5) / 12; }

function trazasTendencia(a, serie, nombre, color, indexar = true) {
  const x = serie.map((s) => s.mes + "-15");
  const { base, y } = indexar ? indiceSerie(serie) : { base: 1, y: serie.map((s) => s.v) };
  const tr = [
    { type: "scatter", mode: "markers", name: "mensual", x, y, marker: { size: 4, color, opacity: 0.35 }, hovertemplate: "%{x|%Y-%m}: %{y:.1f}<extra></extra>" },
    { type: "scatter", mode: "lines", name: "mediana de 12 meses", x, y: mediaMovil(y), line: { color, width: 2 } },
  ];
  const q = a?.quiebre;
  if (q && base) {  // recta quebrada ajustada sobre log10
    const ts = serie.map((s) => decimalMes(s.mes));
    const [c0, c1, c2] = q.ajuste;
    const yq = ts.map((t) => Math.pow(10, c0 + c1 * (t - q.t_medio) + c2 * Math.max(0, t - q.t)) - 0.1);
    const esc = indexar ? 100 / base : 1;
    tr.push({ type: "scatter", mode: "lines", name: "ajuste con cambio de ritmo", x, y: yq.map((v) => v * esc), line: { color: "#222", width: 1.5, dash: "dash" } });
  }
  return tr;
}

function graficoTendencia(div, a, serie, nombre, color = "#c2410c", alto = 320) {
  const tr = trazasTendencia(a, serie, nombre, color);
  const q = a?.quiebre;
  Plotly.newPlot(div, tr, {
    font: PL_FONT, height: alto, margin: { l: 55, r: 10, t: 10, b: 40 }, legend: { orientation: "h", y: 1.14 },
    yaxis: { title: `índice (${serie.find((s) => s.v != null)?.mes.slice(0, 4) ?? ""} = 100)`, rangemode: "tozero" },
    shapes: q ? [{ type: "line", x0: q.fecha + "-01", x1: q.fecha + "-01", yref: "paper", y0: 0, y1: 1, line: { color: "#888", dash: "dot", width: 1 } }] : [],
  }, PL_CFG);
}

// color de la paleta de tendencias (% por año), igual que el mapa por píxel
const PAL_TEND = [[-10, [33, 102, 172]], [-5, [103, 169, 207]], [-1.5, [209, 229, 240]], [0, [247, 247, 247]],
  [1.5, [253, 219, 199]], [5, [239, 138, 98]], [10, [178, 24, 43]], [20, [103, 0, 31]]];
function colorTendencia(x) {
  x = Math.max(PAL_TEND[0][0], Math.min(PAL_TEND[PAL_TEND.length - 1][0], x));
  for (let i = 1; i < PAL_TEND.length; i++) {
    const [v0, c0] = PAL_TEND[i - 1], [v1, c1] = PAL_TEND[i];
    if (x <= v1) { const f = (x - v0) / (v1 - v0); return `rgb(${c0.map((c, k) => Math.round(c + f * (c1[k] - c))).join(",")})`; }
  }
  return "rgb(103,0,31)";
}

// capa del mapa principal: círculos por localidad (legibles a cualquier zoom) + tendencia por píxel (al acercarse)
async function capaTendencias(mapa, info, control) {
  if (!info?.capas) return;
  if (!mapa.getPane("tendencia")) mapa.createPane("tendencia").style.zIndex = 345;
  const g = L.layerGroup();
  for (const k of ["pais", "zona"]) {
    const c = info.capas[k]; if (!c) continue;
    const [o, s, e, n] = c.limites;
    L.imageOverlay(`${CONFIG.datos}/${c.url}`, [[s, o], [n, e]], { pane: "tendencia", opacity: 0.9, className: "pixelado" }).addTo(g);
  }
  let det = null;
  try { det = await cargarJSON(`${CONFIG.datos}/tendencias/indice.json`); } catch (_) {}
  const alDia = det && serieAlDia(det.uruguay);
  if (det && alDia) {
    const maxNivel = Math.max(...det.localidades.filter((l) => l.suficiente).map((l) => l.nivel_ultimo_anio || 0), 1);
    for (const l of det.localidades.filter((x) => x.suficiente && x.tendencia_pct_anual != null)) {
      const r = 5 + 17 * Math.sqrt((l.nivel_ultimo_anio || 0) / maxNivel);
      L.circleMarker([l.lat, l.lon], { pane: "tendencia", radius: r, weight: 1.5, color: "#333", opacity: l.significativa ? 0.9 : 0.4,
        fillColor: colorTendencia(l.tendencia_pct_anual), fillOpacity: l.significativa ? 0.9 : 0.35 })
        .bindTooltip(`${esc(l.nombre)}: ${pctTxt(l.tendencia_pct_anual)}/año${l.significativa ? "" : " (no signif.)"}`)
        .bindPopup(`<b>${esc(l.nombre)}</b> <span class="nota">${esc(l.departamento || "")}</span><br>
          ${fraseTendencia(l, "La luz artificial")}<br><a href="tendencias.html">Ver gráfico en Tendencias</a>`)
        .addTo(g);
    }
  }
  control.addOverlay(g, `Tendencia de la luz ${info.desde.slice(0, 4)}–${info.hasta.slice(0, 4)} (VIIRS mensual)`);
  panelLeyendas(mapa).ligar(g, "tendencia", `<b>Cambio de la luz artificial</b>
      <div style="height:10px;border-radius:3px;margin-top:.3rem;background:linear-gradient(90deg,#2166ac,#67a9cf,#d1e5f0,#f7f7f7,#fddbc7,#ef8a62,#b2182b,#67001f)"></div>
      <div style="display:flex;justify-content:space-between;font-size:.72rem"><span>−10</span><span>0</span><span>+10</span><span>+20</span></div>
      <div style="font-size:.72rem;color:#5b6576">% por año. Círculos: localidades (tamaño según su luz; tenues: no significativo).
      Al acercarse, la tendencia de cada píxel iluminado.
      ${alDia ? "" : "<b>La serie mensual todavía está incompleta.</b> "}<a href="tendencias.html">Ver localidades</a></div>`, 30);
}
