// Portal de carga/edición. Escribe en el repositorio mediante la API REST de GitHub con el token del usuario:
// los permisos los decide GitHub (sólo quien tiene escritura en el repo puede cargar).
const API = "https://api.github.com";
const CLAVE = "sqm-cure-token";
let token = sessionStorage.getItem(CLAVE) || localStorage.getItem(CLAVE) || "";
let modo = "cargar";            // "cargar" | "editar"
let archivoBytes = null;        // Uint8Array del archivo elegido
let archivoNombre = "";
let archivoHash = "";
let primeraLectura = "";
let metaSha = null;             // sha del meta.yaml que se está editando
let yamlOriginal = "";          // para saber si se editó el YAML a mano
let indice = { secuencias: [], sitios: [] };
let usuarioGH = "";
let lacreActual = null, lacreSha = null;   // lacre.json de la secuencia en edición
let mapa, marcador;
let catalogo = { modelos: [], sensores: [] }, catalogoSha = null;   // datos/sensores.yaml

const $ = (id) => document.getElementById(id);
const estado = (div, tipo, html) => { $(div).innerHTML = html ? `<div class="estado ${tipo}">${html}</div>` : ""; };

async function gh(ruta, opciones = {}) {
  const r = await fetch(ruta.startsWith("http") ? ruta : `${API}${ruta}`, {
    ...opciones,
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opciones.headers || {}) },
  });
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).message; } catch (_) {}
    throw new Error(`GitHub ${r.status}: ${msg}`);
  }
  return r.status === 204 ? null : r.json();
}

// ---------- utilidades de codificación
function bytesABase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const textoABase64 = (t) => bytesABase64(new TextEncoder().encode(t));
const base64ATexto = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
async function sha256(bytes) {
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- ingreso
async function ingresar() {
  try {
    const repo = await gh(`/repos/${CONFIG.repo}`);
    if (!repo.permissions?.push) throw new Error("El token no tiene permiso de escritura en el repositorio.");
    let usuario = "";
    try { usuario = (await gh("/user")).login; } catch (_) {}
    usuarioGH = usuario;
    $("quien").textContent = `Conectado${usuario ? " como " + usuario : ""} a ${CONFIG.repo}.`;
    $("sec-login").classList.add("oculto");
    $("sec-panel").classList.remove("oculto");
    try { indice = await cargarIndice(); } catch (_) {}
    await cargarCatalogo();
    iniciarMapa();
    $("lista-sitios").innerHTML = indice.sitios.map((s) => `<option value="${esc(s.nombre)}">`).join("");
  } catch (e) {
    sessionStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE);
    estado("estado-login", "error", esc(e.message));
  }
}
$("btn-login").onclick = () => {
  token = $("token").value.trim();
  if (!token) return;
  ($("recordar").checked ? localStorage : sessionStorage).setItem(CLAVE, token);
  ingresar();
};
$("btn-salir").onclick = () => { sessionStorage.removeItem(CLAVE); localStorage.removeItem(CLAVE); location.reload(); };
if (token) ingresar();

// ---------- mapa selector
function iniciarMapa() {
  if (mapa) return;
  mapa = L.map("mapa-sel").setView([-34.45, -54.2], 8);
  const c = capasBase(mapa);
  mapa.on("click", (e) => ponerPunto(e.latlng.lat, e.latlng.lng, true));
  for (const s of indice.sitios || []) L.circleMarker([s.lat, s.lon], { radius: 5, color: "#555", weight: 1, fillOpacity: 0.4 }).addTo(mapa).bindTooltip(s.nombre);
}
function ponerPunto(lat, lon, escribir) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  if (escribir) { $("f-lat").value = lat.toFixed(6); $("f-lon").value = lon.toFixed(6); }
  if (!marcador) {
    marcador = L.marker([lat, lon], { draggable: true }).addTo(mapa);
    marcador.on("dragend", () => { const p = marcador.getLatLng(); ponerPunto(p.lat, p.lng, true); });
  } else marcador.setLatLng([lat, lon]);
  if (!mapa.getBounds().contains([lat, lon])) mapa.setView([lat, lon], 11);
  const fuera = lat < -35.5 || lat > -29.5 || lon < -59 || lon > -52.5;
  estado("estado-form", fuera ? "info" : "", fuera ? "Atención: el punto queda fuera de Uruguay. Revisá el signo de las coordenadas." : "");
}
["f-lat", "f-lon"].forEach((id) => $(id).addEventListener("change", () => ponerPunto(parseFloat($("f-lat").value), parseFloat($("f-lon").value), false)));
$("f-sitio").addEventListener("change", () => {
  const s = indice.sitios.find((x) => x.nombre === $("f-sitio").value);
  if (s) { ponerPunto(s.lat, s.lon, true); if (s.area_snap) $("f-snap").value = s.area_snap; }
});

