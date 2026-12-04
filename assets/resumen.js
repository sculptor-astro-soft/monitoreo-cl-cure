// Texto del resumen "en pocas palabras" del informe: condición del cielo según la clase de Bortle
// y comportamiento mes a mes del valor representativo.
const CONDICION_BORTLE = {
  "1": "excepcionalmente oscuro, prácticamente sin alteración por luz artificial",
  "2": "muy oscuro, con una alteración mínima por luz artificial",
  "3": "oscuro, propio de un entorno rural, con leve influencia de luz artificial",
  "4": "moderadamente oscuro, de transición entre rural y suburbano, con influencia apreciable de luz artificial",
  "4.5": "poco oscuro, de transición suburbana, con influencia notoria de luz artificial",
  "5": "claro, propio de un entorno suburbano, con una alteración importante por luz artificial",
  "6–7": "brillante, propio de zonas suburbanas a urbanas, con una alteración fuerte por luz artificial",
  "8–9": "muy brillante, propio de zonas urbanas, dominado por la luz artificial",
};

function _tendencia(mensual) {
  const m = mensual.filter((x) => (x.valor ?? x.envolvente ?? x.moda) != null);
  if (m.length < 2) return { tipo: "corto" };
  const y = m.map((x) => x.valor ?? x.envolvente ?? x.moda);
  const x = m.map((_, i) => i);
  const n = y.length, mx = (n - 1) / 2, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  const pend = sxy / sxx, r = syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
  const rango = Math.max(...y) - Math.min(...y);
  const ini = m[0], fin = m[n - 1];
  if (rango <= 0.15) return { tipo: "estable", rango, n };
  if (n >= 3 && Math.abs(r) >= 0.8 && Math.abs(pend * (n - 1)) >= 0.15)
    return { tipo: pend > 0 ? "oscurece" : "aclara", ini, fin, yi: y[0], yf: y[n - 1], n };
  return { tipo: "variable", rango, n };
}

function _mes(m) {
  const [a, mm] = m.split("-");
  return ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"][Number(mm) - 1] + " de " + a;
}

function textoResumen(d) {
  const r = d.resumen || {}, p = d.periodo || {};
  const clase = r.bortle?.clase;
  const cond = CONDICION_BORTLE[clase] || "de oscuridad no determinada";
  let t = `Entre el ${fecha(p.desde_utc)} y el ${fecha(p.hasta_utc)}, el cielo nocturno de este lugar fue <b>${cond}</b>. ` +
    `En noches despejadas y sin Luna, su brillo típico fue de ${fmt(r.mpsas)} mag/arcsec²` +
    (clase ? `, que corresponde a la clase ${clase} de la escala de Bortle (${esc((r.bortle.descripcion || "").toLowerCase())}).` : ".");
  t += textoDistanciaBortle(d);
  t += textoOrdenanza(d);
  const tnd = _tendencia(d.mensual || []);
  if (tnd.tipo === "corto") t += " El registro abarca menos de dos meses con datos suficientes, por lo que no permite evaluar su evolución.";
  else if (tnd.tipo === "estable") t += ` A lo largo de los ${tnd.n} meses medidos el brillo del cielo se mantuvo estable, con variaciones normales de hasta ${fmt(tnd.rango)} mag/arcsec² entre un mes y otro.`;
  else if (tnd.tipo === "variable") t += ` Entre los ${tnd.n} meses medidos hubo variaciones de hasta ${fmt(tnd.rango)} mag/arcsec², sin una tendencia definida; son habituales por la estación del año, la posición de la Vía Láctea y las condiciones atmosféricas.`;
  else {
    const dir = tnd.tipo === "oscurece" ? "más oscuro" : "más brillante";
    t += ` El cielo se fue haciendo progresivamente <b>${dir}</b>, de ${fmt(tnd.yi)} en ${_mes(tnd.ini.mes)} a ${fmt(tnd.yf)} mag/arcsec² en ${_mes(tnd.fin.mes)}.` +
      " En un registro de pocos meses esto puede deberse a efectos estacionales (duración de la noche, posición de la Vía Láctea, actividad turística) más que a un cambio permanente en la iluminación; se confirmará con las próximas campañas.";
  }
  return t;
}

