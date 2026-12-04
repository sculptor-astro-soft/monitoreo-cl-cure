// Capas del mapa principal: VIIRS anual propio, límites departamentales y capas GIS del proyecto.
const COLOR_ZONA = { maxima: "#08122e", alta: "#1f66b0", moderada: "#5cc39a", menor: "#f7a83b", reserva: "#7a3fa0" };

function capaViirs(mapa, info, control) {
  if (!info || !info.anios?.length) return null;
  const [o, s, e, n] = info.limites;
  const limites = [[s, o], [n, e]];
  let anio = info.anios[info.anios.length - 1];
  if (!mapa.getPane("viirs")) mapa.createPane("viirs").style.zIndex = 350;  // debajo de los sitios
  const capa = L.imageOverlay(`${CONFIG.datos}/viirs/${anio}.png`, limites, { opacity: 0.85, pane: "viirs", attribution: "NASA Black Marble VNP46A4" });
  control.addOverlay(capa, "VIIRS Black Marble anual (luz artificial)");
  const html = `<b>VIIRS Black Marble</b>
      <div style="display:flex;gap:6px;align-items:center;margin:.3rem 0">
        <select class="viirs-anio" style="width:auto;padding:.1rem .3rem">${info.anios.map((a) => `<option>${a}</option>`).join("")}</select>
        <input class="viirs-op" type="range" min="0" max="100" value="85" style="width:90px;padding:0" title="opacidad">
      </div>
      <div style="height:10px;border-radius:3px;background:linear-gradient(90deg,#000004,#420a68,#932667,#dd513a,#fca50a,#fcffa4,#fff)"></div>
      <div style="display:flex;justify-content:space-between;font-size:.72rem"><span>0.5</span><span>5</span><span>50</span><span>150</span></div>
      <div style="font-size:.72rem;color:#5b6576">nW·cm⁻²·sr⁻¹ (escala logarítmica)</div>`;
  panelLeyendas(mapa).ligar(capa, "viirs", html, 10, (sec) => {
    const sel = sec.querySelector(".viirs-anio"); sel.value = anio;
    sel.onchange = (ev) => { anio = ev.target.value; capa.setUrl(`${CONFIG.datos}/viirs/${anio}.png`); };
    sec.querySelector(".viirs-op").oninput = (ev) => capa.setOpacity(ev.target.value / 100);
  });
  return capa;
}

async function capaDepartamentos(control) {
  try {
    const geo = await cargarJSON("assets/uruguay.geojson");
    const capa = L.geoJSON({ type: "FeatureCollection", features: geo.features.filter((f) => f.properties.tipo === "departamento") }, {
      style: { color: "#7a7466", weight: 1, fill: false, dashArray: "4 3" },
      onEachFeature: (f, l) => l.bindTooltip(f.properties.nombre, { sticky: true }),
    });
    control.addOverlay(capa, "Límites departamentales");
    return capa;
  } catch (_) { return null; }
}

async function capasGIS(mapa, lista, control) {
  for (const c of lista || []) {
    try {
      const geo = await cargarJSON(`${CONFIG.datos}/${c.url}`);
      const campos = c.campos || [];
      const popup = (f) => {
        const p = f.properties || {};
        const filas = (campos.length ? campos : Object.keys(p).slice(0, 8)).map((k) => `<tr><td>${esc(k)}</td><td>${esc(p[k])}</td></tr>`).join("");
        return `<b>${esc(c.nombre)}</b><table style="font-size:.8rem">${filas}</table>`;
      };
      let capa;
      if (c.rol === "luminarias") {
        capa = L.geoJSON(geo, {
          pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 3, color: "#f0b400", weight: 1, fillColor: "#ffd34d", fillOpacity: 0.9 }),
          onEachFeature: (f, l) => l.bindPopup(popup(f)),
        });
      } else if (c.rol === "zonificacion") {
        const campo = c.campo_zona || "zona";
        capa = L.geoJSON(geo, {
          style: (f) => ({ color: COLOR_ZONA[f.properties?.[campo]] || "#888", weight: 1, fillOpacity: 0.25 }),
          onEachFeature: (f, l) => l.bindPopup(popup(f)),
        });
      } else {
        capa = L.geoJSON(geo, { style: { color: "#555", weight: 1, fillOpacity: 0.15 }, onEachFeature: (f, l) => l.bindPopup(popup(f)) });
      }
      control.addOverlay(capa, c.nombre);
      if (c.visible) capa.addTo(mapa);
    } catch (e) { console.warn("capa GIS", c.nombre, e); }
  }
}