// ---------- pestañas
document.querySelectorAll(".pestanas button[data-p]").forEach((b) => b.onclick = () => cambiarModo(b.dataset.p));
function cambiarModo(m) {
  modo = m;
  document.querySelectorAll(".pestanas button[data-p]").forEach((b) => b.classList.toggle("activa", b.dataset.p === m));
  $("p-editar").classList.toggle("oculto", m !== "editar");
  $("id-texto").textContent = ""; $("f-sensor").value = "";
  document.querySelectorAll(".nuevo-sensor").forEach((e) => e.classList.add("oculto"));
  $("caja-lacre").classList.add("oculto"); lacreActual = null; lacreSha = null;
  document.querySelectorAll("#formulario input, #formulario select, #formulario textarea, #btn-guardar").forEach((el) => { el.disabled = false; });
  $("btn-guardar").textContent = m === "cargar" ? "Subir y procesar" : "Guardar cambios";
  $("formulario").reset(); $("f-zona").value = "America/Montevideo"; $("f-yaml").value = ""; yamlOriginal = "";
  metaSha = null; archivoBytes = null; metaActual = {}; estado("estado-form"); $("info-archivo").textContent = "";
  aplicarTipo();
  if (m === "editar") listarSecuencias();
  setTimeout(() => mapa && mapa.invalidateSize(), 50);
}

// ---------- lectura del archivo elegido
$("archivo").addEventListener("change", async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  archivoNombre = f.name.replace(/[^\w.\-]+/g, "_");
  archivoBytes = new Uint8Array(await f.arrayBuffer());
  archivoHash = await sha256(archivoBytes);
  const texto = new TextDecoder("latin1").decode(archivoBytes.subarray(0, 200000));
  const dup = indice.secuencias.find((s) => s.sha256 === archivoHash);
  primeraLectura = "";
  let info = `${(f.size / 1024).toFixed(0)} kB · SHA-256 ${archivoHash.slice(0, 12)}…`;
  if (texto.includes("Light Pollution Monitoring Data Format")) leerDat(texto);
  else if (/^#\s*\t?\s*TAS/i.test(texto) || texto.split("\n")[0].includes("\tAlt\t")) leerTass(texto);
  else info += " · formato no reconocido: completar los campos a mano";
  if (primeraLectura) info += "<br>" + esc(primeraLectura);
  $("info-archivo").innerHTML = info + (dup ? `<br><b style="color:var(--alerta)">Este archivo ya fue cargado como ${esc(dup.id)}.</b>` : "");
  await asignarId();
  volcarYaml();
});