// ---------- Escala continua de Bortle (barra vertical con el valor del sitio)
const COLOR_BORTLE = { "1": "#0d0d0d", "2": "#3c3c3c", "3": "#1d3fe0", "4": "#2fc83a", "4.5": "#f0e83a",
  "5": "#ff9a1f", "6–7": "#e8262a", "8–9": "#ffffff" };
const INCERTIDUMBRE_SQM = 0.10;  // mag/arcsec², exactitud típica de un SQM de Unihedron

function _clasesOrdenadas(d) {
  // de más oscura a más brillante: [{clase, desc, inf (límite inferior), sup}]
  const filas = (d.criterio?.bortle?.clases || []).slice().sort((a, b) => b[0] - a[0]);
  return filas.map((f, i) => ({ clase: String(f[1]), desc: f[2], inf: f[0], sup: i === 0 ? Infinity : filas[i - 1][0] }));
}

function textoDistanciaBortle(d) {
  // sólo se menciona la clase vecina si el valor está muy cerca de su límite
  const v = d.resumen?.mpsas, cl = _clasesOrdenadas(d);
  const i = cl.findIndex((c) => v >= c.inf && v < c.sup);
  if (v == null || i < 0) return "";
  const c = cl[i];
  if (i > 0 && c.sup - v < INCERTIDUMBRE_SQM) return ` Se encuentra próximo al límite con la clase ${cl[i - 1].clase}.`;
  if (i < cl.length - 1 && v - c.inf < INCERTIDUMBRE_SQM) return ` Se encuentra próximo al límite con la clase ${cl[i + 1].clase}.`;
  return "";
}

function barraBortle(d, alto = 360) {
  const v = d.resumen?.mpsas, moda = d.resumen?.moda;
  const cl = _clasesOrdenadas(d);
  if (!cl.length) return "";
  // Cada clase ocupa el mismo alto (si no, las clases oscuras, que son angostas en magnitud, no se distinguen);
  // dentro de cada clase la escala es lineal en mag/arcsec².
  const top = 22.2, bot = 17.6, x = 58, w = 30, y0 = 14, h = alto - 28, banda = h / cl.length;
  const Y = (m) => {
    m = Math.min(top, Math.max(bot, m));
    const i = cl.findIndex((c) => m >= c.inf && m < c.sup);
    const c = cl[i < 0 ? 0 : i], sup = Math.min(c.sup, top), inf = Math.max(c.inf, bot);
    return y0 + (i < 0 ? 0 : i) * banda + ((sup - m) / (sup - inf)) * banda;
  };
  let svg = "";
  for (const c of cl) {
    const ya = Y(Math.min(c.sup, top)), yb = Y(Math.max(c.inf, bot));
    if (yb <= ya) continue;
    svg += `<rect x="${x}" y="${ya}" width="${w}" height="${yb - ya}" fill="${COLOR_BORTLE[c.clase] || "#ccc"}" stroke="#555" stroke-width=".6"/>`;
    svg += `<text x="${x + w + 6}" y="${(ya + yb) / 2 + 3.5}" font-size="10.5" fill="#1c2433">${c.clase}</text>`;
    if (c.inf > bot) svg += `<text x="${x - 5}" y="${yb + 3.5}" font-size="9.5" fill="#5b6576" text-anchor="end">${c.inf.toFixed(2)}</text>`;
  }
  svg += `<text x="${x + w + 6}" y="9" font-size="9.5" fill="#5b6576">Bortle</text><text x="${x - 5}" y="9" font-size="9.5" fill="#5b6576" text-anchor="end">mpsas</text>`;
  if (moda != null && Math.abs(moda - v) > 0.02) {
    const ym = Y(moda);
    svg += `<path d="M${x - 2},${ym}h${w + 4}" stroke="#fff" stroke-width="3"/><path d="M${x - 2},${ym}h${w + 4}" stroke="#7a3fa0" stroke-width="1.4" stroke-dasharray="3 2"/>`;
  }
  if (v != null) {
    const yv = Y(v);
    svg += `<rect x="${x - 3}" y="${Y(v + INCERTIDUMBRE_SQM)}" width="${w + 6}" height="${Y(v - INCERTIDUMBRE_SQM) - Y(v + INCERTIDUMBRE_SQM)}" fill="none" stroke="#c0262d" stroke-width="1" stroke-dasharray="2 2"/>`;
    svg += `<path d="M${x - 4},${yv}h${w + 8}" stroke="#fff" stroke-width="4"/><path d="M${x - 4},${yv}h${w + 8}" stroke="#c0262d" stroke-width="2.2"/>`;
    svg += `<path d="M${x + w + 22},${yv}l12,-7v14z" fill="#c0262d"/>`;
    svg += `<text x="${x + w + 37}" y="${yv + 4}" font-size="12" font-weight="700" fill="#c0262d">${v.toFixed(2)}</text>`;
  }
  return `<svg viewBox="0 0 160 ${alto}" width="160" height="${alto}" xmlns="http://www.w3.org/2000/svg" font-family="Source Sans 3, Segoe UI, sans-serif">${svg}</svg>
    <p class="nota" style="margin:.2rem 0 0;font-size:.72rem;line-height:1.3">Línea roja: este sitio; recuadro: ±${INCERTIDUMBRE_SQM.toFixed(1)} mag (exactitud del SQM)${moda != null ? "; línea violeta: moda" : ""}. Todas las clases tienen el mismo alto; dentro de cada una la escala es lineal.</p>`;
}

