// Utilidades compartidas por todas las páginas
const CONFIG = {
  repo: "sculptor-astro-soft/monitoreo-sqm-cure",
  rama: "main",
  datos: "data",
};

function cabecera(activa) {
  const h = document.createElement("header");
  h.className = "barra";
  h.innerHTML = `
    <a class="marca" href="index.html">Monitoreo de contaminación lumínica — Uruguay
      <small>Red de medición del brillo del cielo nocturno · Núcleo ECL · CURE · Universidad de la República</small></a>
    <nav>
      <a href="index.html"${activa === "mapa" ? ' style="color:#fff"' : ""}>Mapa</a>
      <a href="tendencias.html"${activa === "tendencias" ? ' style="color:#fff"' : ""}>Tendencias</a>
      <a href="metodo.html"${activa === "metodo" ? ' style="color:#fff"' : ""}>Método</a>
      <a href="fundamentos.html"${activa === "fundamentos" ? ' style="color:#fff"' : ""}>Fundamentos</a>
      <a href="ordenanza.html"${activa === "ordenanza" ? ' style="color:#fff"' : ""}>Ordenanza de Rocha</a>
      <a href="https://nucleoecl.cure.edu.uy/" target="_blank" rel="noopener">Núcleo ECL</a>
      <a href="admin.html"${activa === "admin" ? ' style="color:#fff"' : ""}>Cargar datos</a>
    </nav>`;
  document.body.prepend(h);
}

async function cargarJSON(ruta) {
  const r = await fetch(ruta, { cache: "no-cache" });
  if (!r.ok) throw new Error(`No se pudo leer ${ruta} (${r.status})`);
  return r.json();
}
const cargarIndice = () => cargarJSON(`${CONFIG.datos}/indice.json`);
const cargarSecuencia = (id) => cargarJSON(`${CONFIG.datos}/secuencias/${encodeURIComponent(id)}.json`);

function param(nombre) { return new URLSearchParams(location.search).get(nombre); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmt(v, d = 2) { return v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(d); }
function fecha(s) { return s ? String(s).slice(0, 10) : "—"; }

// Escala de color por brillo de cielo (oscuro = azul profundo, brillante = amarillo/blanco)
const ESCALA = [
  [22.0, "#08122e"], [21.75, "#123a7a"], [21.5, "#1f66b0"], [21.0, "#2ea0c6"],
  [20.5, "#5cc39a"], [20.0, "#a6d96a"], [19.5, "#f2e35c"], [19.0, "#f7a83b"], [18.0, "#f46d43"], [0, "#ffffff"],
];
function colorMpsas(m) {
  if (m === null || m === undefined) return "#999";
  for (const [lim, c] of ESCALA) if (m >= lim) return c;
  return "#fff";
}
// Escala continua para Plotly (valor normalizado entre 17 y 22.3 mpsas)
const ESCALA_PLOTLY = [
  [0, "#ffffff"], [0.15, "#f46d43"], [0.35, "#f7a83b"], [0.45, "#f2e35c"], [0.55, "#a6d96a"],
  [0.65, "#5cc39a"], [0.75, "#2ea0c6"], [0.85, "#1f66b0"], [0.93, "#123a7a"], [1, "#08122e"],
];

function capasBase(mapa, expandido = false) {
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18, attribution: "© OpenStreetMap",
  });
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18, attribution: "Esri World Imagery",
  });
  const marble = L.tileLayer(
    "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png",
    { maxNativeZoom: 8, maxZoom: 18, opacity: 0.75, attribution: "NASA GIBS · VIIRS Black Marble 2016" },
  );
  const luces = L.tileLayer(
    "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/2012-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpg",
    { maxNativeZoom: 8, maxZoom: 18, opacity: 0.8, attribution: "NASA GIBS · VIIRS City Lights 2012" },
  );
  // Base oscura de Esri (mismo servidor que la capa satelital; no requiere clave)
  const oscuro = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 16, maxZoom: 18, attribution: "Esri, HERE, Garmin, © OpenStreetMap",
    }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 16, maxZoom: 18,
    }),
  ]);
  osm.addTo(mapa);
  const control = L.control.layers(
    { "Calles (OSM)": osm, "Oscuro": oscuro, "Satélite": sat },
    { "VIIRS Black Marble 2016 (GIBS)": marble, "VIIRS City Lights 2012 (GIBS)": luces },
    { collapsed: !expandido },
  ).addTo(mapa);
  return { osm, sat, oscuro, marble, luces, control };
}