function campoEnc(texto, clave) {
  const m = texto.match(new RegExp("^#\\s*" + clave.replace(/[()]/g, "\\$&") + "\\s*:\\s*(.*)$", "m"));
  return m ? m[1].trim() : "";
}
function leerDat(texto) {
  $("f-tipo").value = "sqm"; aplicarTipo();
  const usb = campoEnc(texto, "SQM hardware identity");
  elegirSensor(campoEnc(texto, "SQM serial number"), campoEnc(texto, "Device type"), usb);
  $("f-hardware").value = usb;
  const cat = (catalogo.sensores || []).find((x) => String(x.serie) === $("f-serie").value);
  if (cat?.usb && usb && cat.usb !== usb)
    primeraLectura += (primeraLectura ? " · " : "") + `Atención: el USB del archivo (${usb}) no coincide con el del catálogo (${cat.usb}).`;
  const lugar = campoEnc(texto, "Location name");
  if (lugar && !$("f-sitio").value) $("f-sitio").value = lugar;
  const zona = campoEnc(texto, "Local timezone");
  if (zona.startsWith("America/Montevideo")) $("f-zona").value = zona;
  const desc = campoEnc(texto, "DL retrieved at (UTC)");
  $("f-id").dataset.base = `SQM${$("f-serie").value}_${desc ? desc.slice(0, 16).replace(/[-:]/g, "") : new Date().toISOString().slice(0, 16).replace(/[-:]/g, "")}`;
  // hora de retiro ≈ hora de descarga (UTC -> local)
  if (desc && !$("f-ret").value) $("f-ret").value = utcALocal(desc, $("f-zona").value);
  const primera = texto.split("\n").find((l) => /^\d{4}-\d\d-\d\dT/.test(l));
  if (primera) primeraLectura = `Primera lectura (hora local según el sensor): ${primera.split(";")[1]}` + (primeraLectura ? " · " + primeraLectura : "");
}
function leerTass(texto) {
  $("f-tipo").value = "tass"; aplicarTipo();
  const lineas = texto.split("\n").filter((l) => l.trim());
  const disp = (lineas[0].replace(/^#/, "").split("\t")[1] || "TASS").trim();
  elegirSensor(disp, "TASS");
  const filas = lineas.slice(1).map((l) => l.split("\t"));
  const lat = mediana(filas.map((f) => parseFloat(f[9]))), lon = mediana(filas.map((f) => parseFloat(f[10])));
  const alt = mediana(filas.map((f) => parseFloat(f[11])));
  if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0) ponerPunto(lat, lon, true);
  if (Number.isFinite(alt)) $("f-alt").value = Math.round(alt);
  const f0 = filas[0] || [];
  $("f-id").dataset.base = `${disp}_${(f0[1] || "").replace(/-/g, "")}T${(f0[2] || "").slice(0, 5).replace(":", "")}`;
  const lugar = archivoNombre.replace(/\.[^.]+$/, "").split("_").slice(4).join(" ");
  if (lugar && !$("f-sitio").value) $("f-sitio").value = lugar;
}
function mediana(v) { v = v.filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; }
function utcALocal(utc, zona) {
  const d = new Date(utc.replace(" ", "T").replace(/Z?$/, "Z"));
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: zona || "America/Montevideo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d);
  return p.replace(" ", "T");
}
async function asignarId() {
  const base = $("f-id").dataset.base || `SEC_${Date.now()}`;
  let existentes = [];
  try { existentes = (await gh(`/repos/${CONFIG.repo}/contents/datos/crudos?ref=${CONFIG.rama}`)).map((x) => x.name); } catch (_) {}
  let id = base, k = 2;
  while (existentes.includes(id)) id = `${base}_${k++}`;
  $("f-id").value = id;
  $("id-texto").textContent = `Identificador de la secuencia: ${id} (se genera automáticamente)`;
}

// ---------- formulario <-> objeto meta
function numONulo(v) { return v === "" || v == null ? null : Number(v); }
function txtONulo(v) { return v && String(v).trim() ? String(v).trim() : null; }
function formAMeta(base = {}) {
  const m = structuredClone(base);
  m.id = $("f-id").value; m.tipo = $("f-tipo").value; m.estado = $("f-estado").value;
  if (m.tipo === "manual") {
    delete m.archivo;
    m.medicion = { ...(m.medicion || {}), momento_local: txtONulo($("f-man-momento").value),
      lecturas: $("f-man-lect").value.split(/[\s;]+/).map((x) => x.replace(",", ".")).filter((x) => x !== "").map(Number).filter(Number.isFinite),
      cielo: $("f-man-cielo").value };
  } else {
    m.archivo = m.archivo || archivoNombre;
    delete m.medicion;
  }
  m.sensor = { ...(m.sensor || {}), serie: String($("f-serie").value).trim(), modelo: txtONulo($("f-modelo").value) };
  if ($("f-hardware").value) m.sensor.hardware = $("f-hardware").value; else delete m.sensor.hardware;
  m.sitio = { ...(m.sitio || {}), nombre: $("f-sitio").value.trim(), lat: numONulo($("f-lat").value), lon: numONulo($("f-lon").value),
    altitud_m: numONulo($("f-alt").value), area_snap: txtONulo($("f-snap").value), predio: txtONulo($("f-predio").value),
    departamento: txtONulo($("f-depto").value), zona_ordenanza: txtONulo($("f-zona-ord").value) };
  if (!m.sitio.departamento) delete m.sitio.departamento;
  if (!m.sitio.zona_ordenanza) delete m.sitio.zona_ordenanza;
  m.reloj = { ...(m.reloj || {}), zona_horaria: $("f-zona").value.trim() || "America/Montevideo",
    hora_baterias_local: txtONulo($("f-bat").value), hora_retiro_local: txtONulo($("f-ret").value), desfase_s: numONulo($("f-desfase").value) };
  if (m.reloj.desfase_s === null) delete m.reloj.desfase_s;
  m.responsable = txtONulo($("f-resp").value); m.notas = txtONulo($("f-notas").value);
  m.publicacion = { nivel: $("f-pub").value || "reservada" };
  if ($("f-pub-hasta").value) m.publicacion.reservada_hasta = $("f-pub-hasta").value;
  if (archivoHash && modo === "cargar") m.sha256 = archivoHash;
  return m;
}
function metaAForm(m) {
  const s = m.sitio || {}, r = m.reloj || {}, se = m.sensor || {};
  $("f-id").value = m.id || ""; $("f-tipo").value = m.tipo || "sqm"; $("f-estado").value = m.estado || "activo";
  aplicarTipo();
  elegirSensor(se.serie ?? "", se.modelo ?? ""); $("f-hardware").value = se.hardware ?? "";
  $("id-texto").textContent = m.id ? `Identificador de la secuencia: ${m.id}` : "";
  const md = m.medicion || {};
  $("f-man-momento").value = md.momento_local ? String(md.momento_local).replace(" ", "T").slice(0, 16) : "";
  $("f-man-lect").value = (md.lecturas || []).join(" "); $("f-man-cielo").value = md.cielo || "despejado";
  $("f-sitio").value = s.nombre ?? ""; $("f-lat").value = s.lat ?? ""; $("f-lon").value = s.lon ?? ""; $("f-alt").value = s.altitud_m ?? "";
  $("f-snap").value = s.area_snap ?? ""; $("f-predio").value = s.predio ?? "";
  $("f-depto").value = s.departamento ?? ""; $("f-zona-ord").value = s.zona_ordenanza ?? "";
  $("f-zona").value = r.zona_horaria || "America/Montevideo";
  $("f-bat").value = (r.hora_baterias_local ? String(r.hora_baterias_local) : "").replace(" ", "T").slice(0, 19);
  $("f-ret").value = (r.hora_retiro_local ? String(r.hora_retiro_local) : "").replace(" ", "T").slice(0, 19);
  $("f-desfase").value = r.desfase_s ?? ""; $("f-resp").value = m.responsable ?? ""; $("f-notas").value = m.notas ?? "";
  const pub = typeof m.publicacion === "string" ? { nivel: m.publicacion } : (m.publicacion || {});
  $("f-pub").value = pub.nivel || "reservada"; $("f-pub-hasta").value = pub.reservada_hasta ? String(pub.reservada_hasta).slice(0, 10) : "";
  if (s.lat != null && s.lon != null) ponerPunto(Number(s.lat), Number(s.lon), false);
}
let metaActual = {};
function volcarYaml() {
  const y = jsyaml.dump(formAMeta(metaActual), { lineWidth: 120, quotingType: '"' });
  $("f-yaml").value = y; yamlOriginal = y;
}
$("formulario").addEventListener("input", (ev) => { if (ev.target.id !== "f-yaml" && ev.target.id !== "archivo") volcarYaml(); });

// ---------- edición
async function listarSecuencias() {
  const sel = $("sel-sec");
  sel.innerHTML = '<option value="">cargando…</option>';
  try {
    const dirs = (await gh(`/repos/${CONFIG.repo}/contents/datos/crudos?ref=${CONFIG.rama}`)).filter((x) => x.type === "dir");
    const nombre = Object.fromEntries(indice.secuencias.map((s) => [s.id, s.sitio?.nombre]));
    sel.innerHTML = '<option value="">— elegir —</option>' + dirs.map((d) => `<option value="${esc(d.name)}">${esc(d.name)}${nombre[d.name] ? " — " + esc(nombre[d.name]) : ""}</option>`).join("");
  } catch (e) { sel.innerHTML = ""; estado("estado-form", "error", esc(e.message)); }
}
$("sel-sec").addEventListener("change", async () => {
  const id = $("sel-sec").value;
  if (!id) return;
  try {
    const r = await gh(`/repos/${CONFIG.repo}/contents/datos/crudos/${encodeURIComponent(id)}/meta.yaml?ref=${CONFIG.rama}`);
    metaSha = r.sha;
    const texto = base64ATexto(r.content);
    metaActual = jsyaml.load(texto) || {};
    metaAForm(metaActual);
    $("f-yaml").value = texto; yamlOriginal = texto;
    $("historial").innerHTML = `<a href="https://github.com/${CONFIG.repo}/commits/${CONFIG.rama}/datos/crudos/${encodeURIComponent(id)}" target="_blank" rel="noopener">Ver historial de cambios de esta secuencia</a>`;
    await cargarLacre(id);
  } catch (e) { estado("estado-form", "error", esc(e.message)); }
});

// ---------- guardar
$("formulario").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const btn = $("btn-guardar");
  try {
    let meta, yamlTexto;
    if ($("f-yaml").value.trim() && $("f-yaml").value !== yamlOriginal) {
      meta = jsyaml.load($("f-yaml").value);           // edición avanzada: se valida que sea YAML
      yamlTexto = $("f-yaml").value;
    } else {
      meta = formAMeta(metaActual);
      yamlTexto = jsyaml.dump(meta, { lineWidth: 120, quotingType: '"' });
    }
    if (!meta?.id || !meta?.sitio?.nombre) throw new Error("Falta el ID o el nombre del sitio.");
    if (!Number.isFinite(Number(meta.sitio.lat)) || !Number.isFinite(Number(meta.sitio.lon))) throw new Error("Faltan las coordenadas (elegir en el mapa o escribirlas).");
    if (!meta.sensor?.serie) throw new Error("Falta el número de serie del sensor.");
    btn.disabled = true;
    const carpeta = `datos/crudos/${meta.id}`;
    if (modo === "cargar") {
      const esManual = meta.tipo === "manual";
      if (!esManual && !archivoBytes) throw new Error("Elegí un archivo.");
      if (esManual && (!meta.medicion?.momento_local || !meta.medicion?.lecturas?.length))
        throw new Error("Completá la fecha y hora y al menos una lectura.");
      if (!esManual && indice.secuencias.some((s) => s.sha256 === archivoHash) && !confirm("Ese archivo ya está cargado. ¿Subirlo igual como otra secuencia?")) { btn.disabled = false; return; }
      estado("estado-form", "info", "Subiendo archivo…");
      const archivosCommit = [{ ruta: `${carpeta}/meta.yaml`, base64: textoABase64(yamlTexto) }];
      if (!esManual) archivosCommit.unshift({ ruta: `${carpeta}/${archivoNombre}`, base64: bytesABase64(archivoBytes) });
      const catNuevo = catalogoConSensor(meta.sensor);
      if (catNuevo) archivosCommit.push({ ruta: "datos/sensores.yaml", base64: textoABase64(catNuevo) });
      const commit = await commitArchivos(`Carga ${meta.id} (${meta.sitio.nombre}, sensor ${meta.sensor.serie})`, archivosCommit);
      if (catNuevo) await cargarCatalogo();
      estado("estado-form", "ok", `Listo: se cargó <b>${esc(meta.id)}</b>. El procesamiento tarda unos minutos
        (<a href="https://github.com/${CONFIG.repo}/actions" target="_blank" rel="noopener">ver avance</a>,
        <a href="${commit.html_url}" target="_blank" rel="noopener">ver cambio</a>).`);
      $("formulario").reset(); archivoBytes = null; metaActual = {};
    } else {
      if (!metaSha) throw new Error("Elegí una secuencia.");
      if (lacreActual?.lacrado) throw new Error("La secuencia está lacrada: para modificarla primero hay que quitar el lacre (queda registrado).");
      if (meta.id !== $("sel-sec").value) throw new Error("No se puede cambiar el ID de una secuencia existente.");
      const r = await gh(`/repos/${CONFIG.repo}/contents/${carpeta}/meta.yaml`, {
        method: "PUT",
        body: JSON.stringify({ message: `Edita metadatos de ${meta.id}`, content: textoABase64(yamlTexto), sha: metaSha, branch: CONFIG.rama }),
      });
      metaSha = r.content.sha; yamlOriginal = yamlTexto; metaActual = meta;
      const catNuevo = catalogoConSensor(meta.sensor);
      if (catNuevo) {
        await gh(`/repos/${CONFIG.repo}/contents/datos/sensores.yaml`, { method: "PUT",
          body: JSON.stringify({ message: `Agrega el fotómetro ${meta.sensor.serie} al catálogo`, content: textoABase64(catNuevo), sha: catalogoSha, branch: CONFIG.rama }) });
        await cargarCatalogo();
      }
      estado("estado-form", "ok", `Cambios guardados. Se reprocesa en unos minutos
        (<a href="https://github.com/${CONFIG.repo}/actions" target="_blank" rel="noopener">ver avance</a>).`);
    }
  } catch (e) {
    estado("estado-form", "error", esc(e.message));
  } finally { btn.disabled = false; }
});

