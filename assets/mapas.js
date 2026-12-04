// Mapas de ubicación vectoriales (SVG) sin mosaicos de internet: se ven igual en pantalla, impresos y en PDF.
// Contornos: Natural Earth 1:10m (dominio público), en assets/uruguay.geojson.
let _geoUruguay = null, _localidades = null;
// Localidades: GeoNames (CC BY 4.0), más las que agregue el grupo en assets/localidades.json
async function localidades() {
  if (!_localidades) { try { _localidades = await cargarJSON("assets/localidades.json"); } catch (_) { _localidades = []; } }
  return _localidades;
}
async function geoUruguay() {
  if (!_geoUruguay) _geoUruguay = await cargarJSON("assets/uruguay.geojson");
  return _geoUruguay;
}

function _anillos(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") return [geom.coordinates];
  if (geom.type === "MultiPolygon") return geom.coordinates;
  if (geom.type === "GeometryCollection") return geom.geometries.flatMap(_anillos);
  return [];
}
function _dentro(lon, lat, poligonos) {
  let d = false;
  for (const pol of poligonos) for (const anillo of pol) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) d = !d;
    }
  }
  return d;
}
function departamentoDe(geo, lat, lon) {
  const f = geo.features.find((f) => f.properties.tipo === "departamento" && _dentro(lon, lat, _anillos(f.geometry)));
  return f ? f.properties.nombre : null;
}