// ---------- Íconos de sitio según los tipos de fotómetro con datos (dibujos propios, genéricos)
const GLIFO = {
  // fotómetro autónomo en housing: tubo con abrazaderas y ventana arriba
  autonomo: (c) => `<rect x="8" y="5.5" width="8" height="15" rx="1.6" fill="${c}"/>
    <ellipse cx="12" cy="5.6" rx="4" ry="1.5" fill="none" stroke="${c}" stroke-width="1.2"/>
    <rect x="7.2" y="10" width="9.6" height="1.4" rx=".5" fill="currentColor" opacity=".55"/>
    <rect x="7.2" y="13" width="9.6" height="1.4" rx=".5" fill="currentColor" opacity=".55"/>
    <path d="M12 3.6V1.2M9.6 4L8.6 2M14.4 4l1-2" stroke="${c}" stroke-width="1" stroke-linecap="round"/>`,
  // fotómetro de mano: cuerpo con display
  manual: (c) => `<rect x="6.5" y="3" width="11" height="18" rx="2" fill="${c}"/>
    <rect x="8.3" y="7.5" width="7.4" height="4" rx=".6" fill="currentColor" opacity=".6"/>
    <circle cx="12" cy="4.9" r="1.1" fill="currentColor" opacity=".6"/>
    <circle cx="12" cy="16.2" r="1.4" fill="currentColor" opacity=".45"/>`,
  // barredor de cúpula TASS: semiesfera con brazo y sensor
  tass: (c) => `<path d="M3.5 18.5a8.5 8.5 0 0 1 17 0z" fill="none" stroke="${c}" stroke-width="1.4"/>
    <path d="M12 18.5L17 11" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>
    <circle cx="17.4" cy="10.4" r="1.9" fill="${c}"/>
    <rect x="3" y="18.5" width="18" height="2.4" rx=".8" fill="${c}"/>`,
  // autónomo con conexión en tiempo real
  wifi: (c) => `<rect x="9" y="9" width="6" height="12" rx="1.3" fill="${c}"/>
    <path d="M6.5 7.2a7.5 7.5 0 0 1 11 0M8.6 9.2a4.5 4.5 0 0 1 6.8 0" fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>`,
};
const NOMBRE_CLASE = { autonomo: "fotómetro autónomo", manual: "fotómetro de mano", tass: "barrido de cúpula TASS", wifi: "fotómetro en tiempo real" };

function glifoSVG(clase, color = "#fff", tam = 18) {
  return `<svg viewBox="0 0 24 24" width="${tam}" height="${tam}" style="display:block;color:${color === "#fff" ? "#08122e" : "#fff"}">${(GLIFO[clase] || GLIFO.autonomo)(color)}</svg>`;
}

function iconoSitio(clases, mpsas) {
  const fondo = colorMpsas(mpsas);
  // contraste: glifo claro sobre fondos oscuros, oscuro sobre claros
  const claro = mpsas == null || mpsas < 20.6;
  const c = claro ? "#1c2433" : "#fff";
  const lista = (clases && clases.length ? clases : ["autonomo"]).slice(0, 3);
  const ancho = 12 + lista.length * 26;
  return L.divIcon({
    className: "icono-sitio",
    html: `<div style="display:flex;gap:2px;align-items:center;justify-content:center;height:36px;width:${ancho}px;background:${mpsas == null ? "#cfd5de" : fondo};
      border:2px solid #fff;border-radius:19px;box-shadow:0 1px 4px rgba(0,0,0,.45)">${lista.map((k) => glifoSVG(k, c, 27)).join("")}</div>`,
    iconSize: [ancho, 36], iconAnchor: [ancho / 2, 18], popupAnchor: [0, -17],
  });
}