// Varios archivos en un único commit (API de datos de git)
async function commitArchivos(mensaje, archivos) {
  const R = `/repos/${CONFIG.repo}`;
  const ref = await gh(`${R}/git/ref/heads/${CONFIG.rama}`);
  const padre = await gh(`${R}/git/commits/${ref.object.sha}`);
  const arbol = [];
  for (const a of archivos) {
    const b = await gh(`${R}/git/blobs`, { method: "POST", body: JSON.stringify({ content: a.base64, encoding: "base64" }) });
    arbol.push({ path: a.ruta, mode: "100644", type: "blob", sha: b.sha });
  }
  const t = await gh(`${R}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: padre.tree.sha, tree: arbol }) });
  const c = await gh(`${R}/git/commits`, { method: "POST", body: JSON.stringify({ message: mensaje, tree: t.sha, parents: [ref.object.sha] }) });
  await gh(`${R}/git/refs/heads/${CONFIG.rama}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha }) });
  return c;
}

// ---------- lacrado
async function leerArchivoRepo(ruta) {
  try {
    const r = await gh(`/repos/${CONFIG.repo}/contents/${ruta}?ref=${CONFIG.rama}`);
    return { sha: r.sha, texto: base64ATexto(r.content) };
  } catch (e) { if (String(e.message).includes("404")) return null; throw e; }
}
async function cargarLacre(id) {
  $("caja-lacre").classList.remove("oculto"); estado("msg-lacre");
  const r = await leerArchivoRepo(`datos/crudos/${id}/lacre.json`);
  lacreActual = r ? JSON.parse(r.texto) : null; lacreSha = r ? r.sha : null;
  const lacrada = !!lacreActual?.lacrado;
  $("estado-lacre").innerHTML = lacrada
    ? `<div class="estado ok">🔒 <b>Lacrada</b> el ${esc(lacreActual.fecha_utc)} por ${esc(lacreActual.responsable || "—")}.
        Valor oficial: <b>${fmt(lacreActual.resumen?.mpsas)}</b> mag/arcsec² (Bortle ${esc(lacreActual.resumen?.bortle?.clase ?? "—")}).
        ${lacreActual.nota ? "Nota: " + esc(lacreActual.nota) : ""}<br><span class="nota">Huella del archivo: ${esc(lacreActual.sha256_archivo)}</span></div>`
    : `<div class="estado info">Sin lacrar. Al lacrar se congelan los valores actuales y se registran las huellas del archivo y de los metadatos;
        después la secuencia no se puede editar sin quitar el lacre, y eso también queda registrado.</div>`;
  $("btn-lacrar").classList.toggle("oculto", lacrada);
  $("btn-quitar-lacre").classList.toggle("oculto", !lacrada);
  $("lbl-nota-lacre").textContent = lacrada ? "Motivo para quitar el lacre (obligatorio)" : "Nota del lacre (opcional)";
  $("nota-lacre").value = "";
  document.querySelectorAll("#formulario input, #formulario select, #formulario textarea, #btn-guardar")
    .forEach((el) => { if (el.id !== "archivo") el.disabled = lacrada; });
}