// Panel único de leyendas (abajo a la izquierda): cada capa pone o quita su sección; nunca se superponen.
function panelLeyendas(mapa) {
  if (mapa._panelLeyendas) return mapa._panelLeyendas;
  const c = L.control({ position: "bottomleft" });
  let cuerpo, plegado = false;
  c.onAdd = () => {
    const d = L.DomUtil.create("div", "leyenda leyendas");
    d.innerHTML = `<div class="leyendas-cab"><b>Leyenda</b><button type="button" title="mostrar u ocultar">▾</button></div><div class="leyendas-cuerpo"></div>`;
    cuerpo = d.querySelector(".leyendas-cuerpo");
    const ajustar = () => { cuerpo.style.maxHeight = Math.max(120, mapa.getSize().y * 0.62 - 40) + "px"; };
    ajustar(); mapa.on("resize", ajustar);
    d.querySelector("button").onclick = () => { plegado = !plegado; cuerpo.style.display = plegado ? "none" : ""; d.querySelector("button").textContent = plegado ? "▸" : "▾"; };
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    return d;
  };
  c.addTo(mapa);
  const api = {
    poner(id, html, orden = 50) {
      let sec = cuerpo.querySelector(`[data-ley="${id}"]`);
      if (!sec) {
        sec = document.createElement("div"); sec.className = "leyenda-sec"; sec.dataset.ley = id; sec.dataset.orden = orden;
        const despues = [...cuerpo.children].find((x) => Number(x.dataset.orden) > orden);
        cuerpo.insertBefore(sec, despues || null);
      }
      sec.innerHTML = html;
      return sec;
    },
    quitar(id) { cuerpo.querySelector(`[data-ley="${id}"]`)?.remove(); },
    // muestra la sección mientras la capa esté activa
    ligar(capa, id, html, orden, alPoner) {
      mapa.on("overlayadd", (ev) => { if (ev.layer === capa) { const sec = api.poner(id, html, orden); alPoner && alPoner(sec); } });
      mapa.on("overlayremove", (ev) => { if (ev.layer === capa) api.quitar(id); });
      if (mapa.hasLayer(capa)) { const sec = api.poner(id, html, orden); alPoner && alPoner(sec); }
    },
  };
  mapa._panelLeyendas = api;
  return api;
}

function leyendaMapa(mapa) {
  const html = "<b>Sitios: brillo de cielo (mag/arcsec²)</b><div class='chips'>" +
    [[22.0, "≥ 22"], [21.75, "21,75"], [21.5, "21,5"], [21.0, "21"], [20.5, "20,5"], [20.0, "20"], [19.5, "19,5"], [19.0, "19"], [18.0, "< 19"]]
      .map(([v, t]) => `<span><i style="background:${colorMpsas(v)}"></i>${t}</span>`).join("") + "</div>" +
    (typeof glifoSVG === "function" ? "<div class='chips' style='margin-top:.2rem'>" +
      ["autonomo", "manual", "tass"].map((k) => `<span style="display:inline-flex;gap:3px;align-items:center">${glifoSVG(k, "#1c2433", 18)}${NOMBRE_CLASE[k]}</span>`).join("") + "</div>" : "");
  panelLeyendas(mapa).poner("sitios", html, 100);
}

function pie() {
  const f = document.createElement("footer");
  f.innerHTML = 'Datos bajo licencia <a href="https://opendatacommons.org/licenses/odbl/">ODbL 1.0</a> · ' +
    '<a href="https://nucleoecl.cure.edu.uy/">Núcleo Interdisciplinario de estudios en contaminación lumínica</a> · ' +
    'Departamento de Ciencias Físicas - CURE Rocha (UdelaR) · <a href="mailto:nucleo.ecl@cure.edu.uy">nucleo.ecl@cure.edu.uy</a> · Software: Sculptor Astro Soft';
  document.body.append(f);
}

function rumbo(az) { return ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round((az % 360) / 45) % 8]; }
// Debe coincidir con pipeline/ejecutar.py:slug()
function slug(t) {
  return String(t).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sitio";
}

function nombreIndicador(r) {
  return r?.indicador === "envolvente" ? "envolvente oscura (media + σ)" : "moda";
}

// Coordenadas en formato GPS: grados, minutos y segundos con decimales (S/N, O/E)
function gms(valor, esLat, dec = 2) {
  if (valor === null || valor === undefined || valor === "" || Number.isNaN(Number(valor))) return "—";
  const v = Math.abs(Number(valor));
  let g = Math.floor(v), m = Math.floor((v - g) * 60);
  let s = ((v - g) * 60 - m) * 60;
  if (Number(s.toFixed(dec)) >= 60) { s = 0; m += 1; }
  if (m >= 60) { m = 0; g += 1; }
  const hemi = esLat ? (Number(valor) < 0 ? "S" : "N") : (Number(valor) < 0 ? "O" : "E");
  return `${g}°${String(m).padStart(2, "0")}′${s.toFixed(dec).padStart(dec + 3, "0")}″ ${hemi}`;
}
function coordGMS(lat, lon) { return `${gms(lat, true)}, ${gms(lon, false)}`; }