// ---------- Modelo combinado (VIIRS × dispersión, calibrado con los fotómetros)
const LEYENDA_MODELO = {
  brillo: { titulo: "Brillo del cielo modelado", html: `<div style="height:10px;border-radius:3px;background:linear-gradient(90deg,#08122e,#123a7a,#1f66b0,#2ea0c6,#5cc39a,#a6d96a,#f2e35c,#f7a83b,#f46d43)"></div>
      <div style="display:flex;justify-content:space-between;font-size:.72rem"><span>22.0</span><span>21.0</span><span>20.0</span><span>19.0</span><span>18</span></div>
      <div style="font-size:.72rem;color:#5b6576">mag/arcsec² (más alto = más oscuro)</div>` },
  bortle: { titulo: "Clase de Bortle (modelo)", html: [["1", "#0d0d0d"], ["2", "#3c3c3c"], ["3", "#1d3fe0"], ["4", "#2fc83a"], ["4.5", "#f0e83a"], ["5", "#ff9a1f"], ["6–7", "#e8262a"], ["8–9", "#fff"]]
      .map(([c, col]) => `<span style="display:inline-flex;align-items:center;gap:3px;margin-right:6px;font-size:.75rem"><i style="width:12px;height:12px;background:${col};border:1px solid #999;display:inline-block"></i>${c}</span>`).join("") },
  ordenanza: { titulo: "Calidad según la ordenanza de Rocha (modelo)", html: [["Excelente", "#08122e", "≥ 21"], ["Muy buena", "#1f66b0", "20–21"], ["Buena", "#5cc39a", "19–20"], ["Regular", "#f7a83b", "< 19"]]
      .map(([c, col, r]) => `<div style="display:flex;align-items:center;gap:5px;font-size:.75rem"><i style="width:12px;height:12px;background:${col};display:inline-block"></i>${c} <span style="color:#5b6576">(${r})</span></div>`).join("") },
};

function capasModelo(mapa, info, control) {
  if (!info || !info.limites) return;
  const [o, s, e, n] = info.limites;
  if (!mapa.getPane("modelo")) mapa.createPane("modelo").style.zIndex = 340;
  const nota = `<div style="font-size:.7rem;color:#5b6576;margin-top:.3rem">VIIRS ${info.anio_viirs} propagado con la ley de Walker (d<sup>−${info.parametros.alfa}</sup>) y calibrado con ${info.estaciones_calibracion} fotómetro${info.estaciones_calibracion === 1 ? "" : "s"}. Orientativo lejos de los puntos de medición. <a href="fundamentos.html#modelo">Método</a></div>`;
  for (const [clave, archivo] of [["brillo", "brillo"], ["bortle", "bortle"], ["ordenanza", "ordenanza_rocha"]]) {
    const capa = L.imageOverlay(`${CONFIG.datos}/modelo/${archivo}.png`, [[s, o], [n, e]], { opacity: 0.8, pane: "modelo" });
    control.addOverlay(capa, LEYENDA_MODELO[clave].titulo);
    const anios = clave === "bortle" ? (info.cambios?.anios_modelo || []) : [];
    const selector = anios.length > 1 ? `<div style="margin:.3rem 0">Año VIIRS <select class="anio-bortle" style="width:auto;padding:.1rem .3rem">
        ${anios.map((a) => `<option ${a === info.anio_viirs ? "selected" : ""}>${a}</option>`).join("")}</select>
        <span style="font-size:.7rem;color:#5b6576">(misma calibración en todos los años)</span></div>` : "";
    panelLeyendas(mapa).ligar(capa, "modelo-" + clave, `<b>${LEYENDA_MODELO[clave].titulo}</b>${selector}<div style="margin-top:.3rem">${LEYENDA_MODELO[clave].html}</div>${nota}`, 20, (sec) => {
      const sel = sec.querySelector(".anio-bortle");
      if (sel) sel.onchange = (ev) => capa.setUrl(`${CONFIG.datos}/modelo/${+ev.target.value === info.anio_viirs ? "bortle" : "bortle_" + ev.target.value}.png`);
    });
  }
}

// ---------- ¿De dónde viene la luz? (aportes al brillo artificial de un sitio)
function barrasAportes(lista, color = "#6a51a3") {
  return `<table class="aportes">${lista.map((x) => `<tr><td>${esc(x.nombre)}</td>
    <td style="width:55%"><div style="background:${x.nombre === "otras fuentes" ? "#c9c3d9" : color};height:.8rem;border-radius:2px;width:${Math.max(1, x.porcentaje)}%"></div></td>
    <td class="num" style="white-space:nowrap">${String(x.porcentaje).replace(".", ",")} %</td></tr>`).join("")}</table>`;
}