$("btn-lacrar").onclick = async () => {
  const id = $("sel-sec").value;
  if (!id) return;
  const btn = $("btn-lacrar"); btn.disabled = true;
  try {
    estado("msg-lacre", "info", "Verificando que los resultados procesados correspondan a los datos actuales…");
    // resumen privado que deja el procesamiento en el repositorio (incluye secuencias reservadas)
    const rr = await leerArchivoRepo(`datos/resultados/${id}.json`);
    if (!rr) throw new Error("La secuencia todavía no tiene resultados procesados. Esperá a que termine el procesamiento.");
    const sec = JSON.parse(rr.texto), ind = { version_pipeline: sec.version_pipeline, criterio: sec.criterio };
    if (!sec.resumen) throw new Error("El procesamiento no produjo un valor para esta secuencia; revisá sus advertencias.");
    const metaRepo = await leerArchivoRepo(`datos/crudos/${id}/meta.yaml`);
    const hMeta = await sha256(new TextEncoder().encode(metaRepo.texto));
    if (hMeta !== sec.sha256_meta)
      throw new Error("Los metadatos cambiaron y todavía no se reprocesaron. Esperá unos minutos y volvé a intentar.");
    const historial = lacreActual?.historial || [];
    const lac = {
      lacrado: true,
      fecha_utc: new Date().toISOString().slice(0, 19) + "Z",
      responsable: usuarioGH,
      nota: $("nota-lacre").value.trim() || null,
      sha256_archivo: sec.sha256,
      sha256_meta: sec.sha256_meta,
      version_pipeline: ind.version_pipeline,
      criterio: ind.criterio,
      resumen: sec.resumen,
      mensual: sec.mensual || null,
      ordenanza: sec.ordenanza || null,
      historial,
    };
    await gh(`/repos/${CONFIG.repo}/contents/datos/crudos/${id}/lacre.json`, {
      method: "PUT",
      body: JSON.stringify({ message: `Lacra la secuencia ${id}`, content: textoABase64(JSON.stringify(lac, null, 2) + "\n"),
        branch: CONFIG.rama, ...(lacreSha ? { sha: lacreSha } : {}) }),
    });
    await cargarLacre(id);
    estado("msg-lacre", "ok", "Secuencia lacrada. El sitio mostrará el sello en unos minutos.");
  } catch (e) { estado("msg-lacre", "error", esc(e.message)); } finally { btn.disabled = false; }
};