// ---------- Ordenanza de Rocha (2026)
const NOMBRE_ZONA = { maxima: "protección máxima", alta: "protección alta", moderada: "protección moderada", menor: "protección menor",
  reserva: "reserva de cielo oscuro" };
function textoOrdenanza(d) {
  const o = d.ordenanza;
  if (!o || !o.aplica) return "";
  let t = ` Según la ordenanza departamental de protección del cielo oscuro, corresponde a un cielo de calidad <b>${esc(o.calidad)}</b> (${esc(o.rango)}).`;
  if (o.zona) t += ` El sitio está en una zona de ${NOMBRE_ZONA[o.zona] || esc(o.zona)}, cuyo objetivo es una calidad ${esc(o.objetivo)} (${esc(o.objetivo_rango)}): ` +
    (o.cumple ? "la medición cumple ese objetivo." : "la medición <b>no alcanza</b> ese objetivo.");
  return t;
}

// ---------- Sello de lacre
function selloLacre(d) {
  const l = d.lacre;
  if (!l) return "";
  if (!l.verificado) return `<br><span style="color:#b3261e;font-weight:700">⚠ Lacre no verificado: secuencia alterada</span>`;
  return `<br><span style="color:#1f5e3e;font-weight:600">🔒 Lacrada el ${esc(String(l.fecha_utc).slice(0, 10))}</span>` +
    `<br><span style="font-size:.7rem">SHA-256 ${esc(String(l.sha256_archivo).slice(0, 16))}…</span>`;
}

function textoResumenManual(d) {
  const r = d.resumen || {}, clase = r.bortle?.clase;
  const cond = CONDICION_BORTLE[clase] || "de oscuridad no determinada";
  let t = `El ${esc(String(d.momento_local).slice(0, 10))} el cielo nocturno de este lugar fue <b>${cond}</b>, con un brillo de ${fmt(r.mpsas)} mag/arcsec²` +
    (clase ? `, que corresponde a la clase ${clase} de la escala de Bortle (${esc((r.bortle.descripcion || "").toLowerCase())}).` : ".");
  t += textoDistanciaBortle(d) + textoOrdenanza(d);
  if (!r.valida) t += " Las condiciones de la medición no fueron las ideales (ver control de calidad), por lo que el valor debe tomarse con cautela.";
  return t;
}