function textoAportes(d) {
  const a = d.modelo?.aportes;
  if (!a) return "";
  const loc = a.por_localidad.filter((x) => !/^zona rural|^mar o|^otras/.test(x.nombre));
  const rural = a.por_localidad.filter((x) => /^zona rural/.test(x.nombre)).reduce((t, x) => t + x.porcentaje, 0);
  let t = `La mitad del brillo artificial de este cielo se origina a menos de ${String(a.radio_50_km).replace(".", ",")} km y el 90 % a menos de ${Math.round(a.radio_90_km)} km.`;
  if (loc.length) t += ` La principal fuente identificable es ${esc(loc[0].nombre)} (${String(loc[0].porcentaje).replace(".", ",")} %)` +
    (loc[1] ? `, seguida de ${esc(loc[1].nombre)} (${String(loc[1].porcentaje).replace(".", ",")} %)` : "") + ".";
  if (rural >= 30) t += ` Una parte importante (${Math.round(rural)} %) viene de luces dispersas en la zona rural: viviendas, establecimientos y rutas.`;
  return t;
}

function bloqueAportes(d, conMapa = true) {
  const m = d.modelo;
  if (!m?.aportes) return "";
  const medido = d.resumen?.mpsas;
  if (!conMapa) {  // versión compacta para el informe impreso
    return `<h2>¿De dónde viene la luz?</h2><p class="nota" style="margin:.2rem 0">${textoAportes(d)}</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;align-items:start;font-size:.78rem;gap:1rem">${barrasAportes(m.aportes.por_localidad.slice(0, 6))}${barrasAportes(m.aportes.por_departamento.slice(0, 4), "#9e8cc8")}</div>
      <p class="nota" style="margin:.2rem 0">Modelo VIIRS ${m.anio_viirs} × dispersión atmosférica (Bará et al. 2021) calibrado con los fotómetros de la red;
      valor modelado aquí ${fmt(m.valor_modelo)} mag/arcsec². Atribuye sólo el brillo artificial.</p>`;
  }
  return `<h2>¿De dónde viene la luz?</h2>
    <p>${textoAportes(d)}</p>
    <div class="dos">
      <div><h3>Por localidad</h3>${barrasAportes(m.aportes.por_localidad)}</div>
      <div><h3>Por departamento</h3>${barrasAportes(m.aportes.por_departamento, "#9e8cc8")}
        ${conMapa && m.mapa_aportes ? `<div id="mapa-aportes" style="height:260px;margin-top:.6rem;border-radius:6px"></div>
        <p class="nota">Mapa de inmisiones: cuánto aporta cada km² al brillo artificial del sitio (más oscuro = más aporte), dentro de ${m.mapa_aportes.radio_km} km.</p>` : ""}</div>
    </div>
    <p class="nota">Estimación con el modelo combinado: emisión VIIRS ${m.anio_viirs} propagada con una ley de dispersión atmosférica
      (Bará et al. 2021), calibrada con los fotómetros de la red. Valor modelado en este punto: ${fmt(m.valor_modelo)} mag/arcsec²${medido != null ? ` (medido: ${fmt(medido)})` : ""}.
      Atribuye el brillo artificial, no el natural; las luces menores que el umbral de detección de VIIRS no se ven.</p>`;
}

function mapaAportes(div, d) {
  const ma = d.modelo?.mapa_aportes;
  if (!ma || !document.getElementById(div)) return;
  const st = d.meta?.sitio || d.sitio || {};
  const la = Number(st.lat), lo = Number(st.lon);
  const mapa = L.map(div, { scrollWheelZoom: false });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 14 }).addTo(mapa);
  const [o, s, e, n] = ma.limites;
  L.imageOverlay(`${CONFIG.datos}/${ma.url}`, [[s, o], [n, e]], { opacity: 0.85 }).addTo(mapa);
  L.circleMarker([la, lo], { radius: 6, color: "#fff", weight: 2, fillColor: "#f5c400", fillOpacity: 1 }).addTo(mapa).bindTooltip(st.nombre || "");
  L.circle([la, lo], { radius: d.modelo.aportes.radio_50_km * 1000, color: "#3f007d", weight: 1, fill: false, dashArray: "3 3" }).addTo(mapa).bindTooltip("50 % del aporte");
  L.circle([la, lo], { radius: d.modelo.aportes.radio_90_km * 1000, color: "#3f007d", weight: 1, fill: false }).addTo(mapa).bindTooltip("90 % del aporte");
  mapa.fitBounds([[s, o], [n, e]]);
}