$("btn-quitar-lacre").onclick = async () => {
  const id = $("sel-sec").value, motivo = $("nota-lacre").value.trim();
  if (!id || !lacreActual) return;
  if (!motivo) { estado("msg-lacre", "error", "Indicá el motivo para quitar el lacre."); return; }
  if (!confirm(`¿Quitar el lacre de ${id}? Quedará registrado con tu usuario y el motivo.`)) return;
  try {
    const { historial = [], ...anterior } = lacreActual;
    const lac = { lacrado: false, historial: [...historial, { ...anterior, quitado_utc: new Date().toISOString().slice(0, 19) + "Z",
      quitado_por: usuarioGH, motivo }] };
    await gh(`/repos/${CONFIG.repo}/contents/datos/crudos/${id}/lacre.json`, {
      method: "PUT",
      body: JSON.stringify({ message: `Quita el lacre de ${id}: ${motivo}`, content: textoABase64(JSON.stringify(lac, null, 2) + "\n"),
        sha: lacreSha, branch: CONFIG.rama }),
    });
    await cargarLacre(id);
    estado("msg-lacre", "ok", "Lacre quitado y registrado en el historial.");
  } catch (e) { estado("msg-lacre", "error", esc(e.message)); }
};

// ---------- catálogo de fotómetros (datos/sensores.yaml)
async function cargarCatalogo() {
  try {
    const r = await leerArchivoRepo("datos/sensores.yaml");
    if (r) { catalogo = jsyaml.load(r.texto) || catalogo; catalogoSha = r.sha; catalogoTexto = r.texto; }
  } catch (_) {}
  const sel = $("f-sensor"), previo = sel.value;
  sel.innerHTML = '<option value="">— elegir —</option>' + (catalogo.sensores || []).map((x) =>
    `<option value="${esc(x.serie)}">${esc(x.serie)} — ${esc(x.modelo)}${x.distintivo ? " · " + esc(x.distintivo) : ""}${x.notas && /falla/i.test(x.notas) ? " (con falla)" : ""}</option>`).join("") + '<option value="__nuevo__">Otro fotómetro (nuevo)…</option>';
  sel.value = previo;
  $("f-modelo").innerHTML = (catalogo.modelos || []).map((x) => `<option value="${esc(x.modelo)}">${esc(x.modelo)} — ${esc(x.descripcion || x.tipo)}</option>`).join("");
}
let catalogoTexto = "";
const TIPO_DE_CLASE = { autonomo: "sqm", wifi: "sqm", manual: "manual", tass: "tass" };
function modeloInfo(modelo) { return (catalogo.modelos || []).find((x) => x.modelo === modelo); }