function _caja(polys) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const pol of polys) for (const [x, y] of pol[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

// opciones: {caja:[lon0,lat0,lon1,lat1], ancho, destacado, punto:{lat,lon,etiqueta}, titulo, etiquetas:true}
function mapaSVG(geo, op) {
  const [x0, y0, x1, y1] = op.caja;
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  // se fija el alto (para que los mapas queden parejos) o el ancho
  const ancho = op.alto ? Math.round(op.alto * (x1 - x0) * k / (y1 - y0)) : (op.ancho || 360);
  const esc = ancho / ((x1 - x0) * k), alto = Math.round((y1 - y0) * esc);
  const P = (lon, lat) => [((lon - x0) * k * esc).toFixed(1), ((y1 - lat) * esc).toFixed(1)];
  const Pn = (lon, lat) => P(lon, lat).map(Number);
  const ocupados = [];  // cajas de rótulos ya ubicados [x0, y0, x1, y1]
  const libre = (c) => c[0] >= 1 && c[2] <= ancho - 1 && c[1] >= 20 && c[3] <= alto - 1 &&
    !ocupados.some((o) => c[0] < o[2] && c[2] > o[0] && c[1] < o[3] && c[3] > o[1]);
  const ruta = (polys) => polys.map((pol) => pol.map((a) => "M" + a.map(([x, y]) => P(x, y).join(",")).join("L") + "Z").join("")).join("");
  const estilo = {
    vecino: 'fill="#ece9e2" stroke="#c9c3b6" stroke-width="0.6"',
    departamento: 'fill="#faf8f3" stroke="#a9a293" stroke-width="0.7"',
    destacado: 'fill="#f7d9c4" stroke="#b07b5a" stroke-width="1.1"',
    lago: 'fill="#cfe1ee" stroke="#9fbcd2" stroke-width="0.5"',
  };
  let punto = "";
  if (op.punto) {
    const [px, py] = P(op.punto.lon, op.punto.lat);
    ocupados.push([Number(px) - 6, Number(py) - 6, Number(px) + 6, Number(py) + 6]);
    punto = `<circle cx="${px}" cy="${py}" r="${op.radio || 5}" fill="#c0262d" stroke="#fff" stroke-width="1.6"/>`;
    if (op.punto.etiqueta) {
      // etiqueta a la derecha si entra; si no, centrada sobre el punto y ajustada al borde del mapa
      const w = op.punto.etiqueta.length * 5.6, x = Number(px), y = Number(py);
      let tx = x + 8, ty = y + 4;
      if (tx + w > ancho - 4) { tx = Math.min(Math.max(x - w / 2, 4), ancho - w - 4); ty = y - 10; }
      ocupados.push([tx, ty - 11, tx + w, ty + 3]);
      punto += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="11" font-weight="600" fill="#1c2433"
        paint-order="stroke" stroke="#fff" stroke-width="3">${esc_(op.punto.etiqueta)}</text>`;
    }
  }
  if (op.escala) ocupados.push([ancho - ancho * 0.3, alto - 32, ancho, alto]);
  let capas = "", textos = "";
  for (const tipo of ["vecino", "departamento", "lago"]) {
    for (const f of geo.features.filter((f) => f.properties.tipo === tipo)) {
      const polys = _anillos(f.geometry);
      const dest = tipo === "departamento" && f.properties.nombre === op.destacado;
      capas += `<path d="${ruta(polys)}" ${estilo[dest ? "destacado" : tipo]} fill-rule="evenodd"/>`;
      if (op.etiquetas && tipo === "departamento") {
        const [a, b, c, d] = _caja(polys);
        const [tx, ty] = Pn((a + c) / 2, (b + d) / 2);
        const media = f.properties.nombre.length * (dest ? 2.9 : 2.4), caj = [tx - media, ty - 9, tx + media, ty + 2];
        if (libre(caj) && ocupados.push(caj))
          textos += `<text x="${tx}" y="${ty}" font-size="${dest ? 10 : 8}" fill="${dest ? "#7a4a2c" : "#8a8476"}" text-anchor="middle" font-weight="${dest ? 600 : 400}">${esc_(f.properties.nombre)}</text>`;
      }
    }
  }
  // nombres de lagunas
  if (op.lagunas) {
    for (const f of geo.features.filter((f) => f.properties.tipo === "lago" && f.properties.nombre)) {
      const polys = _anillos(f.geometry);
      const [a, b, c, d] = _caja(polys);
      const [tx, ty] = Pn((a + c) / 2, (b + d) / 2);
      const w = f.properties.nombre.length * op.lagunas * 0.26, caj = [tx - w, ty - op.lagunas, tx + w, ty + 2];
      if (libre(caj) && ocupados.push(caj))
        textos += `<text x="${tx}" y="${ty}" font-size="${op.lagunas}" font-style="italic" fill="#3d6f96" text-anchor="middle"
          paint-order="stroke" stroke="#dfeaf3" stroke-width="2.5">${esc_(f.properties.nombre)}</text>`;
    }
  }
  // localidades (el punto siempre; el nombre sólo donde no se superpone con otro rótulo)
  if (op.localidades) {
    const lista = (op.listaLocalidades || geo.features.filter((f) => f.properties.tipo === "localidad")
      .map((f) => ({ nombre: f.properties.nombre, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))).filter((l) => l.lon >= x0 && l.lon <= x1 && l.lat >= y0 && l.lat <= y1);
    for (const l of lista) {
      const [tx, ty] = Pn(l.lon, l.lat), fs = op.localidades, w = l.nombre.length * fs * 0.52;
      textos += `<rect x="${tx - 2.5}" y="${ty - 2.5}" width="5" height="5" fill="#3a3f47"/>`;
      const prueba = [[tx + 6, ty + 3.5, "start", [tx + 5, ty - fs * 0.6, tx + 7 + w, ty + 4]],
        [tx - 6, ty + 3.5, "end", [tx - 7 - w, ty - fs * 0.6, tx - 5, ty + 4]],
        [tx, ty - 6, "middle", [tx - w / 2, ty - 6 - fs, tx + w / 2, ty - 4]],
        [tx, ty + 6 + fs, "middle", [tx - w / 2, ty + 5, tx + w / 2, ty + 7 + fs]]];
      const ok = prueba.find((x) => libre(x[3]));
      if (ok) {
        ocupados.push(ok[3]);
        textos += `<text x="${ok[0]}" y="${ok[1]}" font-size="${fs}" fill="#3a3f47" text-anchor="${ok[2]}"
          paint-order="stroke" stroke="#fff" stroke-width="2.5">${esc_(l.nombre)}</text>`;
      }
    }
  }
  // barra de escala
  if (op.escala) {
    const kmPorPx = (x1 - x0) * k * 111.32 / ancho;
    const opciones = [1, 2, 5, 10, 20, 25, 50, 100];
    const km = opciones.find((v) => v / kmPorPx > ancho * 0.12) || 100;
    const lpx = km / kmPorPx, bx = ancho - lpx - 14, by = alto - 14;
    textos += `<rect x="${bx - 6}" y="${by - 15}" width="${lpx + 12}" height="23" fill="#fff" fill-opacity=".8" rx="3"/>` +
      `<path d="M${bx},${by}h${lpx}" stroke="#1c2433" stroke-width="2.5"/>` +
      `<path d="M${bx},${by - 4}v8M${bx + lpx},${by - 4}v8" stroke="#1c2433" stroke-width="1.2"/>` +
      `<text x="${bx + lpx / 2}" y="${by - 5}" font-size="9" text-anchor="middle" fill="#1c2433">${km} km</text>`;
  }
  const titulo = op.titulo ? `<text x="8" y="16" font-size="11" fill="#5b6576">${esc_(op.titulo)}</text>` : "";
  return `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" style="${op.llenar ? "width:100%" : "max-width:100%"};height:auto;display:block" xmlns="http://www.w3.org/2000/svg"
    font-family="Source Sans 3, Segoe UI, sans-serif"><rect width="${ancho}" height="${alto}" fill="#dfeaf3"/>${capas}${textos}${punto}${titulo}
    <rect width="${ancho}" height="${alto}" fill="none" stroke="#c4ccd8"/></svg>`;
}
function esc_(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

// Tres mapas: detalle alrededor del sensor (lagunas y localidades), el departamento, y Uruguay.
// divDetalle recibe el mapa de detalle; divContexto (opcional) los otros dos y la nota de fuentes.
function textoViirs(v) {
  if (!v || !v.length) return "";
  const u = v[v.length - 1], p = v[0];
  const f = (x) => (x == null ? "—" : Number(x).toFixed(2));
  let t = `<p style="margin:.5rem 0 0">Luz artificial vista desde el espacio (NASA VIIRS Black Marble, ${u.anio}): <b>${f(u.r1km)}</b> nW·cm⁻²·sr⁻¹
    en promedio en 1 km alrededor del sensor y ${f(u.r5km)} en 5 km.`;
  if (v.length > 1 && p.r5km && u.r5km) {
    const c = (u.r5km / p.r5km - 1) * 100;
    t += ` Entre ${p.anio} y ${u.anio}, la radiancia en 5 km ${Math.abs(c) < 10 ? "se mantuvo similar" : c > 0 ? `aumentó ${c.toFixed(0)} %` : `disminuyó ${(-c).toFixed(0)} %`}.`;
  }
  return t + ` <span class="nota">VIIRS no detecta bien la luz azul de los LED.</span></p>`;
}

async function mapasUbicacion(divDetalle, lat, lon, nombre, divContexto, viirs) {
  const geo = await geoUruguay(), locs = await localidades();
  const dep = departamentoDe(geo, lat, lon);
  const fDep = geo.features.find((f) => f.properties.tipo === "departamento" && f.properties.nombre === dep);
  let caja;
  if (fDep) {
    const [a, b, c, d] = _caja(_anillos(fDep.geometry));
    const m = Math.max(c - a, d - b) * 0.08;
    caja = [Math.min(a, lon) - m, Math.min(b, lat) - m, Math.max(c, lon) + m, Math.max(d, lat) + m];
  } else caja = [lon - 0.6, lat - 0.5, lon + 0.6, lat + 0.5];
  const kk = Math.cos(lat * Math.PI / 180);
  // detalle: ~30 km de alto, proporción 2.5:1 (entra en la primera página del informe)
  const mediaAlto = 0.135, mediaAncho = mediaAlto * 2.5 / kk;
  const det = [lon - mediaAncho, lat - mediaAlto, lon + mediaAncho, lat + mediaAlto];
  const uy = [-58.6, -35.15, -53.0, -29.95];
  // los dos mapas de contexto comparten el alto y juntos ocupan el mismo ancho que el de detalle
  const g = (x) => `<div style="flex:${(x.match(/width="(\d+)"/) || [0, 300])[1]} 1 0;min-width:0">${x}</div>`;
  const detalle = mapaSVG(geo, { caja: det, ancho: 720, llenar: true, punto: { lat, lon, etiqueta: nombre },
    lagunas: 11, localidades: 10.5, listaLocalidades: locs, escala: true, titulo: "Detalle de la zona" });
  const coords = `<p class="nota" style="margin:.3rem 0 0">Ubicación del sensor: ${coordGMS(lat, lon)} (WGS84; decimal ${lat.toFixed(6)}, ${lon.toFixed(6)})${dep ? " · " + esc_(dep) : ""} ·
      <a href="https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=13/${lat}/${lon}">ver en OpenStreetMap</a></p>`;
  const contexto = `<div style="display:flex;gap:10px;align-items:flex-start">
      ${g(mapaSVG(geo, { caja, alto: 330, llenar: true, destacado: dep, punto: { lat, lon }, etiquetas: true, lagunas: 8, localidades: 8.5, listaLocalidades: locs, escala: true,
        titulo: dep ? `Departamento de ${dep}` : "" }))}
      ${g(mapaSVG(geo, { caja: uy, alto: 330, llenar: true, destacado: dep, punto: { lat, lon }, radio: 4, etiquetas: false, titulo: "Uruguay" }))}
    </div>
    ${textoViirs(viirs)}
    <p class="nota" style="margin:.3rem 0 0">${esc_(geo.fuente || "")} Localidades: GeoNames (CC BY 4.0).</p>`;
  if (divContexto) {
    document.getElementById(divDetalle).innerHTML = detalle + coords;
    document.getElementById(divContexto).innerHTML = contexto;
  } else {
    document.getElementById(divDetalle).innerHTML = detalle + coords + `<div style="margin-top:10px">${contexto}</div>`;
  }
}
