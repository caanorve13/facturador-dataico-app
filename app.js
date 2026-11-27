/* Facturador (versión GitHub): la página vive en GitHub Pages y habla con el repositorio privado.
   El Excel se sube a la rama «datos»; GitHub Actions lo lee y crea los borradores en Dataico. */
const REPO = 'caanorve13/facturador-dataico';
const API = 'https://api.github.com';
const $ = id => document.getElementById(id);
const pesos = n => '$' + Math.round(n).toLocaleString('es-CO');
const espera = ms => new Promise(r => setTimeout(r, ms));
let ocupado = false;

/* ---------- Clave de acceso ---------- */
function clave() { return localStorage.getItem('fx_clave') || ''; }
/* Enlace de conexión …/#k=CLAVE. La clave se queda también en la dirección (#), que el navegador no envía a ningún
   servidor: así, al guardar la página como marcador o instalarla en el inicio, el ícono ya lleva la clave. */
(function leerEnlace() {
  const m = location.hash.match(/[#&]k=([^&]+)/);
  if (m) localStorage.setItem('fx_clave', decodeURIComponent(m[1]));
})();
function fijarEnUrl() {
  const k = clave();
  if (!k) return;
  history.replaceState(null, '', location.pathname + '#k=' + encodeURIComponent(k));
  // Manifiesto con la clave en start_url: «Instalar app / Agregar a inicio» abre siempre ya conectada.
  const base = location.origin + location.pathname;
  const m = {name: 'Facturador', short_name: 'Facturador', display: 'standalone', orientation: 'portrait',
    background_color: '#F6F7F4', theme_color: '#F6F7F4', scope: base, start_url: base + '#k=' + encodeURIComponent(k),
    icons: [192, 512].map(n => ({src: `${base}icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable'}))};
  const enlace = document.querySelector('link[rel=manifest]');
  if (enlace) enlace.href = URL.createObjectURL(new Blob([JSON.stringify(m)], {type: 'application/manifest+json'}));
}

async function gh(ruta, opciones = {}) {
  const r = await fetch(API + ruta, {...opciones, headers: {
    Authorization: 'Bearer ' + clave(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opciones.headers || {})}});
  if (r.status === 401 || r.status === 403 && !(r.headers.get('x-ratelimit-remaining') === '0')) {
    const e = new Error('La clave de acceso no sirve o venció.'); e.sinAcceso = true; throw e;
  }
  return r;
}

function ir(id) {
  document.querySelectorAll('.vista').forEach(v => v.classList.toggle('activa', v.id === id));
  window.scrollTo({top: 0});
  const chip = $('chip').lastElementChild; chip.textContent = clave() ? 'Conectado a GitHub' : 'Sin conectar';
}
function aviso(txt) { const t = $('toast'); t.textContent = txt; t.classList.add('ver'); setTimeout(() => t.classList.remove('ver'), 2600); }
function fallo(msg, ayuda) { $('e-msg').textContent = msg; $('e-ayuda').textContent = ayuda || ''; ocupado = false; ir('v-error'); }
function manejar(e) {
  if (e.sinAcceso) { localStorage.removeItem('fx_clave'); history.replaceState(null, '', location.pathname); return conectar('Tu clave no sirve o venció. Conecta de nuevo.'); }
  fallo('No pude hablar con GitHub.', 'Revisa tu conexión a internet e inténtalo de nuevo.');
}

/* ---------- Conectar ---------- */
function conectar(error) {
  $('c-error').hidden = !error; $('c-error').textContent = error || '';
  ir('v-conectar');
}
$('b-conectar').onclick = async () => {
  const k = $('c-clave').value.trim();
  if (!k) return;
  localStorage.setItem('fx_clave', k);
  $('b-conectar').textContent = 'Comprobando…';
  try {
    const r = await gh('/repos/' + REPO);
    const j = await r.json();
    if (!r.ok || !(j.permissions && j.permissions.push)) throw new Error('permisos');
    $('c-clave').value = ''; fijarEnUrl(); ir('v-inicio');
  } catch (e) {
    localStorage.removeItem('fx_clave');
    conectar('Esa clave no tiene acceso al Facturador. Revisa que la copiaste completa.');
  }
  $('b-conectar').textContent = 'Conectar';
};

/* ---------- Soltar archivo ---------- */
const soltar = $('soltar');
soltar.querySelector('.logo').classList.add('dibuja');
soltar.addEventListener('dragover', e => { e.preventDefault(); soltar.classList.add('sobre'); });
soltar.addEventListener('dragleave', () => soltar.classList.remove('sobre'));
soltar.addEventListener('drop', e => { e.preventDefault(); soltar.classList.remove('sobre'); if (e.dataTransfer.files[0]) subir(e.dataTransfer.files[0]); });
soltar.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('archivo').click(); } });
$('archivo').addEventListener('change', e => { if (e.target.files[0]) subir(e.target.files[0]); e.target.value = ''; });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

function aBase64(file) {
  return new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = mal; r.readAsDataURL(file); });
}
async function leerJson(ruta) {                // lee un JSON de la rama datos; null si todavía no existe
  const r = await gh(`/repos/${REPO}/contents/${ruta}?ref=datos&t=${Date.now()}`, {headers: {Accept: 'application/vnd.github.raw+json'}});
  return r.ok ? r.json() : null;
}
async function lanzar(flujo, entrada) {
  const r = await gh(`/repos/${REPO}/actions/workflows/${flujo}.yml/dispatches`, {method: 'POST', body: JSON.stringify({ref: 'main', inputs: entrada})});
  if (r.status !== 204) throw new Error('No pude iniciar el proceso (' + r.status + ')');
}

let subida = null;   // {id, nombre}
async function subir(file) {
  if (!/\.xlsx$/i.test(file.name)) return fallo('Ese archivo no es un Excel (.xlsx).', 'Guarda el archivo como Excel e inténtalo de nuevo.');
  if (!clave()) return conectar();
  ocupado = true;
  ir('v-leyendo'); $('l-txt').textContent = 'Subiendo ' + file.name + '…';
  const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    const put = await gh(`/repos/${REPO}/contents/entrada/${id}.xlsx`, {method: 'PUT', body: JSON.stringify({message: 'subida ' + id, branch: 'datos', content: await aBase64(file)})});
    if (!put.ok) throw new Error('No pude subir el archivo (' + put.status + ')');
    $('l-txt').textContent = 'Leyendo el archivo…';
    await lanzar('previa', {id, nombre: file.name});
    subida = {id, nombre: file.name};
    for (let i = 0; i < 100; i++) {            // hasta ~4 minutos
      await espera(2500);
      const j = await leerJson(`resultados/${id}-previa.json`);
      if (j) { ocupado = false; return j.error ? fallo(j.error, 'Revisa que el Excel tenga las columnas Factura, Tipo, SKU, Descripción, Cantidad y Precio unit.') : resumen(file.name, j); }
      if (i === 6) $('l-txt').textContent = 'GitHub está arrancando… un momento más';
    }
    fallo('GitHub tardó demasiado en responder.', 'Inténtalo de nuevo en un minuto.');
  } catch (e) { manejar(e); }
}

/* ---------- Resumen ---------- */
let previa = null;
function resumen(nombre, j) {
  previa = j;
  $('r-archivo').textContent = nombre;
  $('r-fecha').textContent = 'Fecha de las facturas: ' + j.fecha;
  $('r-n').textContent = j.n;
  $('r-total').textContent = pesos(j.total);
  $('r-chips').innerHTML = `<li class="borrador">Borrador: no se envía a la DIAN</li><li>${j.con_iva} con IVA</li><li>${j.omitidas.length} omitidas por regla</li>`;
  const av = [];
  j.avisos.forEach(a => av.push(`<div class="aviso">${a}</div>`));
  (j.info || []).forEach(a => av.push(`<div class="aviso info">${a}</div>`));
  j.omitidas.slice(0, 5).forEach(o => av.push(`<div class="aviso info">Omitido: ${o}</div>`));
  if (j.ya) av.push(`<div class="aviso">Este archivo ya se procesó (${j.ya.fecha}). No se puede repetir.</div>`);
  $('r-avisos').innerHTML = av.join('');
  $('r-filas').innerHTML = j.facturas.map(f =>
    `<tr><td>${f.origen}${f.con_iva ? '<span class="iva">IVA 19%</span>' : ''}</td><td class="nm">${f.productos} ${f.productos === 1 ? 'producto' : 'productos'}</td><td class="der">${pesos(f.total)}</td></tr>`).join('');
  $('b-crear').textContent = `Crear ${j.n} borradores`;
  $('b-crear').disabled = !!(j.avisos.length || j.ya);
  $('b-crear').style.opacity = $('b-crear').disabled ? .4 : 1;
  ir('v-resumen');
}
$('b-otro').onclick = () => ir('v-inicio');
$('b-nuevo').onclick = () => ir('v-inicio');
$('b-error').onclick = () => fijarEnUrl();
ir(clave() ? 'v-inicio' : 'v-conectar');

/* ---------- Crear ---------- */
$('b-crear').onclick = async () => {
  if ($('b-crear').disabled || !subida) return;
  $('b-crear').disabled = true; ocupado = true;
  $('p-log').innerHTML = ''; mostrados = 0; $('p-anillo').style.strokeDashoffset = 1; $('p-pct').textContent = '0%'; $('p-cuenta').textContent = 'Iniciando en GitHub…';
  ir('v-progreso');
  try { await lanzar('crear', {id: subida.id, nombre: subida.nombre}); } catch (e) { return manejar(e); }
  sigue(subida.id);
};
let mostrados = 0;
async function sigue(id) {
  let e;
  try { e = await leerJson(`resultados/${id}-progreso.json`); } catch (x) { if (x.sinAcceso) return manejar(x); return setTimeout(() => sigue(id), 4000); }
  if (!e) return setTimeout(() => sigue(id), 3000);
  const total = e.total || previa.n;
  $('p-anillo').style.strokeDashoffset = 1 - e.hechas / total;
  $('p-pct').textContent = Math.round(100 * e.hechas / total) + '%';
  $('p-cuenta').textContent = `${e.hechas} de ${total}`;
  const log = $('p-log');
  e.log.forEach(l => { if (!log.dataset[l]) { log.dataset[l] = 1; const li = document.createElement('li'); li.innerHTML = l.replace(/^(\S+)/, '<b>$1</b>'); log.appendChild(li); } });
  if (e.estado === 'error') return fallo(e.error, 'Se detuvo para no dejar facturas a medias. Lo que ya se creó quedó guardado como borrador en Dataico.');
  if (e.estado === 'listo') return listo(e);
  setTimeout(() => sigue(id), 3000);
}
function listo(e) {
  ocupado = false;
  $('f-n').textContent = e.hechas;
  const f = e.creadas;
  $('f-rango').textContent = f.length ? `De ${f[0].numero} a ${f[f.length - 1].numero}` : '';
  ir('v-fin');
}

/* ---------- Compartir enlace de conexión ---------- */
const dlg = $('d-compartir');
$('b-compartir').onclick = () => {
  dlg.showModal();
  const url = clave() ? location.origin + location.pathname + '#k=' + encodeURIComponent(clave()) : '';
  $('c-enlace').value = url; $('c-copiar').style.display = url ? '' : 'none';
  $('c-txt').textContent = url ? 'Ábrelo en el otro celular y queda conectado.' : 'Primero conecta este celular.';
};
$('c-cerrar').onclick = () => dlg.close();
$('c-salir').onclick = () => { localStorage.removeItem('fx_clave'); history.replaceState(null, '', location.pathname); dlg.close(); conectar(); };
$('c-copiar').onclick = async () => {
  const url = $('c-enlace').value;
  if (navigator.share) { try { await navigator.share({title: 'Facturador', url}); return; } catch (e) {} }
  try { await navigator.clipboard.writeText(url); } catch (e) { $('c-enlace').select(); document.execCommand('copy'); }
  aviso('Enlace copiado'); dlg.close();
};

/* ---------- Actualización automática de la página ---------- */
let firma = null;
async function vigila() {
  try {
    const t = Date.now();
    const partes = await Promise.all(['index.html', 'app.js', 'app.css'].map(f => fetch(f + '?t=' + t, {cache: 'no-store'}).then(r => r.text())));
    const h = partes.join('').length + ':' + partes.map(p => p.slice(-60)).join('');
    if (firma === null) firma = h;
    else if (h !== firma && !ocupado) { aviso('Actualizando…'); setTimeout(() => location.reload(), 400); return; }
  } catch (e) {}
  setTimeout(vigila, 45000);
}
vigila();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------- Arranque ---------- */
fijarEnUrl();
ir(clave() ? 'v-inicio' : 'v-conectar');