// selecciona un fotómetro por número de serie; si no está en el catálogo, pasa a "nuevo" con el modelo dado
function elegirSensor(serie, modelo, usb) {
  serie = String(serie || "").trim();
  let enCat = (catalogo.sensores || []).find((x) => String(x.serie) === serie);
  if (!enCat && usb) enCat = (catalogo.sensores || []).find((x) => x.usb && x.usb === usb);
  if (enCat) serie = String(enCat.serie);
  if (enCat) { $("f-sensor").value = serie; modelo = enCat.modelo; }
  else if (serie) {
    $("f-sensor").value = "__nuevo__";
    if (modelo && !modeloInfo(modelo)) $("f-modelo").insertAdjacentHTML("beforeend", `<option value="${esc(modelo)}">${esc(modelo)}</option>`);
  } else $("f-sensor").value = "";
  $("f-serie").value = serie;
  if (modelo) $("f-modelo").value = modelo;
  document.querySelectorAll(".nuevo-sensor").forEach((e) => e.classList.toggle("oculto", $("f-sensor").value !== "__nuevo__"));
}
$("f-sensor").addEventListener("change", () => {
  const v = $("f-sensor").value;
  if (v === "__nuevo__") { $("f-serie").value = ""; document.querySelectorAll(".nuevo-sensor").forEach((e) => e.classList.remove("oculto")); return; }
  elegirSensor(v, null);
  const t = TIPO_DE_CLASE[modeloInfo($("f-modelo").value)?.tipo];
  if (t && modo === "cargar") { $("f-tipo").value = t; aplicarTipo(); }
  if ($("f-tipo").value === "manual") idManual();
  volcarYaml();
});
$("f-modelo").addEventListener("change", () => {
  const t = TIPO_DE_CLASE[modeloInfo($("f-modelo").value)?.tipo];
  if (t && modo === "cargar") { $("f-tipo").value = t; aplicarTipo(); }
});