// ---------- Cambios de la luz detectados año a año (VIIRS anual) y su efecto modelado
async function capaCambios(mapa, info, control) {
  const c = info?.cambios;
  if (!c?.anios_evaluados?.length) return;
  let datos; try { datos = await cargarJSON(`${CONFIG.datos}/cambios/indice.json`); } catch (_) { return; }
  const [o, s, e, n] = c.limites;
  if (!mapa.getPane("cambios")) mapa.createPane("cambios").style.zIndex = 355;
  let anio = c.anios_evaluados[c.anios_evaluados.length - 1];
  const g = L.layerGroup();
  const img = L.imageOverlay(`${CONFIG.datos}/cambios/${anio}.png`, [[s, o], [n, e]], { pane: "cambios", opacity: 0.75 }).addTo(g);
  const marcas = L.layerGroup().addTo(g);
  const dibujar = () => {
    marcas.clearLayers();
    for (const ev of datos.eventos.filter((x) => x.anio === anio)) {
      const sube = ev.delta_emision > 0;
      L.circleMarker([ev.lat, ev.lon], { pane: "cambios", radius: Math.min(16, 4 + Math.sqrt(Math.abs(ev.delta_emision)) / 1.5),
        color: "#fff", weight: 1.5, fillColor: sube ? "#c81e2d" : "#2364be", fillOpacity: ev.estado === "no confirmado" ? 0.35 : 0.9 })
        .bindPopup(popupCambio(ev)).addTo(marcas);
    }
  };
  dibujar();
  control.addOverlay(g, "Cambios de la luz por año (VIIRS)");
  panelLeyendas(mapa).ligar(g, "cambios", `<b>Cambios de la luz</b>
    <div style="margin:.3rem 0">Año <select class="anio-cambios" style="width:auto;padding:.1rem .3rem">${c.anios_evaluados.map((a) => `<option ${a === anio ? "selected" : ""}>${a}</option>`).join("")}</select>
      <span style="font-size:.7rem;color:#5b6576">frente a la mediana de los 3 años previos</span></div>
    <div class="chips"><span><i style="background:#c81e2d"></i>fuente que aumentó</span><span><i style="background:#2364be"></i>fuente que disminuyó</span></div>
    <div style="font-size:.72rem;color:#5b6576;margin-top:.2rem">Manchas: zonas donde el brillo modelado cambió ≥ 0,1 mag y de clase de Bortle (rojo: más claro, azul: más oscuro).
      Círculos tenues: no confirmado al año siguiente. VIIRS casi no ve los LED blancos. <a href="tendencias.html#cambios">Tabla</a> · <a href="fundamentos.html#cambios">Método</a></div>`, 25, (sec) => {
    sec.querySelector(".anio-cambios").onchange = (ev) => { anio = +ev.target.value; img.setUrl(`${CONFIG.datos}/cambios/${anio}.png`); dibujar(); };
  });
}

function popupCambio(ev) {
  const tr = (l) => l.length ? l.map((t) => `${esc(t.de_a)} (${String(t.km2).replace(".", ",")} km²)`).join(", ") : "—";
  return `<b>${ev.sentido === "aumentó" ? "Aumentó" : "Disminuyó"} la luz — ${ev.anio}</b> <span class="nota">(${esc(ev.estado)})</span><br>
    ${esc(ev.departamento)}, a ${String(ev.distancia_km).replace(".", ",")} km de ${esc(ev.localidad)}<br>
    Emisión: ${ev.delta_emision > 0 ? "+" : "−"}${Math.abs(ev.delta_emision)} nW·cm⁻²·sr⁻¹ ${ev.delta_pct == null ? "(fuente nueva)" : `(${ev.delta_pct > 0 ? "+" : ""}${ev.delta_pct} %)`}<br>
    Área con cambio ≥ 0,1 mag: ${String(ev.impacto_km2).replace(".", ",")} km²<br>
    Bortle: ${tr(ev.transiciones_bortle)}<br>
    ${ev.transiciones_ordenanza?.length ? `Ordenanza de Rocha: ${tr(ev.transiciones_ordenanza)}<br>` : ""}
    ${ev.sitios?.length ? `Sitios: ${ev.sitios.map((x) => `${esc(x.nombre)} ${x.delta_mag > 0 ? "+" : ""}${x.delta_mag} mag`).join(", ")}<br>` : ""}
    <span class="nota">Detectado por satélite y modelado; verificar en el terreno.</span>`;
}