// devuelve el YAML del catálogo con el sensor agregado, o null si ya estaba
function catalogoConSensor(sensor) {
  const serie = String(sensor?.serie || "").trim();
  if (!serie || (catalogo.sensores || []).some((x) => String(x.serie) === serie)) return null;
  const linea = `  - {serie: "${serie.replace(/"/g, "")}", modelo: ${sensor.modelo || "desconocido"}}`;
  const base = catalogoTexto || "sensores:\n";
  return base.replace(/\s*$/, "") + "\n" + linea + "\n";
}

// mostrar/ocultar bloques según el tipo de medición
function aplicarTipo() {
  const t = $("f-tipo").value;
  $("bloque-archivo").classList.toggle("oculto", modo !== "cargar" || t === "manual");
  $("bloque-manual").classList.toggle("oculto", t !== "manual");
  $("bloque-reloj").classList.toggle("oculto", t === "manual");
}
$("f-tipo").addEventListener("change", () => {
  aplicarTipo();
  if ($("f-tipo").value === "manual") {
    // una medición de mano no lleva archivo: se descarta lo que se haya leído de un archivo
    archivoBytes = null; archivoHash = ""; archivoNombre = ""; $("archivo").value = ""; $("info-archivo").textContent = "";
    $("f-hardware").value = ""; $("f-bat").value = ""; $("f-ret").value = ""; $("f-desfase").value = "";
    idManual();
  }
  volcarYaml();
});

// identificador de una medición manual: MAN<serie>_<fecha>
async function idManual() {
  if (modo !== "cargar") return;
  const f = $("f-man-momento").value, serie = $("f-serie").value || "X";
  if (!f) return;
  $("f-id").dataset.base = `MAN${serie}_${f.slice(0, 16).replace(/[-:]/g, "")}`;
  await asignarId();
  volcarYaml();
}
$("f-man-momento").addEventListener("change", idManual);
