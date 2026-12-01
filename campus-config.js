/* =====================================================================
   CAMPUS CAPACITACIÓN MARTIN — campus-config.js
   Conecta la página con la hoja maestra (Google Sheets + Apps Script).
   - Datos: claves (cifradas), frases, enlaces, calculadoras, textos, avisos.
   - Temas festivos: animaciones, gorro del logo, decoración del banner.
   - Panel master: botón "Configurar campus" tras ingresar la clave master (o Ctrl+Shift+M, o #master).
   Si la hoja no responde, la página sigue funcionando con sus datos locales.
   Versión 9: Editor visual con pestaña «Texto»: toca cualquier texto del campus y cámbialo (se guarda con la plantilla).
   Versión 8: Editor visual más dinámico: pestañas (Color, Imagen, Esquinas, Animación, Columnas), barras que se ocultan con flechas, panel que se estira, botón «Ver como», deshacer/rehacer, quitar cada cambio aplicado, esquinas con vista previa y 10 animaciones nuevas.
   Versión 7: «Mis plantillas» (estado, probar, encender/apagar, duplicar, borrar) y subida de imagen/GIF desde el equipo en el Editor visual.
   Versión 6b: el Editor visual también abre y guarda los temas festivos existentes (fechas, música, textos y estilos).
   Versión 6: Editor visual (tocar y cambiar color/imagen) y plantillas guardadas en la hoja Temas (columna estilos).
   Versión 5b: en mantenimiento no suena la música y hay botón «Volver al inicio».
   Versión 5: el mantenimiento ya no tapa la bienvenida (login); aparece solo al entrar al campus, con título, mensaje e imagen/GIF editables desde el Panel master.
   Versión 4: los temas pueden cambiar costados, separadores e imagen de fondo del banner; la etiqueta del banner conserva su diseño.
   Versión 3: el botón de animaciones va en la pila de abajo a la izquierda (siempre visible) y el master puede entrar al campus (Campus.setMaster).
   Versión 2: el Panel master edita claves, frases, botones, secciones, calculadoras,
   contactos, avisos, temas, textos, música e imágenes (requiere Code.gs v2).
   ===================================================================== */
(function () {
  'use strict';

  /* >>>>>> PEGA AQUÍ la URL de tu app web (termina en /exec) <<<<<< */
  var API_URL = 'https://script.google.com/macros/s/AKfycbwnjOEtRnbtx8Z5C7A6GcuBcnUvotPCiwAFOXRzmLF-hQT7xeGflLweUx9gZMR-9cWS/exec';

  var SAL = 'martin-campus-2026';              // igual que en Code.gs y en el HTML
  var CACHE_KEY = 'campus_cache_v1';
  var PREV_KEY = 'campus_preview_v1';
  var FX_KEY = 'campus_fx_user';

  var DATA = null, hooks = null, ORIG = null, claveMaster = '';
  var hasDOM = typeof document !== 'undefined';

  /* ------------------------- utilidades ------------------------- */
  function si(v, def) {
    if (v === undefined || v === null || v === '') return !!def;
    return /^(si|sí|s|true|1|x)$/i.test(String(v).trim());
  }
  function num(v, d) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? d : n; }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function urlSegura(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^(https?:\/\/|\.{0,2}\/|[\w-]+\.html?(\?|#|$))/i.test(u)) return esc(u);
    return '';
  }
  function colorOk(c) { return /^#[0-9a-f]{3,8}$/i.test(String(c || '').trim()) ? String(c).trim() : ''; }
  function porOrden(a, b) { return num(a.orden, 999) - num(b.orden, 999); }

  /* ------------------------- fechas y reglas ------------------------- */
  // "MM-DD"  |  "nD-MM" (n-ésimo domingo del mes)  |  "nD-MM:+k" / ":-k" (desfase en días)
  function parseRegla(txt, anio) {
    txt = String(txt || '').trim();
    if (!txt) return null;
    var m = txt.match(/^(\d{1,2})-(\d{1,2})$/);
    if (m) return new Date(anio, +m[1] - 1, +m[2]);
    m = txt.match(/^(\d)D-(\d{1,2})(?::([+-]?\d+))?$/i);
    if (m) {
      var n = +m[1], mes = +m[2] - 1, off = +(m[3] || 0);
      var first = new Date(anio, mes, 1);
      var delta = (7 - first.getDay()) % 7;
      return new Date(anio, mes, 1 + delta + (n - 1) * 7 + off);
    }
    return null;
  }
  function dia0(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function enRango(t, hoy) {
    var y = hoy.getFullYear();
    var ini = parseRegla(t.inicio, y), fin = parseRegla(t.fin, y);
    if (!ini || !fin) return false;
    var h = dia0(hoy);
    if (ini <= fin) return h >= ini && h <= fin;
    return h >= ini || h <= fin;              // cruza el año (ej. 12-27 a 01-03)
  }
  function temaDeFecha(temas, hoy) {
    var mejor = null;
    (temas || []).forEach(function (t) {
      if (!si(t.activo, true) || !enRango(t, hoy)) return;
      if (!mejor || num(t.prioridad, 1) > num(mejor.prioridad, 1)) mejor = t;
    });
    return mejor;
  }
  function diaDelAnio(hoy) {
    return Math.floor((dia0(hoy) - new Date(hoy.getFullYear(), 0, 0)) / 86400000);
  }
  function mmdd(hoy) {
    return ('0' + (hoy.getMonth() + 1)).slice(-2) + '-' + ('0' + hoy.getDate()).slice(-2);
  }

  /* ------------------------- tema activo ------------------------- */
  function leerPrev() {
    if (!hasDOM) return null;
    try { return JSON.parse(localStorage.getItem(PREV_KEY) || 'null'); } catch (e) { return null; }
  }
  function resolverTema(d, hoy) {
    var cfg = d.config || {};
    var prev = leerPrev();
    var temas = d.temas || [];
    function porId(id) { return temas.filter(function (t) { return t.id === id; })[0] || null; }
    if (prev) return prev.tema ? porId(prev.tema) : null;
    var modo = String(cfg.modo_tema || 'auto').toLowerCase();
    if (modo === 'ninguno') return null;
    if (modo === 'manual') return porId(cfg.tema_manual);
    return temaDeFecha(temas, hoy);
  }
  function animacionesOn(d) {
    var cfg = d.config || {};
    var prev = leerPrev();
    var on = si(cfg.animaciones, true);
    if (prev && prev.anim !== undefined) on = !!prev.anim;
    return on;
  }
  function intensidad(d) {
    var prev = leerPrev();
    if (prev && prev.intensidad) return num(prev.intensidad, 100);
    return num((d.config || {}).intensidad, 100);
  }

  /* ------------------------- frase del día ------------------------- */
  function frases(d, tema, hoy) {
    var lista = (d.frases || []).filter(function (f) { return si(f.activa, true) && f.frase; });
    var hoyKey = mmdd(hoy);
    var fija = lista.filter(function (f) { return f.fecha && f.fecha === hoyKey; });
    var id = tema ? tema.id : '';
    var delTema = id ? lista.filter(function (f) { return f.tema === id; }) : [];
    var generales = lista.filter(function (f) { return !f.tema || f.tema === 'todos'; });
    var pool = delTema.length ? delTema.concat(generales) : generales;
    if (!pool.length) pool = lista;
    var pick = '';
    if (fija.length) pick = fija[0].frase;
    else if (pool.length) {
      // Si el tema tiene frases propias, se rotan entre ellas; si no, entre las generales
      var base = delTema.length ? delTema : pool;
      pick = base[diaDelAnio(hoy) % base.length].frase;
    }
    return { pool: pool.map(function (f) { return f.frase; }), dia: pick };
  }

  /* ------------------------- construir datos para el HTML ------------------------- */
  function item(r) {
    var o = { t: esc(r.texto), k: r.icono || 'file', u: urlSegura(r.url) };
    if (si(r.clave, false)) o.pw = 1;
    var f = parseInt(r.destacado, 10);
    if (f === 1 || f === 2) o.f = f;
    if (r.abre === 'calc' || r.abre === 'mas') { o.o = r.abre; o.u = ''; delete o.pw; }
    return o;
  }
  function build(d, tema, hoy) {
    var cfg = d.config || {};
    var out = {};
    var en = (d.enlaces || []).filter(function (r) { return si(r.activo, true) && r.texto; }).sort(porOrden);

    out.TIENDA = en.filter(function (r) { return r.seccion === 'tienda'; }).map(item);

    var secs = (d.secciones || []).filter(function (s) { return si(s.activo, true); }).sort(porOrden);
    out.SEC = {}; out.HOME = []; out.INFER = [];
    secs.forEach(function (s) {
      var o = { t: esc(s.titulo), d: esc(s.descripcion), k: s.icono || 'file', p: Math.max(0, Math.min(5, parseInt(s.paleta, 10) || 0)), g: [] };
      var u = urlSegura(s.url); if (u) o.u = u;
      if (s.descripcion_inicio) o.dh = esc(s.descripcion_inicio);
      var grupos = [], idx = {};
      en.filter(function (r) { return r.seccion === s.id; }).forEach(function (r) {
        var h = r.grupo || '';
        if (!(h in idx)) { idx[h] = grupos.length; grupos.push(h ? { h: esc(h), i: [] } : { i: [] }); }
        grupos[idx[h]].i.push(item(r));
      });
      o.g = grupos;
      out.SEC[s.id] = o;
      if (s.ubicacion === 'inicio') out.HOME.push(s.id);
      else if (s.ubicacion === 'inferior') out.INFER.push(s.id);
    });

    var cal = (d.calculadoras || []).filter(function (c) { return si(c.activo, true) && c.nombre; }).sort(porOrden);
    var PAL = ['#00a047', '#8a3fe0', '#1e63e0', '#19b5f0', '#e02020', '#8b5a3c', '#e0189b', '#14b8a6', '#f07d00', '#ff7eb6', '#f5c400'];
    out.CALC = cal.map(function (c) { return [esc(c.nombre), esc(c.imagen_url || ''), urlSegura(c.url)]; });
    out.CCOL = cal.map(function (c, n) { return colorOk(c.color) || PAL[n % PAL.length]; });
    out.CALC_PIE = esc(cfg.calc_pie || '');
    out.CONTACTOS = (d.contactos || []).filter(function (c) { return si(c.activo, true) && c.nombre; }).sort(porOrden)
      .map(function (c) { return [esc(c.nombre), esc(c.detalle || 'Escribir por WhatsApp'), urlSegura(c.url)]; });
    out.MAS_TXT = [esc(cfg.mas_texto_1 || ''), esc(cfg.mas_texto_2 || '')];

    var fr = frases(d, tema, hoy);
    out.MENSAJES = fr.pool; out.FRASE_DIA = fr.dia;
    out.MODO_FRASE = String(cfg.frase_modo || 'dia').toLowerCase() === 'aleatoria' ? 'aleatoria' : 'dia';

    out.PIN_H = cfg.pin_hash || '';
    out.CLAVE_H = cfg.clave_simuladores_hash || '';
    out.MUSICA = (tema && tema.musica_url) || cfg.musica_url || '';
    var v = num(cfg.volumen_inicial, NaN); out.VOL = isNaN(v) ? null : Math.max(0, Math.min(1, v));
    return out;
  }

  /* ------------------------- SHA-256 (misma fórmula que Code.gs) ------------------------- */
  function sha(s) {
    var enc = new TextEncoder().encode(SAL + ':' + s);
    return crypto.subtle.digest('SHA-256', enc).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }

  /* =====================================================================
     DE AQUÍ PARA ABAJO SOLO SE EJECUTA EN EL NAVEGADOR
     ===================================================================== */
  var CSS = [
    '#campus-fx{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60}',
    '.campus-logo{position:relative;display:inline-block;line-height:0;flex:none}',
    '.gcard .campus-logo{display:block;width:fit-content;margin:0 auto 18px}.gcard .campus-logo img{margin:0!important}',
    '.campus-hat{position:absolute;pointer-events:none;z-index:2;transform-origin:50% 100%;filter:drop-shadow(0 2px 2px rgba(0,0,0,.25))}',
    '.campus-hat svg,.campus-hat img{height:100%;width:auto;display:block}',
    '.campus-deco{position:absolute;left:0;right:0;top:0;height:60px;pointer-events:none;z-index:1;overflow:hidden}',
    '.campus-deco svg{width:100%;height:100%;display:block}',
    '@keyframes campus-tw{0%,100%{opacity:1}50%{opacity:.3}}',
    '.campus-bulb{animation:campus-tw 1.8s ease-in-out infinite}',
    '#campus-aviso{display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 44px 8px 16px;color:#fff;font:600 .85rem/1.35 var(--f,system-ui);text-align:center;position:relative}',
    '#campus-aviso a{color:#fff;text-decoration:underline}',
    '#campus-aviso button{position:absolute;right:10px;top:50%;transform:translateY(-50%);border:0;background:rgba(255,255,255,.25);color:#fff;width:24px;height:24px;border-radius:50%;cursor:pointer}',
    '#campus-fxbtn{position:relative;display:grid;place-items:center}',
    '#campus-fxbtn.solo{position:fixed;left:12px;bottom:calc(130px + env(safe-area-inset-bottom,0px));z-index:61;width:44px;height:44px;border-radius:50%;border:1.5px solid var(--bd,#e0e7e1);background:var(--card,#fff);color:var(--o,#f07d00);cursor:pointer;box-shadow:0 8px 18px -10px rgba(0,0,0,.45)}',
    '#campus-fxbtn svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#campus-fxbtn.off{opacity:.6}',
    '#campus-fxbtn.off:after{content:"";position:absolute;width:26px;height:2px;border-radius:2px;background:currentColor;transform:rotate(-45deg)}',
    '#campus-prev{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:350;background:#222;color:#fff;padding:8px 14px;border-radius:999px;font:600 .8rem var(--f,system-ui);display:flex;gap:10px;align-items:center;box-shadow:0 8px 20px rgba(0,0,0,.35)}',
    '#campus-prev button{border:0;border-radius:999px;background:var(--o,#f07d00);color:#fff;padding:4px 10px;font:700 .75rem var(--f,system-ui);cursor:pointer}',
    '#campus-mant,#campus-mant-prev{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:24px;text-align:center;color:#fff;overflow-y:auto;background:linear-gradient(135deg,var(--gd,#06502a),var(--g,#00963f));font-family:var(--f,system-ui)}',
    '#campus-mant-prev{z-index:500}',
    '.cmt-box{display:flex;flex-direction:column;align-items:center;gap:14px;max-width:460px;width:100%}',
    '.cmt-img{display:block;max-width:100%;max-height:42vh;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.28);object-fit:contain}',
    '.cmt-box h2{margin:0;font-size:1.6rem;line-height:1.2}.cmt-box p{margin:0;opacity:.92;white-space:pre-line;line-height:1.45}',
    '.cmt-x{margin-top:6px;padding:10px 20px;border:0;border-radius:999px;background:#fff;color:#06502a;font:700 .9rem system-ui;cursor:pointer}',
    '#campus-master{position:fixed;inset:0;z-index:400;display:grid;place-items:center;padding:16px;background:rgba(3,30,16,.62);backdrop-filter:blur(4px);font-family:var(--f,system-ui)}',
    '.cm-box{width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--card,#fff);color:var(--tx,#17261d);border-radius:20px;box-shadow:0 30px 60px -20px rgba(0,0,0,.5)}',
    '.cm-h{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:var(--o,#f07d00);color:#fff;border-radius:20px 20px 0 0;position:sticky;top:0}',
    '.cm-h b{font-size:1.05rem}.cm-x{border:0;background:rgba(255,255,255,.25);color:#fff;width:30px;height:30px;border-radius:50%;cursor:pointer}',
    '.cm-b{padding:16px 18px 20px;display:grid;gap:10px}',
    '.cm-b label{font-size:.78rem;font-weight:700;color:var(--mu,#66756b)}',
    '.cm-b select,.cm-b input[type=text],.cm-b input[type=password],.cm-b textarea{width:100%;box-sizing:border-box;padding:9px 11px;border:1.5px solid var(--bd,#e0e7e1);border-radius:10px;background:var(--bg,#fff);color:var(--tx,#17261d);font:500 .9rem var(--f,system-ui)}',
    '.cm-b h4{margin:6px 0 0;font-size:.85rem;color:var(--g,#00963f);text-transform:uppercase;letter-spacing:.06em}',
    '.cm-row{display:flex;gap:8px;flex-wrap:wrap}',
    '.cm-b button.cm-btn{flex:1;min-width:120px;padding:10px 12px;border-radius:12px;border:1.5px solid var(--bd,#e0e7e1);background:var(--card,#fff);color:var(--tx,#17261d);font:700 .82rem var(--f,system-ui);cursor:pointer}',
    '.cm-b button.cm-pri{background:var(--o,#f07d00);border-color:var(--o,#f07d00);color:#fff}',
    '.cm-b input[type=date]{box-sizing:border-box;padding:8px 8px;border:1.5px solid var(--bd,#e0e7e1);border-radius:10px;background:var(--bg,#fff);color:var(--tx,#17261d);font:500 .85rem var(--f,system-ui)}',
    '.cm-st{margin:0;padding:9px 11px;border-radius:10px;background:rgba(0,150,63,.1);font-size:.82rem}',
    '.cm-msg{min-height:1.2em;font-size:.8rem;font-weight:600}.cm-msg.err{color:#d12a2a}.cm-msg.ok{color:#0a8a3e}',
    '.cm-sw{display:flex;align-items:center;gap:8px;color:var(--tx,#17261d)!important;font-size:.9rem!important}',
    '.cm-d{border:1.5px solid var(--bd,#e0e7e1);border-radius:12px;overflow:hidden}',
    '.cm-d>summary{cursor:pointer;padding:11px 14px;font:700 .88rem var(--f,system-ui);background:rgba(0,150,63,.07);list-style:none}',
    '.cm-d>summary::-webkit-details-marker{display:none}.cm-d>summary::before{content:"";display:inline-block;width:6px;height:6px;margin:0 11px 1px 3px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);transition:transform .15s}',
    '.cm-d[open]>summary::before{transform:rotate(45deg)}',
    '.cm-dc{padding:12px 14px 14px;display:grid;gap:8px}',
    '.cm-h2{display:block;font-size:.72rem;color:var(--mu,#66756b);line-height:1.3;margin-top:-4px}',
    '.cm-r{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1.5px solid var(--bd,#e0e7e1);border-radius:10px}',
    '.cm-r.off{opacity:.5}.cm-rt{min-width:0;flex:1}.cm-rt b{display:block;font-size:.82rem;font-weight:600;overflow:hidden;text-overflow:ellipsis}',
    '.cm-rt small{display:block;font-size:.7rem;color:var(--mu,#66756b)}',
    '.cm-ra{display:flex;gap:4px;flex:none}.cm-ra button{border:1.5px solid var(--bd,#e0e7e1);background:var(--card,#fff);color:var(--tx,#17261d);border-radius:8px;width:30px;height:30px;cursor:pointer;font-size:.85rem}',
    '.cm-form{display:grid;gap:8px;padding:12px;border:1.5px solid var(--o,#f07d00);border-radius:12px}',
    '.cm-bar{position:sticky;bottom:0;background:var(--card,#fff);border-top:1px solid var(--bd,#e0e7e1);padding:8px 18px;border-radius:0 0 20px 20px}',
    '.cm-bar .cm-msg{min-height:1.3em}',
    '#campus-master [hidden]{display:none!important}',
    '.cm-box.cm-wide{max-width:1080px;height:min(780px,92vh);display:flex;flex-direction:column;overflow:hidden}',
    '.cm-wide .cm-h{flex:none;position:static}',
    '.cm-h small{display:block;font-size:.72rem;font-weight:500;opacity:.92;margin-top:1px}',
    '.cm-wrap{flex:1;min-height:0;display:grid;grid-template-columns:232px minmax(0,1fr)}',
    '.cm-nav{overflow:auto;padding:12px 10px 16px;background:rgba(0,150,63,.05);border-right:1px solid var(--bd,#e0e7e1)}',
    '.cm-ng{margin:14px 8px 4px;font-size:.66rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase;color:var(--mu,#66756b)}',
    '.cm-ng:first-child{margin-top:2px}',
    '.cm-nav button.cm-nv{display:flex;align-items:center;gap:9px;width:100%;box-sizing:border-box;padding:9px 10px;margin:2px 0;border:0;border-radius:11px;background:transparent;color:var(--tx,#17261d);font:600 .85rem var(--f,system-ui);text-align:left;cursor:pointer}',
    '.cm-nav button.cm-nv:hover{background:rgba(0,150,63,.1)}',
    '.cm-nav button.cm-nv.on{background:var(--o,#f07d00);color:#fff;box-shadow:0 6px 14px -8px rgba(240,125,0,.9)}',
    '.cm-ico{flex:none;width:22px;display:grid;place-items:center}',
    '#campus-master svg,#campus-aviso svg{display:block;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '.cm-x,.cm-ra button,#campus-aviso button{display:grid;place-items:center;padding:0}',
    '.cm-b button.cm-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px}',
    '.cm-nt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.cm-bd{flex:none;min-width:20px;padding:1px 6px;border-radius:999px;background:rgba(0,0,0,.08);font-size:.7rem;text-align:center}',
    '.cm-bd:empty{display:none}.cm-nv.on .cm-bd{background:rgba(255,255,255,.28)}',
    '.cm-nv.dirty::after{content:"";width:8px;height:8px;border-radius:50%;background:#e0a100;flex:none}',
    '.cm-main{overflow:auto;min-height:0;padding:18px 22px 26px;align-content:start}',
    '.cm-pane{display:grid;gap:14px;align-content:start}.cm-pane[hidden]{display:none}',
    '.cm-ph h3{margin:0;font-size:1.15rem}.cm-ph p{margin:3px 0 0;font-size:.82rem;color:var(--mu,#66756b)}',
    '.cm-phr{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}',
    '.cm-b .cm-phr button.cm-btn{flex:none;min-width:0;padding:9px 16px}',
    '.cm-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}',
    '.cm-card{display:grid;gap:8px;padding:14px;border:1.5px solid var(--bd,#e0e7e1);border-radius:14px;background:var(--card,#fff);align-content:start}',
    '.cm-card h4{margin:0}.cm-span{grid-column:1/-1}.cm-sec h4{margin:0 0 4px}',
    '.cm-f{display:grid;gap:4px;align-content:start}',
    '.cm-b input.chg,.cm-b textarea.chg{border-color:var(--o,#f07d00)!important;background:rgba(240,125,0,.07)!important}',
    '.cm-sticky{position:sticky;bottom:0;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1.5px solid var(--bd,#e0e7e1);border-radius:14px;background:var(--card,#fff);box-shadow:0 -10px 20px -14px rgba(0,0,0,.35)}',
    '.cm-b .cm-sticky button.cm-btn{flex:none;min-width:150px}',
    '.cm-tools{display:flex;gap:10px;flex-wrap:wrap}.cm-tools input{flex:1;min-width:180px}.cm-b .cm-tools select{flex:none;width:auto;max-width:240px}',
    '.cm-split{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:16px;align-items:start}',
    '.cm-list{display:grid;gap:7px;align-content:start}.cm-cnt{margin:0;font-size:.74rem;color:var(--mu,#66756b)}',
    '.cm-fcol{position:sticky;top:0}.cm-fcol .cm-form{max-height:calc(min(780px,92vh) - 220px);overflow:auto}',
    '.cm-form>.cm-row:last-child{position:sticky;bottom:-12px;margin:0 -12px -12px;padding:10px 12px;background:var(--card,#fff);border-top:1px solid var(--bd,#e0e7e1);border-radius:0 0 12px 12px}',
    '.cm-empty{display:grid;gap:4px;padding:24px 16px;border:1.5px dashed var(--bd,#e0e7e1);border-radius:14px;text-align:center;font-size:.82rem;color:var(--mu,#66756b)}.cm-empty b{color:var(--tx,#17261d)}',
    '.cm-r{cursor:pointer}.cm-r:hover{border-color:var(--g,#00963f)}.cm-r.sel{border-color:var(--o,#f07d00);background:rgba(240,125,0,.07)}.cm-rt b{white-space:nowrap}',
    '.cm-pill{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;background:rgba(0,0,0,.08);font-size:.62rem;font-weight:700;vertical-align:middle}',
    '.cm-prv{max-width:220px;max-height:140px;border-radius:12px;border:1.5px solid var(--bd,#e0e7e1);object-fit:contain}',
    '.cm-gal{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}',
    '.cm-th{display:grid;gap:4px;padding:6px;border:1.5px solid var(--bd,#e0e7e1);border-radius:12px;background:var(--card,#fff);cursor:pointer;font:600 .68rem var(--f,system-ui);color:var(--tx,#17261d);text-align:center}.cm-th:hover{border-color:var(--o,#f07d00)}',
    '.cm-th img{width:100%;height:76px;object-fit:cover;border-radius:8px;background:rgba(0,0,0,.05)}.cm-th span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.cm-wide .cm-bar{flex:none;position:static;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 18px;border-radius:0}',
    '.cm-bar .cm-msg{flex:1;min-width:0}.cm-bar .cm-row{flex:none;flex-wrap:nowrap}.cm-b.cm-bar button.cm-btn{flex:none;min-width:0;padding:8px 12px}',
    '@media (max-width:760px){#campus-master{padding:0}.cm-box.cm-wide{max-width:100%;height:100%;border-radius:0}.cm-wide .cm-h{border-radius:0}.cm-wrap{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}.cm-nav{display:flex;gap:6px;overflow-x:auto;padding:8px;border-right:0;border-bottom:1px solid var(--bd,#e0e7e1)}.cm-ng{display:none}.cm-nav button.cm-nv{flex:none;width:auto;margin:0}.cm-bd{display:none}.cm-main{padding:14px 14px 22px}.cm-g2,.cm-split{grid-template-columns:minmax(0,1fr)}.cm-fcol{position:static}.cm-fcol .cm-form{max-height:none}.cm-wide .cm-bar{padding:8px 12px}.cm-b.cm-bar button.cm-btn{padding:8px 9px;font-size:.76rem}}'
  ].join('\n');

  function $(id) { return document.getElementById(id); }
  /* Íconos SVG (no dependen de emojis ni de fuentes del equipo) */
  var IC = {
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    tema: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.6 0-.5-.2-.8-.4-1.1-.3-.4-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.6-9-7.6z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15.5" cy="7.5" r="1"/>',
    textos: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    imgs: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/>',
    frases: '<path d="M12 20.5s-8-4.7-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3c0 5.8-8 10.5-8 10.5z"/>',
    enlaces: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    secciones: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5z"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 5v4h4M4 13a8 8 0 0 0 14.5 4M20 19v-4h-4"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/>',
    up: '<path d="M12 19V6M6 12l6-6 6 6"/>',
    dn: '<path d="M12 5v13M6 12l6 6 6-6"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
  };
  function ico(n, z) {
    z = z || 16;
    return '<svg viewBox="0 0 24 24" width="' + z + '" height="' + z + '" aria-hidden="true" focusable="false">' + (IC[n] || '') + '</svg>';
  }
  function inyectarCSS() {
    if ($('campus-css')) return;
    var s = document.createElement('style'); s.id = 'campus-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ------------------------- textos del sitio ------------------------- */
  function guardarOriginales() {
    if (ORIG) return;
    var h = document.querySelector('header img'), hi = document.querySelector('.hero-img');
    var tag = document.querySelector('.hero-tag'), hero = document.querySelector('.hero');
    ORIG = {
      logo: h ? h.src : '', heroImg: hi ? hi.src : '',
      tagBg: tag ? tag.style.background : '', hero: hero ? hero.style.background : ''
    };
  }
  function setTxt(sel, txt) { var el = document.querySelector(sel); if (el && txt) el.textContent = txt; }
  function aplicarTextos(d, tema) {
    var c = d.config || {};
    setTxt('.hero h2', (tema && tema.hero_titulo) || c.hero_titulo);
    setTxt('.hero > .hero-in > p', (tema && tema.hero_subtitulo) || c.hero_subtitulo);
    setTxt('#gt', c.gate_titulo);
    setTxt('#gf p', c.gate_texto);
    var t1 = document.querySelector('#home > .ttl:nth-child(1)'), t2 = document.querySelector('#home > .ttl:nth-child(3)');
    if (t1 && c.titulo_tienda && t1.firstChild) t1.firstChild.nodeValue = c.titulo_tienda;
    if (t2 && c.titulo_formacion && t2.firstChild) t2.firstChild.nodeValue = c.titulo_formacion;
    var f = document.querySelector('footer');
    if (f && (c.footer_titulo || c.footer_sedes)) {
      f.textContent = '';
      var b = document.createElement('b'); b.textContent = c.footer_titulo || ''; f.appendChild(b);
      f.appendChild(document.createElement('br')); f.appendChild(document.createTextNode(c.footer_sedes || ''));
    }
    // Menú superior: usa el título y el enlace de las Secciones (así no queda fijo en el HTML)
    var sec = {}; (d.secciones || []).forEach(function (s) { sec[s.id] = s; });
    function navTxt(btn, txt) {
      if (!btn || !txt) return;
      for (var i = btn.childNodes.length - 1; i >= 0; i--) {
        var n = btn.childNodes[i];
        if (n.nodeType === 3 && n.nodeValue.trim()) { if (n.nodeValue.trim().toLowerCase() !== String(txt).toLowerCase()) n.nodeValue = txt; return; }
      }
    }
    if (sec.ingreso) navTxt(document.querySelector('header nav button[data-open="ingreso"]'), sec.ingreso.titulo);
    if (sec.escuela) navTxt(document.querySelector('header nav button[data-open="escuela"]'), sec.escuela.titulo);
    if (sec.eval) {
      var be = document.querySelector('header nav button[data-u]');
      if (be) { navTxt(be, sec.eval.titulo); var ue = urlSegura(sec.eval.url); if (ue) be.setAttribute('data-u', sec.eval.url); }
    }
    // Logo alternativo
    if (c.logo_imagen_url) {
      var imgs = document.querySelectorAll('header img, #gf img, #gf .campus-logo img');
      Array.prototype.forEach.call(imgs, function (i) { if (i.src !== c.logo_imagen_url) i.src = c.logo_imagen_url; });
    }
  }

  /* ------------------------- aviso y mantenimiento ------------------------- */
  function aviso(d, hoy) {
    var viejo = $('campus-aviso'); if (viejo) viejo.remove();
    var a = (d.avisos || []).filter(function (x) { return si(x.activo, false) && x.texto && enRango(x, hoy); })[0];
    if (!a) return;
    try { if (sessionStorage.getItem('aviso_' + a.id) === '1') return; } catch (e) {}
    var div = document.createElement('div'); div.id = 'campus-aviso';
    div.style.background = colorOk(a.color) || '#f07d00';
    div.appendChild(document.createTextNode(a.texto + ' '));
    var u = urlSegura(a.enlace);
    if (u) { var l = document.createElement('a'); l.href = a.enlace; l.target = '_blank'; l.rel = 'noopener'; l.textContent = 'Ver más'; div.appendChild(l); }
    var x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar aviso'); x.innerHTML = ico('x', 14);
    x.onclick = function () { try { sessionStorage.setItem('aviso_' + a.id, '1'); } catch (e) {} div.remove(); };
    div.appendChild(x);
    var h = document.querySelector('header'); if (h) h.insertAdjacentElement('afterend', div);
  }
  /* Imagen o GIF de la pantalla de mantenimiento: acepta el nombre de una imagen subida, un enlace https o un enlace de Drive (el GIF conserva su animación) */
  function urlImgMant(d, v) {
    v = String(v || '').trim();
    if (!v) return '';
    var u = String((d.imagenes || {})[v] || (d.imagenes || {})[v.toLowerCase()] || v);
    var m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^#]*?id=|thumbnail\?id=)([\w-]+)/);
    if (m) return 'https://lh3.googleusercontent.com/d/' + m[1];
    return /^https:\/\//i.test(u) ? u : '';
  }
  function pantallaMant(d, cfg, previa) {
    var div = document.createElement('div');
    div.id = previa ? 'campus-mant-prev' : 'campus-mant';
    var box = document.createElement('div'); box.className = 'cmt-box';
    var src = urlImgMant(d, cfg.mantenimiento_imagen);
    if (src) {
      var im = document.createElement('img'); im.className = 'cmt-img'; im.alt = ''; im.src = src;
      im.onerror = function () { im.remove(); };
      box.appendChild(im);
    }
    var h = document.createElement('h2'); h.textContent = cfg.mantenimiento_titulo || 'Campus en mantenimiento';
    var p = document.createElement('p'); p.textContent = cfg.mantenimiento_mensaje || 'Estamos mejorando el campus. Vuelve en unos minutos.';
    box.appendChild(h); box.appendChild(p);
    var x = document.createElement('button'); x.type = 'button'; x.className = 'cmt-x';
    if (previa) {
      x.textContent = 'Cerrar vista previa';
      x.onclick = function () { div.remove(); };
    } else {
      x.textContent = 'Volver al inicio';
      x.onclick = function () {
        try { sessionStorage.removeItem('dni'); } catch (e) {}
        location.replace(location.pathname + location.search);   // recarga y deja la pantalla de bienvenida
      };
    }
    box.appendChild(x);
    div.appendChild(box); document.body.appendChild(div);
    return div;
  }
  /* Vista previa para el master (no depende de que el mantenimiento esté activo) */
  function previaMantenimiento(d, cfg) {
    var v = $('campus-mant-prev'); if (v) v.remove();
    pantallaMant(d || {}, cfg || {}, true);
  }
  /* Con el campus en mantenimiento no debe sonar la música (el master queda exento) */
  function mantActiva() {
    var master = false; try { master = sessionStorage.getItem('campus_master') === '1'; } catch (e) {}
    return !!DATA && si((DATA.config || {}).mantenimiento, false) && !master && location.hash !== '#master';
  }
  var audiosVistos = [];
  if (hasDOM && window.HTMLMediaElement && !HTMLMediaElement.prototype.__campusMant) {
    var playOrig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (audiosVistos.indexOf(this) < 0) audiosVistos.push(this);
      if (mantActiva()) { try { this.pause(); } catch (e) {} return Promise.resolve(); }
      return playOrig.apply(this, arguments);
    };
    HTMLMediaElement.prototype.__campusMant = true;
  }
  function silenciar() { if (mantActiva()) audiosVistos.forEach(function (a) { try { a.pause(); } catch (e) {} }); }
  /* La bienvenida (login) siempre se ve. El mantenimiento solo aparece cuando la persona ya entró al campus. */
  function yaEntro() { return hasDOM && document.body && !document.body.classList.contains('locked'); }
  function mantenimiento(d) {
    var viejo = $('campus-mant');
    var master = false; try { master = sessionStorage.getItem('campus_master') === '1'; } catch (e) {}
    var cfg = (d && d.config) || {};
    silenciar();
    if (!si(cfg.mantenimiento, false) || master || location.hash === '#master' || !yaEntro()) { if (viejo) viejo.remove(); return; }
    var sig = [cfg.mantenimiento_titulo, cfg.mantenimiento_mensaje, cfg.mantenimiento_imagen].join('|');
    if (viejo && viejo.getAttribute('data-sig') === sig) return;   // sin cambios: no se recarga el GIF
    if (viejo) viejo.remove();
    pantallaMant(d, cfg, false).setAttribute('data-sig', sig);
  }
  /* Al pasar la bienvenida (el cuerpo deja de estar "locked") se muestra el mantenimiento si está activo */
  function vigilarIngreso() {
    if (!hasDOM || vigilarIngreso.on) return;
    var iniciar = function () {
      if (!document.body || vigilarIngreso.on) return;
      vigilarIngreso.on = true;
      var antes = yaEntro();
      new MutationObserver(function () {
        var ahora = yaEntro();
        if (ahora !== antes) { antes = ahora; if (DATA) mantenimiento(DATA); }
      }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    };
    if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
  }

  /* ------------------------- gorros ------------------------- */
  var HATS = {
    santa: '<svg viewBox="0 0 120 100" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M14 76C14 40 38 10 72 12c20 1 34 12 38 32L96 76z" fill="#d7263d"/>' +
      '<path d="M72 12c20 1 34 12 38 32L96 76H84c12-20 8-46-12-64z" fill="#a8142b" opacity=".55"/>' +
      '<circle cx="110" cy="46" r="12" fill="#fff" stroke="#cfd6d1" stroke-width="2"/>' +
      '<rect x="6" y="68" width="96" height="26" rx="13" fill="#fff" stroke="#cfd6d1" stroke-width="2"/></svg>',
    bruja: '<svg viewBox="0 0 120 100" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M62 4c4 10 14 14 20 14-6 4-10 8-12 14-4 14 6 30 16 38H30c10-8 20-24 20-40 0-12 8-18 12-26z" fill="#3b1a63"/>' +
      '<path d="M40 56h40l4 10H36z" fill="#f07d00"/><rect x="55" y="57" width="10" height="8" rx="1" fill="#ffd166"/>' +
      '<ellipse cx="60" cy="76" rx="54" ry="12" fill="#2a1048"/></svg>'
  };
  function envolverLogo(img) {
    if (!img) return null;
    var p = img.parentElement;
    if (p && p.classList.contains('campus-logo')) return p;
    var w = document.createElement('span'); w.className = 'campus-logo';
    img.parentNode.insertBefore(w, img); w.appendChild(img);
    return w;
  }
  function quitarGorros() {
    Array.prototype.forEach.call(document.querySelectorAll('.campus-hat'), function (n) { n.remove(); });
  }
  function ponerGorro(tema) {
    quitarGorros();
    if (!tema) return;
    var g = String(tema.gorro || '').trim();
    if (!g || /^ning/i.test(g)) return;
    var logos = [document.querySelector('header img'), document.querySelector('#gf img')];
    logos.forEach(function (img, n) {
      var w = envolverLogo(img); if (!w) return;
      var hat = document.createElement('span'); hat.className = 'campus-hat';
      var gate = n === 1;
      var x = num(tema.gorro_x, -3), y = num(tema.gorro_y, -40), alto = num(tema.gorro_alto, 75), giro = num(tema.gorro_giro, -12);
      hat.style.cssText = 'left:' + x + '%;top:' + y + '%;height:' + alto + '%;transform:rotate(' + giro + 'deg)';
      if (HATS[g.toLowerCase()]) hat.innerHTML = HATS[g.toLowerCase()];
      else if (tema.gorro_url) { var i = document.createElement('img'); i.src = tema.gorro_url; i.alt = ''; i.referrerPolicy = 'no-referrer'; hat.appendChild(i); }
      else return;
      w.appendChild(hat);
    });
  }

  /* ------------------------- decoración del banner ------------------------- */
  var decoResize = null;
  function quitarDeco() {
    Array.prototype.forEach.call(document.querySelectorAll('.campus-deco'), function (n) { n.remove(); });
    if (decoResize) { removeEventListener('resize', decoResize); decoResize = null; }
  }
  function pintarDeco(div, tipo, cols) {
    var W = Math.max(320, div.clientWidth || innerWidth), seg = 170, sag = 18, h = 60;
    var svg = ['<svg viewBox="0 0 ' + W + ' ' + h + '" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'];
    var nseg = Math.ceil(W / seg), anchoSeg = W / nseg, k = 0;
    for (var s = 0; s < nseg; s++) {
      var x0 = s * anchoSeg, x2 = x0 + anchoSeg, x1 = (x0 + x2) / 2, y0 = 3, y1 = 3 + 2 * sag;
      svg.push('<path d="M' + x0 + ' ' + y0 + ' Q' + x1 + ' ' + y1 + ' ' + x2 + ' ' + y0 + '" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="1.6"/>');
      var nb = tipo === 'banderines' ? 6 : 5;
      for (var i = 1; i <= nb; i++) {
        var t = i / (nb + 1), px = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * x1 + t * t * x2, py = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * y1 + t * t * y0;
        var c = cols[k % cols.length]; k++;
        if (tipo === 'banderines') {
          svg.push('<path d="M' + (px - 11) + ' ' + py + 'L' + (px + 11) + ' ' + py + 'L' + px + ' ' + (py + 26) + 'Z" fill="' + c + '" stroke="rgba(0,0,0,.25)" stroke-width="1"/>');
        } else {
          svg.push('<g class="campus-bulb" style="animation-delay:' + ((k % 7) * 0.25).toFixed(2) + 's"><circle cx="' + px + '" cy="' + (py + 6) + '" r="9" fill="' + c + '" opacity=".25"/><ellipse cx="' + px + '" cy="' + (py + 6) + '" rx="4" ry="5.5" fill="' + c + '"/></g>');
        }
      }
    }
    svg.push('</svg>'); div.innerHTML = svg.join('');
  }
  function ponerDeco(tema, cols) {
    quitarDeco();
    var tipo = tema ? String(tema.decoracion || '').toLowerCase() : '';
    if (tipo !== 'luces' && tipo !== 'banderines') return;
    var hero = document.querySelector('.hero'); if (!hero) return;
    var div = document.createElement('div'); div.className = 'campus-deco'; hero.appendChild(div);
    var pal = cols.length ? cols : (tipo === 'luces' ? ['#ff3b3b', '#ffd23b', '#3bd16f', '#3b9bff'] : ['#d91023', '#ffffff']);
    pintarDeco(div, tipo, pal);
    var tm; decoResize = function () { clearTimeout(tm); tm = setTimeout(function () { pintarDeco(div, tipo, pal); }, 200); };
    addEventListener('resize', decoResize);
  }

  /* ------------------------- banner: etiqueta, imagen, degradado ------------------------- */
  function imagenTema(d, v) {
    v = String(v || '').trim();
    if (!v) return '';
    var u = (d.imagenes || {})[v] || v;
    var m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/);
    if (m) u = 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1920';
    return /^https:\/\//i.test(u) ? u.replace(/["\\\n\r<>]/g, encodeURIComponent) : '';
  }
  /* costados, separadores y fondo del banner: todo en una hoja de estilo que se borra al quitar el tema */
  function decorarPagina(d, tema) {
    var s = $('campus-tema-css'); if (s) s.remove();
    if (!tema) return;
    var css = [];
    var cols = String(tema.color_lados || '').split(',').map(colorOk).filter(Boolean);
    var img = imagenTema(d, tema.imagen_lados);
    if (img || cols.length) {
      var w = Math.max(4, Math.min(60, num(tema.ancho_lados, img ? 24 : 8)));
      var fondo = img ? 'url("' + img + '")' : 'linear-gradient(180deg,' + (cols.length > 1 ? cols : [cols[0], cols[0]]).join(',') + ')';
      var capa = function (a) {
        var t = img ? ' top/' + a + 'px auto repeat-y' : ' top/' + a + 'px 100% no-repeat';
        return fondo + ' left' + t + ',' + fondo + ' right' + t;
      };
      css.push('body:after{background:' + capa(w) + '!important}');
      css.push('@media(max-width:1023px){body:after{background:' + capa(Math.min(w, 10)) + '!important}}');
    }
    var sep = colorOk(tema.color_separador);
    if (sep) css.push(':root{--sep:' + sep + '}.ttl:before,.ttl:after{background:' + sep + '!important}');
    var bg = imagenTema(d, tema.banner_imagen);
    if (bg) css.push('.hero{background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(0,0,0,.15)),url("' + bg + '") center/cover no-repeat!important}');
    if (!css.length) return;
    s = document.createElement('style'); s.id = 'campus-tema-css'; s.textContent = css.join('\n'); document.head.appendChild(s);
  }
  function aplicarBanner(d, tema) {
    var c = d.config || {};
    var tag = document.querySelector('.hero-tag'), hero = document.querySelector('.hero'), img = document.querySelector('.hero-img');
    if (tag) {
      var txt = (tema && tema.etiqueta_hero) || c.hero_etiqueta;
      var donde = tag.querySelector('.ht-tx b') || tag;
      if (ORIG.tagTxt === undefined) ORIG.tagTxt = donde.textContent;
      donde.textContent = txt || ORIG.tagTxt;
      tag.style.background = (tema && colorOk(tema.color_etiqueta)) || ORIG.tagBg || '';
    }
    if (hero) {
      var c1 = tema && colorOk(tema.banner_color_1), c2 = tema && colorOk(tema.banner_color_2);
      hero.style.background = (c1 && c2) ? 'linear-gradient(120deg,' + c1 + ' 0%,' + c2 + ' 100%)' : (ORIG.hero || '');
    }
    var url = (tema && tema.hero_imagen_url) || c.hero_imagen_url;
    if (img && url && img.getAttribute('src') !== url) { img.src = url; }
  }

  /* ------------------------- catálogo de animaciones ------------------------- */
  var ANIMS = [['nieve', 'Nieve', '❄️'], ['corazones', 'Corazones', '💗'], ['confeti', 'Confeti', '🎉'], ['papelitos', 'Papelitos', '📄'], ['petalos', 'Pétalos', '🌸'], ['murcielagos', 'Murciélagos', '🦇'], ['estrellas', 'Estrellas', '✨'],
    ['lluvia', 'Lluvia', '🌧️'], ['burbujas', 'Burbujas', '💧'], ['luciernagas', 'Luciérnagas', '💡'], ['hojas', 'Hojas de otoño', '🍂'], ['globos', 'Globos', '🎈'], ['chispas', 'Chispas', '🔥'], ['fugaces', 'Estrellas fugaces', '🌠'], ['mariposas', 'Mariposas', '🦋'], ['serpentinas', 'Serpentinas', '🎊'], ['fuegos', 'Fuegos artificiales', '🎆']];
  var ANIM_COL = { nieve: ['#fff'], corazones: ['#e0264f', '#ff6b8b'], confeti: ['#f07d00', '#00a047', '#1e63e0', '#e0264f', '#f5c400'], papelitos: ['#d91023', '#fff'], petalos: ['#ff9eb5', '#ffd1dc'], murcielagos: ['#1a1a1a'], estrellas: ['#f5c400', '#fff'],
    lluvia: ['#5b9bd5', '#8fbce6'], burbujas: ['#5ec8ff', '#9be7ff', '#c7a6ff'], luciernagas: ['#ffe94d', '#d7ff4d'], hojas: ['#c8501a', '#e08a1e', '#a63d12', '#d9a21b'], globos: ['#e0264f', '#f5c400', '#1e63e0', '#00a047', '#f07d00'], chispas: ['#ffb300', '#ff6d00', '#ffd54f'],
    fugaces: ['#ffffff', '#cfe3ff'], mariposas: ['#ff8fab', '#ffd166', '#7bdff2', '#b388eb'], serpentinas: ['#e0264f', '#f5c400', '#1e63e0', '#00a047', '#ff7ac8'], fuegos: ['#ffd54f', '#ff5252', '#40c4ff', '#69f0ae', '#ea80fc'] };
  var CANT_DEF = { nieve: 60, corazones: 28, confeti: 80, papelitos: 80, petalos: 30, murcielagos: 7, estrellas: 50, lluvia: 140, burbujas: 30, luciernagas: 30, hojas: 30, globos: 12, chispas: 50, fugaces: 4, mariposas: 10, serpentinas: 40, fuegos: 4 };
  var ANIM_RNG = { murcielagos: [1, 14], fuegos: [1, 6], fugaces: [1, 8], mariposas: [2, 22], globos: [2, 24], luciernagas: [5, 60] };
  var TOPE = { murcielagos: [4, 14], fuegos: [2, 6], fugaces: [2, 8], mariposas: [4, 22], globos: [4, 24], luciernagas: [6, 60] };

  /* ------------------------- motor de partículas ------------------------- */
  var Motor = (function () {
    var cv, cx, W = 0, H = 0, dpr = 1, parts = [], raf = 0, cfg = null, t0 = 0, last = 0, frames = 0, acc = 0, nivel = 0, sprite = null;

    function crear() {
      if (cv) return;
      cv = document.createElement('canvas'); cv.id = 'campus-fx'; cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv); cx = cv.getContext('2d');
      addEventListener('resize', ajustar); ajustar();
    }
    function ajustar() {
      dpr = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function soft() {
      if (sprite) return sprite;
      sprite = document.createElement('canvas'); sprite.width = sprite.height = 64;
      var g = sprite.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return sprite;
    }
    var tints = {};
    function tint(c) {
      if (tints[c]) return tints[c];
      var k = document.createElement('canvas'); k.width = k.height = 64; var g = k.getContext('2d');
      g.drawImage(soft(), 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = c; g.fillRect(0, 0, 64, 64);
      return (tints[c] = k);
    }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function pick(a) { return a[(Math.random() * a.length) | 0]; }

    function nueva(tipo, inicial) {
      var v = cfg.vel, c = pick(cfg.cols);
      var p = { tipo: tipo, c: c, ph: rnd(0, 6.283), x: rnd(0, W), y: inicial ? rnd(0, H) : -30 };
      switch (tipo) {
        case 'nieve':
          p.r = 1.2 + Math.pow(Math.random(), 2) * 4; p.vy = (14 + p.r * 11) * v; p.amp = rnd(8, 26); p.f = rnd(.4, 1); p.a = .35 + .55 * (p.r / 5.2); p.bx = p.x; break;
        case 'corazones':
          p.s = rnd(9, 22); p.vy = -rnd(30, 70) * v; p.amp = rnd(10, 30); p.f = rnd(.5, 1.1); p.a = rnd(.45, .9); p.bx = p.x; p.rot = rnd(-.4, .4);
          if (!inicial) p.y = H + 30; break;
        case 'confeti': case 'papelitos':
          p.w = rnd(5, 11); p.h = rnd(3, 6); p.vy = rnd(50, 110) * v; p.amp = rnd(10, 28); p.f = rnd(.6, 1.4); p.rot = rnd(0, 6.283); p.vr = rnd(-3, 3); p.bx = p.x; p.a = .95; break;
        case 'petalos':
          p.s = rnd(6, 13); p.vy = rnd(22, 55) * v; p.amp = rnd(20, 44); p.f = rnd(.4, .9); p.rot = rnd(0, 6.283); p.vr = rnd(-1.4, 1.4); p.bx = p.x; p.a = rnd(.6, .95); break;
        case 'murcielagos':
          p.s = rnd(.5, 1.15); p.dir = Math.random() < .5 ? 1 : -1; p.vx = rnd(40, 95) * v * p.dir; p.y = rnd(70, H * .65); p.base = p.y; p.fl = rnd(9, 14); p.amp = rnd(18, 46); p.f = rnd(.6, 1.3);
          p.x = inicial ? rnd(0, W) : (p.dir > 0 ? -60 : W + 60); p.a = .9; break;
        case 'estrellas':
          p.s = rnd(3, 9); p.f = rnd(.8, 2.2); p.vy = rnd(-4, 4) * v; p.a = 1; p.y = rnd(0, H); break;
        case 'lluvia':
          p.len = rnd(10, 24); p.vy = rnd(520, 820) * v; p.vx = -rnd(30, 70) * v; p.a = rnd(.25, .6); p.x = rnd(0, W + 120); break;
        case 'burbujas':
          p.r = rnd(5, 19); p.vy = -rnd(24, 62) * v; p.amp = rnd(8, 24); p.f = rnd(.5, 1.2); p.a = rnd(.4, .8); p.bx = p.x; if (!inicial) p.y = H + 30; break;
        case 'luciernagas':
          p.s = rnd(2, 4.5); p.ang = rnd(0, 6.283); p.sp = rnd(10, 30) * v; p.f = rnd(.8, 2.2); p.y = rnd(0, H); break;
        case 'hojas':
          p.s = rnd(8, 16); p.vy = rnd(30, 72) * v; p.amp = rnd(30, 70); p.f = rnd(.4, .9); p.rot = rnd(0, 6.283); p.vr = rnd(-2, 2); p.bx = p.x; p.a = rnd(.8, 1); break;
        case 'globos':
          p.s = rnd(14, 26); p.vy = -rnd(30, 66) * v; p.amp = rnd(10, 26); p.f = rnd(.4, .9); p.a = .95; p.bx = p.x; if (!inicial) p.y = H + 90; break;
        case 'chispas':
          p.s = rnd(1.5, 3.8); p.vy = -rnd(40, 110) * v; p.amp = rnd(6, 20); p.f = rnd(1, 2.6); p.bx = p.x; p.a = 1; if (!inicial) p.y = H + 20; break;
        case 'fugaces':
          p.l = rnd(90, 170); p.vx = -rnd(320, 560) * v; p.vy = rnd(150, 300) * v; p.wait = inicial ? rnd(0, 5) : rnd(1.5, 5); p.x = rnd(W * .3, W + 150); p.y = rnd(-40, H * .45); break;
        case 'mariposas':
          p.s = rnd(.6, 1.1); p.ang = rnd(0, 6.283); p.sp = rnd(22, 48) * v; p.fl = rnd(7, 11); p.y = rnd(0, H); p.a = .92; break;
        case 'serpentinas':
          p.len = rnd(22, 46); p.w = rnd(2.5, 4.5); p.vy = rnd(40, 95) * v; p.amp = rnd(10, 28); p.f = rnd(.6, 1.4); p.bx = p.x; p.a = .95; break;
        case 'fuegos':
          p.st = 0; p.wait = inicial ? rnd(0, 3) : rnd(.6, 2.5); p.x = rnd(W * .1, W * .9); p.y = H; p.ty = rnd(H * .15, H * .5); p.vy = -rnd(280, 400) * v; p.sk = null; p.life = 0; break;
      }
      return p;
    }
    function heart(x, y, s) {
      cx.beginPath(); cx.moveTo(x, y + s * .35);
      cx.bezierCurveTo(x, y - s * .15, x - s * .55, y - s * .15, x - s * .55, y + s * .2);
      cx.bezierCurveTo(x - s * .55, y + s * .55, x - s * .1, y + s * .75, x, y + s);
      cx.bezierCurveTo(x + s * .1, y + s * .75, x + s * .55, y + s * .55, x + s * .55, y + s * .2);
      cx.bezierCurveTo(x + s * .55, y - s * .15, x, y - s * .15, x, y + s * .35); cx.closePath(); cx.fill();
    }
    function bat(p, t) {
      var a = Math.sin(t * p.fl + p.ph) * .75, s = 14 * p.s;
      cx.save(); cx.translate(p.x, p.y); cx.scale(p.dir > 0 ? 1 : -1, 1); cx.fillStyle = p.c; cx.globalAlpha = p.a;
      cx.beginPath(); cx.ellipse(0, 0, s * .38, s * .55, 0, 0, 6.283); cx.fill();
      cx.beginPath(); cx.moveTo(-s * .12, -s * .5); cx.lineTo(-s * .04, -s * .85); cx.lineTo(s * .02, -s * .5); cx.fill();
      for (var k = -1; k <= 1; k += 2) {
        cx.save(); cx.scale(k, 1); cx.rotate(-a * .6);
        cx.beginPath(); cx.moveTo(s * .2, -s * .1);
        cx.quadraticCurveTo(s * 1.0, -s * (.9 + a * .5), s * 1.75, -s * (.25 + a * .6));
        cx.quadraticCurveTo(s * 1.45, -s * .1, s * 1.35, s * .2);
        cx.quadraticCurveTo(s * 1.1, s * .02, s * .85, s * .3);
        cx.quadraticCurveTo(s * .6, s * .1, s * .2, s * .35); cx.closePath(); cx.fill(); cx.restore();
      }
      cx.restore();
    }
    function fuego(p, dt) {
      if (p.wait > 0) { p.wait -= dt; return; }
      if (p.st === 0) {
        p.y += p.vy * dt;
        if (p.y <= p.ty) {
          p.st = 1; p.life = 0; p.sk = [];
          var n = 28, sp0 = rnd(70, 150) * cfg.vel, col = pick(cfg.cols);
          for (var i = 0; i < n; i++) { var a = i / n * 6.283 + rnd(0, .15), s0 = sp0 * rnd(.7, 1); p.sk.push({ x: p.x, y: p.y, vx: Math.cos(a) * s0, vy: Math.sin(a) * s0, c: Math.random() < .7 ? col : pick(cfg.cols) }); }
        }
      } else {
        p.life += dt;
        for (var j = 0; j < p.sk.length; j++) { var k = p.sk[j]; k.vy += 110 * dt; k.vx *= 1 - .6 * dt; k.vy *= 1 - .6 * dt; k.x += k.vx * dt; k.y += k.vy * dt; }
        if (p.life > 1.7) { p.st = 0; p.wait = rnd(.6, 2.6); p.x = rnd(W * .1, W * .9); p.y = H; p.ty = rnd(H * .15, H * .5); p.sk = null; }
      }
    }
    function paso(p, dt, t) {
      switch (p.tipo) {
        case 'nieve': case 'confeti': case 'papelitos': case 'petalos':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp;
          if (p.vr) p.rot += p.vr * dt; if (p.y > H + 30) { p.y = -30; p.bx = rnd(0, W); } break;
        case 'corazones':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp; if (p.y < -40) { p.y = H + 30; p.bx = rnd(0, W); } break;
        case 'murcielagos':
          p.x += p.vx * dt; p.y = p.base + Math.sin(t * p.f + p.ph) * p.amp;
          if ((p.dir > 0 && p.x > W + 80) || (p.dir < 0 && p.x < -80)) { p.x = p.dir > 0 ? -70 : W + 70; p.base = rnd(70, H * .65); } break;
        case 'estrellas':
          p.y += p.vy * dt; if (p.y < -10) p.y = H + 10; if (p.y > H + 10) p.y = -10; break;
        case 'lluvia':
          p.x += p.vx * dt; p.y += p.vy * dt; if (p.y > H + 30) { p.y = -30; p.x = rnd(0, W + 120); } break;
        case 'burbujas':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp; if (p.y < -40) { p.y = H + 30; p.bx = rnd(0, W); } break;
        case 'luciernagas': case 'mariposas':
          p.ang += Math.sin(t * (p.tipo === 'mariposas' ? .9 : .6) + p.ph) * dt * (p.tipo === 'mariposas' ? 2.4 : 1.8);
          p.x += Math.cos(p.ang) * p.sp * dt; p.y += Math.sin(p.ang) * p.sp * dt;
          if (p.x < -30) p.x = W + 30; else if (p.x > W + 30) p.x = -30;
          if (p.y < -30) p.y = H + 30; else if (p.y > H + 30) p.y = -30; break;
        case 'hojas': case 'serpentinas':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp; if (p.vr) p.rot += p.vr * dt; if (p.y > H + 50) { p.y = -50; p.bx = rnd(0, W); } break;
        case 'globos':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp; if (p.y < -90) { p.y = H + 90; p.bx = rnd(0, W); } break;
        case 'chispas':
          p.y += p.vy * dt; p.x = p.bx + Math.sin(t * p.f + p.ph) * p.amp; if (p.y < -20) { p.y = H + 20; p.bx = rnd(0, W); } break;
        case 'fugaces':
          if (p.wait > 0) { p.wait -= dt; break; }
          p.x += p.vx * dt; p.y += p.vy * dt;
          if (p.x < -p.l || p.y > H + 40) { p.wait = rnd(1.5, 5); p.x = rnd(W * .3, W + 150); p.y = rnd(-40, H * .45); } break;
        case 'fuegos': fuego(p, dt); break;
      }
    }
    function dibujar(p, t) {
      switch (p.tipo) {
        case 'nieve':
          cx.globalAlpha = p.a; var d = p.r * 2.6; cx.drawImage(soft(), p.x - d / 2, p.y - d / 2, d, d); break;
        case 'corazones':
          cx.globalAlpha = p.a * Math.min(1, Math.max(.15, p.y / (H * .25))); cx.fillStyle = p.c;
          cx.save(); cx.translate(p.x, p.y); cx.rotate(Math.sin(t * p.f + p.ph) * p.rot); heart(0, -p.s / 2, p.s); cx.restore(); break;
        case 'confeti': case 'papelitos':
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, Math.cos(t * 3 + p.ph));
          cx.globalAlpha = p.a; cx.fillStyle = p.c; cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          if (p.tipo === 'papelitos') { cx.strokeStyle = 'rgba(0,0,0,.22)'; cx.lineWidth = .8; cx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); }
          cx.restore(); break;
        case 'petalos':
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, .6 + .4 * Math.cos(t * 2 + p.ph));
          cx.globalAlpha = p.a; cx.fillStyle = p.c; cx.beginPath(); cx.moveTo(0, -p.s);
          cx.quadraticCurveTo(p.s * .95, -p.s * .15, 0, p.s); cx.quadraticCurveTo(-p.s * .95, -p.s * .15, 0, -p.s); cx.fill(); cx.restore(); break;
        case 'murcielagos': bat(p, t); break;
        case 'estrellas':
          var tw = (Math.sin(t * p.f + p.ph) + 1) / 2; cx.save(); cx.translate(p.x, p.y); cx.globalAlpha = .15 + .85 * tw; cx.fillStyle = p.c;
          var s = p.s * (.6 + .6 * tw); cx.beginPath();
          cx.moveTo(0, -s); cx.quadraticCurveTo(s * .12, -s * .12, s, 0); cx.quadraticCurveTo(s * .12, s * .12, 0, s);
          cx.quadraticCurveTo(-s * .12, s * .12, -s, 0); cx.quadraticCurveTo(-s * .12, -s * .12, 0, -s); cx.fill(); cx.restore(); break;
        case 'lluvia':
          cx.globalAlpha = p.a; cx.strokeStyle = p.c; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx / p.vy * p.len, p.y - p.len); cx.stroke(); break;
        case 'burbujas':
          cx.save(); cx.translate(p.x, p.y); cx.beginPath(); cx.arc(0, 0, p.r, 0, 6.283);
          cx.globalAlpha = p.a * .14; cx.fillStyle = p.c; cx.fill();
          cx.globalAlpha = p.a * .9; cx.strokeStyle = p.c; cx.lineWidth = 1.3; cx.stroke();
          cx.globalAlpha = p.a; cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(0, 0, p.r * .66, 3.5, 4.4); cx.stroke(); cx.restore(); break;
        case 'luciernagas':
          var lw = (Math.sin(t * p.f + p.ph) + 1) / 2, d2 = p.s * (5 + 3 * lw);
          cx.globalAlpha = .25 + .75 * lw; cx.drawImage(tint(p.c), p.x - d2, p.y - d2, d2 * 2, d2 * 2);
          cx.globalAlpha = Math.min(1, .5 + lw); cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x, p.y, p.s * .45, 0, 6.283); cx.fill(); break;
        case 'hojas':
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, .55 + .45 * Math.cos(t * 1.6 + p.ph)); cx.globalAlpha = p.a; cx.fillStyle = p.c;
          cx.beginPath(); cx.moveTo(0, -p.s); cx.quadraticCurveTo(p.s * .95, -p.s * .1, 0, p.s); cx.quadraticCurveTo(-p.s * .95, -p.s * .1, 0, -p.s); cx.fill();
          cx.strokeStyle = 'rgba(0,0,0,.28)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, -p.s); cx.lineTo(0, p.s * 1.25); cx.stroke(); cx.restore(); break;
        case 'globos':
          cx.save(); cx.translate(p.x, p.y); cx.rotate(Math.sin(t * p.f + p.ph) * .12); cx.globalAlpha = p.a;
          cx.strokeStyle = 'rgba(0,0,0,.35)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, p.s * 1.05); cx.quadraticCurveTo(p.s * .35, p.s * 2, 0, p.s * 3); cx.stroke();
          cx.fillStyle = p.c; cx.beginPath(); cx.ellipse(0, 0, p.s * .78, p.s, 0, 0, 6.283); cx.fill();
          cx.beginPath(); cx.moveTo(0, p.s * 1.02); cx.lineTo(-p.s * .16, p.s * 1.25); cx.lineTo(p.s * .16, p.s * 1.25); cx.closePath(); cx.fill();
          cx.globalAlpha = p.a * .45; cx.fillStyle = '#fff'; cx.beginPath(); cx.ellipse(-p.s * .28, -p.s * .38, p.s * .14, p.s * .26, .5, 0, 6.283); cx.fill(); cx.restore(); break;
        case 'chispas':
          var fl = .55 + .45 * Math.sin(t * 9 + p.ph), d3 = p.s * 6;
          cx.globalAlpha = fl * Math.min(1, Math.max(.1, p.y / (H * .3))); cx.drawImage(tint(p.c), p.x - d3 / 2, p.y - d3 / 2, d3, d3); break;
        case 'fugaces':
          if (p.wait > 0) break;
          var ln = Math.sqrt(p.vx * p.vx + p.vy * p.vy), ux = p.vx / ln, uy = p.vy / ln;
          cx.strokeStyle = p.c; cx.lineCap = 'round';
          for (var q = 0; q < 8; q++) { var f0 = q / 8, f1 = (q + 1) / 8; cx.globalAlpha = (1 - f0) * .9; cx.lineWidth = 2.4 * (1 - f0) + .4; cx.beginPath(); cx.moveTo(p.x - ux * p.l * f0, p.y - uy * p.l * f0); cx.lineTo(p.x - ux * p.l * f1, p.y - uy * p.l * f1); cx.stroke(); }
          cx.globalAlpha = 1; cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(p.x, p.y, 2.2, 0, 6.283); cx.fill(); cx.lineCap = 'butt'; break;
        case 'mariposas':
          var bw = .25 + .75 * Math.abs(Math.cos(t * p.fl + p.ph)), sz = 10 * p.s;
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.ang + 1.5708); cx.globalAlpha = p.a; cx.fillStyle = p.c;
          for (var k2 = -1; k2 <= 1; k2 += 2) {
            cx.save(); cx.scale(k2 * bw, 1);
            cx.beginPath(); cx.ellipse(sz * .9, -sz * .55, sz * .95, sz * .7, -.5, 0, 6.283); cx.fill();
            cx.globalAlpha = p.a * .8; cx.beginPath(); cx.ellipse(sz * .65, sz * .6, sz * .62, sz * .5, .5, 0, 6.283); cx.fill(); cx.restore();
          }
          cx.strokeStyle = 'rgba(0,0,0,.55)'; cx.lineWidth = 1.8; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(0, -sz * .8); cx.lineTo(0, sz * .8); cx.stroke(); cx.lineCap = 'butt'; cx.restore(); break;
        case 'serpentinas':
          cx.globalAlpha = p.a; cx.strokeStyle = p.c; cx.lineWidth = p.w; cx.lineCap = 'round'; cx.beginPath();
          for (var j2 = 0; j2 <= 8; j2++) { var sx = p.x + Math.sin(t * 3 + p.ph + j2 * .75) * 7 * (.3 + j2 / 8), sy = p.y + j2 * p.len / 8; if (j2) cx.lineTo(sx, sy); else cx.moveTo(sx, sy); }
          cx.stroke(); cx.lineCap = 'butt'; break;
        case 'fuegos':
          if (p.wait > 0) break;
          if (p.st === 0) { cx.globalAlpha = 1; cx.strokeStyle = p.c; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x, p.y + 16); cx.stroke(); cx.drawImage(tint(p.c), p.x - 8, p.y - 8, 16, 16); }
          else { var fa = Math.max(0, 1 - p.life / 1.7); for (var m = 0; m < p.sk.length; m++) { var sk = p.sk[m]; cx.globalAlpha = fa * (.6 + .4 * Math.sin(t * 20 + m)); cx.drawImage(tint(sk.c), sk.x - 7, sk.y - 7, 14, 14); } }
          break;
      }
    }
    function cantidadObjetivo() {
      var area = Math.max(.35, Math.min(1.2, (W * H) / (1440 * 900)));
      var n = cfg.cant * area * cfg.inten * Math.pow(.5, nivel);
      var tp = TOPE[cfg.tipo];
      if (tp) n = Math.max(tp[0], Math.min(tp[1], n));
      return Math.round(Math.max(tp ? tp[0] : 4, n));
    }
    function ajustarCantidad() {
      var n = cantidadObjetivo();
      while (parts.length < n) parts.push(nueva(cfg.tipo, true));
      if (parts.length > n) parts.length = n;
    }
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!last) { last = ts; return; }
      var dt = Math.min(.05, (ts - last) / 1000); last = ts;
      // rendimiento: si el equipo va lento, baja la cantidad y, si persiste, se apaga
      frames++; acc += dt;
      if (frames === 90) {
        if (acc / frames > .034) { nivel++; if (nivel >= 3) { detener(); return; } ajustarCantidad(); }
        frames = 0; acc = 0;
      }
      var gate = document.getElementById('gate'); cv.style.zIndex = gate ? 201 : 60;
      var t = (ts - t0) / 1000;
      cx.clearRect(0, 0, W, H);
      for (var i = 0; i < parts.length; i++) { paso(parts[i], dt, t); cx.globalAlpha = 1; dibujar(parts[i], t); }
      cx.globalAlpha = 1;
    }
    function iniciar(tipo, colores, cant, vel, inten) {
      detener(); crear();
      var cols = (colores || []).filter(colorOk);
      var defecto = ANIM_COL;
      cfg = { tipo: tipo, cols: cols.length ? cols : (defecto[tipo] || ['#fff']), cant: cant || 60, vel: vel || 1, inten: Math.max(.3, Math.min(1.5, inten / 100)) };
      nivel = 0; frames = 0; acc = 0; last = 0; t0 = performance.now(); parts = []; ajustarCantidad();
      cv.style.display = 'block'; raf = requestAnimationFrame(frame);
    }
    function detener() {
      if (raf) cancelAnimationFrame(raf); raf = 0; parts = [];
      if (cx) cx.clearRect(0, 0, W, H); if (cv) cv.style.display = 'none';
    }
    return { iniciar: iniciar, detener: detener };
  })();

  var TIPOS = ANIMS.map(function (a) { return a[0]; });
  function permitidoMovimiento() {
    var user = null; try { user = localStorage.getItem(FX_KEY); } catch (e) {}
    if (user === 'off') return false;
    if (user !== 'on' && window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) return false;
    return true;
  }
  function botonFx(mostrar, hay) {
    var b = $('campus-fxbtn');
    if (!mostrar) { if (b) b.style.display = 'none'; return; }
    if (!b) {
      b = document.createElement('button'); b.id = 'campus-fxbtn'; b.type = 'button'; b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
      b.onclick = function () {
        var on = permitidoMovimiento();
        try { localStorage.setItem(FX_KEY, on ? 'off' : 'on'); } catch (e) {}
        aplicar();
      };
    }
    // Va dentro de la pila de botones de abajo a la izquierda: justo encima de «Cerrar sesión»
    var lw = $('lw'), lo = $('lo');
    if (lw && lo) {
      if (b.parentNode !== lw) { b.classList.remove('solo'); b.classList.add('lo'); lw.insertBefore(b, lo); }
    } else if (!b.parentNode) { b.classList.add('solo'); document.body.appendChild(b); }
    var on = permitidoMovimiento();
    b.style.display = ''; b.classList.toggle('off', !on);
    b.title = on ? 'Desactivar animaciones' : 'Activar animaciones'; if (!hay) b.title += ' (ahora no hay un tema con animación)';
    b.setAttribute('aria-label', b.title);
  }

  function aplicarTema(d, tema) {
    guardarOriginales();
    var cols = tema ? String(tema.colores || '').split(',').map(function (x) { return x.trim(); }).filter(colorOk) : [];
    aplicarBanner(d, tema);
    decorarPagina(d, tema);
    ponerGorro(tema);
    ponerDeco(tema, cols);
    var tipo = tema ? String(tema.animacion || '').toLowerCase() : '';
    var hay = TIPOS.indexOf(tipo) >= 0 && animacionesOn(d);
    if (hay && permitidoMovimiento()) Motor.iniciar(tipo, cols, num(tema.cantidad, 60), num(tema.velocidad, 1), intensidad(d));
    else Motor.detener();
    botonFx(true, hay);
  }

  function badgePrev(d) {
    var v = $('campus-prev'); if (v) v.remove();
    var prev = leerPrev(); if (!prev) return;
    var t = (d.temas || []).filter(function (x) { return x.id === prev.tema; })[0];
    var div = document.createElement('div'); div.id = 'campus-prev';
    div.appendChild(document.createTextNode('Vista previa: ' + (t ? t.nombre : 'sin tema')));
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Salir';
    b.onclick = function () { try { localStorage.removeItem(PREV_KEY); } catch (e) {} aplicar(); };
    div.appendChild(b); document.body.appendChild(div);
  }

  /* ------------------------- plantillas: estilos por elemento + editor visual ------------------------- */
  var SEL_OK = /^[\w\s#.>:()+~-]+$/;
  var ESTADO = /^(active|on|open|show|shown|hidden|out|sel|selected|hover|focus|chg|locked|visible|cv-[\w-]+)$/i;
  var editor = { on: false };
  function leerEstilos(tema) {
    if (!tema || !tema.estilos) return {};
    try { var o = JSON.parse(tema.estilos); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  /* Columnas verdes de los costados (body:after) y de la pantalla de bienvenida (#gate:after) */
  function cssLados(e, d) {
    e = e || {};
    var cols = String(e.col || '').split(',').map(colorOk).filter(Boolean);
    var img = e.img ? urlImgMant(d, e.img) : '';
    var caramelo = e.st === 'caramelo' && !img;
    if (!caramelo && cols.length === 2) cols = [cols[0], cols[1], cols[0]];
    if (!img && !cols.length && !caramelo) return '';
    var w = Math.max(4, Math.min(60, num(e.w, img ? 24 : (caramelo ? 14 : 8))));
    var capa;
    if (caramelo) {
      var c1 = cols[0] || '#d7263d', c2 = cols[1] || '#ffffff';
      var sombra = 'linear-gradient(90deg,rgba(0,0,0,.22),rgba(255,255,255,.38) 38%,rgba(0,0,0,.18))';
      capa = function (a) {
        var b = Math.max(3, Math.round(a * 0.6));
        var rayas = 'repeating-linear-gradient(45deg,' + c1 + ' 0 ' + b + 'px,' + c2 + ' ' + b + 'px ' + (2 * b) + 'px)';
        var t = ' top/' + a + 'px 100% no-repeat';
        return sombra + ' left' + t + ',' + rayas + ' left' + t + ',' + sombra + ' right' + t + ',' + rayas + ' right' + t;
      };
    } else {
      var fondo = img ? 'url("' + img.replace(/["\\\n\r<>]/g, encodeURIComponent) + '")' : 'linear-gradient(180deg,' + (cols.length > 1 ? cols : [cols[0], cols[0]]).join(',') + ')';
      capa = function (a) {
        var t = img ? ' top/' + a + 'px auto repeat-y' : ' top/' + a + 'px 100% no-repeat';
        return fondo + ' left' + t + ',' + fondo + ' right' + t;
      };
    }
    return '#gate:after{content:"";position:fixed;inset:0;z-index:5;pointer-events:none}\n' +
      'body:after,#gate:after{background:' + capa(w) + '!important}\n' +
      '@media(max-width:1023px){body:after,#gate:after{background:' + capa(Math.min(w, caramelo ? 12 : 10)) + '!important}}';
  }
  /* qué pseudo-elemento está libre y si el elemento necesita position:relative (se calcula una vez por selector) */
  var PSEUDO = {};
  function infoPseudo(sel) {
    if (PSEUDO[sel]) return PSEUDO[sel];
    var el = null; try { el = document.querySelector(sel); } catch (x) {}
    if (!el || !window.getComputedStyle) return { p: '::before', rel: false };
    var libre = function (p) { var c = getComputedStyle(el, p).content; return !c || c === 'none' || c === 'normal'; };
    PSEUDO[sel] = { p: libre('::before') ? '::before' : (libre('::after') ? '::after' : '::before'), rel: getComputedStyle(el).position === 'static' };
    return PSEUDO[sel];
  }
  function cssDe(est, d) {
    var out = [];
    Object.keys(est || {}).forEach(function (sel) {
      if (sel === '@lados') { var cl = cssLados(est[sel], d); if (cl) out.push(cl); return; }
      if (!SEL_OK.test(sel)) return;
      try { document.querySelector(sel); } catch (e) { return; }
      var e = est[sel] || {}, r = [], extra = [], bg = colorOk(e.bg), col = colorOk(e.col);
      var img = e.img ? urlImgMant(d, e.img) : '';
      var bl = Math.max(0, Math.min(30, num(e.bl, 0))), ov = Math.max(0, Math.min(80, num(e.ov, 0)));
      var rd = String(e.r || '').split(',').map(function (x) { return Math.max(0, Math.min(200, parseInt(x, 10) || 0)); });
      var radio = rd.length === 4 && rd.some(Boolean) ? rd.join('px ') + 'px' : '';
      var capaOv = ov ? 'linear-gradient(rgba(0,0,0,' + (ov / 100) + '),rgba(0,0,0,' + (ov / 100) + '))' : '';
      var url = img ? 'url("' + img.replace(/["\\\n\r<>]/g, encodeURIComponent) + '")' : '';
      if (url && !bl) {
        r.push('background-image:' + (capaOv ? capaOv + ',' : '') + url + '!important', 'background-size:cover!important', 'background-position:center!important', 'background-repeat:no-repeat!important');
        if (bg) r.push('background-color:' + bg + '!important');
      } else if (url) {
        /* imagen difuminada: va en una capa detrás del contenido para que el texto quede nítido */
        if (bg) r.push('background-color:' + bg + '!important');
        var inf = infoPseudo(sel);
        if (inf.rel) r.push('position:relative!important');
        r.push('isolation:isolate');
        extra.push(sel + inf.p + '{content:"";position:absolute;inset:-' + bl + 'px;z-index:-1;pointer-events:none;background:' + (capaOv ? capaOv + ',' : '') + url + ' center/cover no-repeat;filter:blur(' + bl + 'px);clip-path:inset(' + bl + 'px' + (radio ? ' round ' + radio : '') + ')}');
      } else if (bg) r.push('background:' + bg + '!important');
      if (col) r.push('color:' + col + '!important');
      if (colorOk(e.sc)) {
        var sd = Math.max(0, Math.min(20, num(e.sd, 2))), sb = Math.max(0, Math.min(30, num(e.sb, 6)));
        r.push('text-shadow:' + sd + 'px ' + sd + 'px ' + sb + 'px ' + colorOk(e.sc) + '!important');
      }
      if (radio) r.push('border-radius:' + radio + '!important');
      if (r.length) out.push(sel + '{' + r.join(';') + '}');
      extra.forEach(function (x) { out.push(x); });
    });
    return out.join('\n');
  }
  /* ---- textos editados desde el Editor visual (clave «tx» dentro de «estilos»: posición del nodo de texto -> texto nuevo) ---- */
  var TXT_TOC = [];
  function origTxt(n) { for (var i = 0; i < TXT_TOC.length; i++) if (TXT_TOC[i].n === n) return TXT_TOC[i].o; return n.nodeValue; }
  function aplicarTxEdit(est) {
    for (var k = TXT_TOC.length - 1; k >= 0; k--) { try { TXT_TOC[k].n.nodeValue = TXT_TOC[k].o; } catch (x) {} }
    TXT_TOC = [];
    Object.keys(est || {}).forEach(function (sel) {
      var e = est[sel]; if (!e || !e.tx || !SEL_OK.test(sel)) return;
      var els; try { els = document.querySelectorAll(sel); } catch (x) { return; }
      [].forEach.call(els, function (el) {
        Object.keys(e.tx).forEach(function (i) {
          var n = el.childNodes[+i]; if (!n || n.nodeType !== 3) return;
          var o = n.nodeValue; if (!o.trim()) return;
          TXT_TOC.push({ n: n, o: o });
          n.nodeValue = o.match(/^\s*/)[0] + String(e.tx[i]) + o.match(/\s*$/)[0];
        });
      });
    });
  }
  function aplicarEstilos(d, tema) {
    var st = $('campus-plantilla-css');
    if (!st) { st = document.createElement('style'); st.id = 'campus-plantilla-css'; document.head.appendChild(st); }
    st.textContent = editor.on ? '' : cssDe(leerEstilos(tema), d);
    if (!editor.on) aplicarTxEdit(leerEstilos(tema));
  }
  function clasesDe(el) {
    return Array.prototype.filter.call(el.classList, function (c) { return /^[A-Za-z][\w-]*$/.test(c) && !ESTADO.test(c); }).slice(0, 2);
  }
  function selDe(el, todos) {
    if (todos) { var c0 = clasesDe(el); return c0.length ? el.tagName.toLowerCase() + '.' + c0.join('.') : ''; }
    var partes = [], cur = el;
    while (cur && cur !== document.documentElement && partes.length < 7) {
      if (cur.id && /^[A-Za-z][\w-]*$/.test(cur.id)) { partes.unshift('#' + cur.id); break; }
      var c = clasesDe(cur), s = cur.tagName.toLowerCase() + (c.length ? '.' + c.join('.') : ''), p = cur.parentElement;
      if (p) {
        var iguales = Array.prototype.filter.call(p.children, function (h) { return h.matches(s); });
        if (iguales.length > 1) s += ':nth-child(' + (Array.prototype.indexOf.call(p.children, cur) + 1) + ')';
      }
      partes.unshift(s);
      try { if (document.querySelectorAll(partes.join(' > ')).length === 1) break; } catch (e) {}
      cur = cur.parentElement;
    }
    return partes.join(' > ');
  }
  function iniciarEditor() {
    if (editor.on || !hasDOM || !DATA) return;
    var d = DATA, tema = resolverTema(d, new Date());
    var est = JSON.parse(JSON.stringify(leerEstilos(tema)));
    editor.on = true; aplicarEstilos(d, tema);
    /* El Panel master del index (#mst) se oculta para ver el campus; queda como botón en la barra */
    var prevAntes = null; try { prevAntes = localStorage.getItem(PREV_KEY); } catch (e) {}
    var mstEl = $('mst'), mstEstaba = !!(mstEl && !mstEl.hidden);
    if (mstEl) mstEl.hidden = true;
    var chrome = document.createElement('style');
    chrome.textContent = [
      '#cv-bar{position:fixed;top:0;left:0;right:0;z-index:2147483000;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;background:#17261d;color:#fff;font:600 .85rem system-ui;animation:cvDown .22s ease}',
      '@keyframes cvDown{from{transform:translateY(-100%);opacity:0}to{transform:none;opacity:1}}@keyframes cvUp{from{transform:translateY(100%);opacity:0}to{transform:none;opacity:1}}@keyframes cvPop{from{transform:translateX(-50%) scale(.85);opacity:0}to{transform:translateX(-50%);opacity:1}}@keyframes cvFade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
      '#cv-bar select{padding:7px;border-radius:8px;max-width:170px;font:600 .8rem system-ui}#cv-bar span{opacity:.75;font-weight:500;flex:1;min-width:120px}',
      '.cv-ui button{padding:8px 12px;border-radius:9px;font:700 .8rem system-ui;cursor:pointer;background:#fff;color:#17261d;border:1px solid #ccd;transition:transform .12s,background .15s}.cv-ui button:hover:not(:disabled){transform:translateY(-1px)}.cv-ui button:disabled{opacity:.4;cursor:default}',
      '#cv-bar #cv-save,#cv-pop #cv-ok{background:#f07d00;color:#fff;border-color:#f07d00}#cv-bar #cv-ver{background:#00963f;color:#fff;border-color:#00963f;display:inline-flex;gap:6px;align-items:center}',
      '.cv-ui .cv-ico{padding:8px 10px;display:inline-flex;align-items:center}',
      '#cv-pop{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;max-height:60vh;display:flex;flex-direction:column;background:#fff;color:#17261d;border-top:3px solid #f07d00;font:500 .85rem system-ui;box-shadow:0 -8px 24px rgba(0,0,0,.25);animation:cvUp .22s ease}',
      '#cv-grip{flex:none;height:16px;cursor:ns-resize;touch-action:none;display:grid;place-items:center}#cv-grip:before{content:"";width:46px;height:4px;border-radius:4px;background:#c9d1cc}',
      '#cv-head{flex:none;display:flex;gap:6px;align-items:center;padding:0 10px 6px;overflow-x:auto;scrollbar-width:none}#cv-head .cv-sp{flex:1}#cv-head .cv-tab{border-radius:999px;white-space:nowrap}#cv-head .cv-tab.on{background:#17261d;color:#fff;border-color:#17261d}',
      '#cv-scroll{flex:1;min-height:0;overflow:auto;padding:2px 12px 12px}',
      '#cv-pop .cv-r{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 0}#cv-pop input[type=text]{flex:1;min-width:180px;padding:9px;border:1.5px solid #ccd;border-radius:8px}',
      '#cv-pop code{font-size:.72rem;word-break:break-all;background:#eef;padding:2px 5px;border-radius:5px}',
      '#cv-pop .cv-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;animation:cvFade .18s ease}',
      '#cv-pop .cv-c{border:1px solid #e3e7e4;border-radius:12px;padding:10px 12px;background:#fafcfb}#cv-pop .cv-c h5{margin:0 0 6px;font:800 .72rem system-ui;color:#5a6a60;text-transform:uppercase;letter-spacing:.05em}',
      '#cv-pop .cv-rg{display:flex;align-items:center;gap:10px;margin:8px 0}#cv-pop .cv-rg>span{min-width:92px;font-weight:600}#cv-pop .cv-rg input[type=range]{flex:1;min-width:90px;height:30px;accent-color:#f07d00}#cv-pop .cv-rg output{min-width:34px;text-align:right;font-weight:700}',
      '#cv-pop input[type=color]{width:50px;height:38px;padding:2px;border:1.5px solid #ccd;border-radius:9px;cursor:pointer;background:#fff}',
      '#cv-pop .cv-n{width:76px;padding:8px;font:700 1rem system-ui;border:1.5px solid #ccd;border-radius:9px;text-align:center}',
      '#cv-pop .cv-q{background:#fff1f1;color:#b3212f;border-color:#f1c0c4}',
      '#cv-pop .cv-st{font-size:.75rem;color:#7b8a80;flex:1}#cv-pop .cv-st.on{color:#00873a;font-weight:700}',
      '#cv-pop .cv-chip{display:inline-flex;align-items:center;gap:2px;padding:3px 3px 3px 10px;border-radius:999px;background:#fff3e6;color:#8a4a00;border:1px solid #ffd7a8;font:700 .74rem system-ui;animation:cvFade .15s ease}#cv-pop .cv-chip button{padding:1px 7px;border-radius:999px;border:0;background:transparent;color:#b3212f}',
      '#cv-pop .cv-sw{display:inline-flex;gap:6px;align-items:center;font-weight:600}',
      '#cv-pop .cv-an{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:6px}#cv-pop .cv-an button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px;font-size:.74rem}#cv-pop .cv-an button b{font-size:1.35rem;line-height:1}#cv-pop .cv-an button.on{outline:2px solid #f07d00;background:#fff3e6}',
      '#cv-pop .cv-hint{padding:14px;color:#5a6a60;text-align:center}',
      '#cv-pop textarea.cv-tx{width:100%;box-sizing:border-box;min-height:62px;padding:9px;border:1.5px solid #ccd;border-radius:8px;font:600 .95rem system-ui;resize:vertical}#cv-pop .cv-ori{font-size:.72rem;color:#7b8a80;margin-top:4px;word-break:break-word}',
      '#cv-flash{display:none;margin:4px 0;padding:7px 12px;border-radius:9px;background:#e6f6ec;color:#0a5a2b;font-weight:700}',
      '#cv-info{font:600 .78rem system-ui;color:#3b4a40;padding-bottom:7px;margin-bottom:4px;border-bottom:1px solid #e3e7e4;line-height:1.4;word-break:break-word}#cv-info a{color:#c25f00}',
      '.cv-ui.cv-pill{position:fixed;left:50%;transform:translateX(-50%);z-index:2147483000;display:none;padding:7px 16px;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.35);animation:cvPop .2s ease}#cv-pt{top:6px;background:#17261d!important;color:#fff!important;border-color:#17261d!important}#cv-pb{bottom:6px;background:#f07d00!important;color:#fff!important;border-color:#f07d00!important}',
      '#cv-vbar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483100;display:none;gap:8px;align-items:center;padding:6px 8px 6px 14px;border-radius:999px;background:rgba(23,38,29,.92);color:#fff;font:600 .78rem system-ui;box-shadow:0 6px 20px rgba(0,0,0,.4);opacity:.85;transition:opacity .2s;white-space:nowrap;max-width:96vw;overflow-x:auto}#cv-vbar:hover{opacity:1}',
      'html.cv-vista #cv-vbar{display:flex}html.cv-vista .cv-ui:not(#cv-vbar){display:none!important}html.cv-vista .cv-hov,html.cv-vista .cv-sel{outline:none!important}',
      '.cv-hov{outline:2px dashed #f07d00!important;outline-offset:-2px}.cv-sel{outline:3px solid #f07d00!important;outline-offset:-3px}#campus-master{z-index:2147483200!important}#cv-out{position:fixed;right:12px;top:calc(var(--cvh,50px) + 8px);z-index:2147483100;padding:10px 16px;border:0;border-radius:999px;background:#d7263d;color:#fff;font:700 .85rem system-ui;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer}#campus-prev{display:none!important}',
      'html.cv-on{padding-top:var(--cvh,0px);padding-bottom:var(--cvp,0px);scroll-padding-top:var(--cvh,0px);transition:padding .22s ease}html.cv-on header{top:var(--cvh,0px)!important}html.cv-on #gate{top:var(--cvh,0px)!important;bottom:var(--cvp,0px)!important}'
    ].join('\n');
    var edit = document.createElement('style'); edit.id = 'campus-edit-css';
    function svg(p, z) { return '<svg viewBox="0 0 24 24" width="' + (z || 14) + '" height="' + (z || 14) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px">' + p + '</svg>'; }
    var ICO_MST = svg('<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>');
    var ICO_UP = svg('<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>');
    var ICO_EYE = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', 15);
    var ICO_UNDO = svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>', 16);
    var ICO_REDO = svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>', 16);
    function chev(dir) { return svg('<path d="' + (dir === 'up' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6') + '"/>', 16); }

    /* ---- barra de arriba ---- */
    var bar = document.createElement('div'); bar.id = 'cv-bar'; bar.className = 'cv-ui';
    bar.innerHTML = '<b>Editor visual</b>' + (mstEl ? '<button id="cv-mst" type="button">' + ICO_MST + ' Panel master</button>' : '') + (document.getElementById('gate') ? '<button id="cv-gate" type="button">Bienvenida</button>' : '') +
      '<span>Toca cualquier parte del campus</span>' +
      '<button id="cv-und" class="cv-ico" type="button" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" disabled>' + ICO_UNDO + '</button><button id="cv-red" class="cv-ico" type="button" title="Rehacer (Ctrl+Mayús+Z)" aria-label="Rehacer" disabled>' + ICO_REDO + '</button>' +
      '<select id="cv-tema"></select><button id="cv-ver" type="button" title="Ver el campus como quedaría, con animaciones">' + ICO_EYE + ' Ver como</button><button id="cv-lista" type="button">Mis plantillas</button><button id="cv-save" type="button">Guardar plantilla</button><button id="cv-salir" type="button">Salir</button>' +
      '<button id="cv-bmin" class="cv-ico" type="button" title="Ocultar barra" aria-label="Ocultar barra">' + chev('up') + '</button>';

    /* ---- panel de abajo: pestañas, se oculta con la flecha y se estira arrastrando el borde ---- */
    var TABS = [['texto', 'Texto'], ['aspecto', 'Color'], ['imagen', 'Imagen'], ['esquinas', 'Esquinas'], ['anim', 'Animación'], ['lados', 'Columnas']];
    var ELEM = { texto: 1, aspecto: 1, imagen: 1, esquinas: 1 };
    var popBox = document.createElement('div'); popBox.id = 'cv-pop'; popBox.className = 'cv-ui';
    popBox.innerHTML = '<div id="cv-grip" title="Arrastra para cambiar el alto · doble toque para restablecer"></div>' +
      '<div id="cv-head">' + TABS.map(function (t) { return '<button class="cv-tab" type="button" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '<span class="cv-sp"></span><button id="cv-pmin" class="cv-ico" type="button" title="Ocultar panel" aria-label="Ocultar panel">' + chev('down') + '</button></div>' +
      '<div id="cv-scroll"><div id="cv-flash"></div><div id="cv-info"></div><div id="cv-sub"></div><div id="cv-body"></div></div>';
    var headEl = popBox.querySelector('#cv-head'), flashEl = popBox.querySelector('#cv-flash'), info = popBox.querySelector('#cv-info'), subEl = popBox.querySelector('#cv-sub'), pop = popBox.querySelector('#cv-body');
    var pt = document.createElement('button'); pt.id = 'cv-pt'; pt.type = 'button'; pt.className = 'cv-ui cv-pill'; pt.innerHTML = chev('down') + ' Barra';
    var pb = document.createElement('button'); pb.id = 'cv-pb'; pb.type = 'button'; pb.className = 'cv-ui cv-pill'; pb.innerHTML = chev('up') + ' Panel';
    var vbar = document.createElement('div'); vbar.id = 'cv-vbar'; vbar.className = 'cv-ui';
    vbar.innerHTML = '<span>Vista previa · los botones no se activan</span>' + (document.getElementById('gate') ? '<button id="cv-vgate" type="button">Ver bienvenida</button>' : '') + '<button id="cv-vrep" type="button">↻ Repetir animación</button><button id="cv-vback" type="button" class="cv-pri" style="background:#f07d00;color:#fff;border-color:#f07d00">← Volver al editor</button>';
    var fuera = document.createElement('button'); fuera.id = 'cv-out'; fuera.type = 'button'; fuera.className = 'cv-ui'; fuera.textContent = '✕ Salir del editor';
    document.head.appendChild(chrome); document.head.appendChild(edit);
    [bar, popBox, pt, pb, vbar, fuera].forEach(function (x) { document.body.appendChild(x); });

    /* La barra negra y la de abajo empujan la página: no tapan nada (y si se ocultan, la página recupera su espacio) */
    var rootEl = document.documentElement; rootEl.classList.add('cv-on');
    var barMin = false, popMin = false, vistaOn = false;
    function medir() { rootEl.style.setProperty('--cvh', bar.offsetHeight + 'px'); rootEl.style.setProperty('--cvp', popBox.offsetHeight + 'px'); }
    function ajustarVisibles() {
      bar.style.display = barMin ? 'none' : ''; popBox.style.display = popMin ? 'none' : '';
      pt.style.display = barMin ? 'block' : 'none'; pb.style.display = popMin ? 'block' : 'none';
      fuera.style.display = barMin ? 'none' : '';
      rootEl.classList.toggle('cv-vista', vistaOn); medir();
    }
    medir(); window.addEventListener('resize', medir);
    var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    if (ro) { ro.observe(bar); ro.observe(popBox); }
    pt.onclick = function () { barMin = false; ajustarVisibles(); };
    pb.onclick = function () { popMin = false; ajustarVisibles(); };
    bar.querySelector('#cv-bmin').onclick = function () { barMin = true; ajustarVisibles(); };
    popBox.querySelector('#cv-pmin').onclick = function () { popMin = true; ajustarVisibles(); };
    var grip = popBox.querySelector('#cv-grip');
    grip.onpointerdown = function (e) {
      e.preventDefault(); var y0 = e.clientY, h0 = popBox.offsetHeight;
      try { grip.setPointerCapture(e.pointerId); } catch (x) {}
      grip.onpointermove = function (ev) { var h = Math.max(110, Math.min(window.innerHeight * .85, h0 + (y0 - ev.clientY))); popBox.style.maxHeight = h + 'px'; popBox.style.height = h + 'px'; };
      grip.onpointerup = grip.onpointercancel = function () { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; };
    };
    grip.ondblclick = function () { popBox.style.height = ''; popBox.style.maxHeight = ''; };

    /* ---- estado del editor ---- */
    var vista = tema, sel = null, hov = null, todos = false, editId = '', tab = 'aspecto';
    var anim = animDe(tema);
    var hist = [], rehist = [], burst = 0;
    var flT = 0, anT = 0;
    function flash(msg) { flashEl.textContent = msg; flashEl.style.display = 'block'; clearTimeout(flT); flT = setTimeout(function () { flashEl.style.display = 'none'; }, 6000); }
    function animDe(t) {
      var tipo = t ? String(t.animacion || '').toLowerCase() : '';
      if (TIPOS.indexOf(tipo) < 0) tipo = '';
      return { tipo: tipo, cant: t ? num(t.cantidad, CANT_DEF[tipo] || 60) : (CANT_DEF[tipo] || 60), vel: t ? num(t.velocidad, 1) : 1, cols: t ? String(t.colores || '').split(',').map(function (x) { return x.trim(); }).filter(colorOk) : [] };
    }
    function animar() {
      if (!anim.tipo) { Motor.detener(); return; }
      Motor.iniciar(anim.tipo, anim.cols, anim.cant, anim.vel, intensidad(DATA));
    }
    function animarDeb() { clearTimeout(anT); anT = setTimeout(animar, 140); }

    /* ---- deshacer / rehacer (cada cambio de color, imagen, esquinas o columnas) ---- */
    function botonesUR() { bar.querySelector('#cv-und').disabled = !hist.length; bar.querySelector('#cv-red').disabled = !rehist.length; }
    function snap(nuevo) {
      if (nuevo && burst) { clearTimeout(burst); burst = 0; }
      if (burst) clearTimeout(burst);
      else { hist.push(JSON.stringify(est)); if (hist.length > 80) hist.shift(); rehist = []; botonesUR(); }
      burst = setTimeout(function () { burst = 0; }, 700);
    }
    function restaurar(de, a) {
      if (!de.length) return;
      a.push(JSON.stringify(est)); est = JSON.parse(de.pop()); burst = 0;
      pintar(); botonesUR(); render();
    }
    bar.querySelector('#cv-und').onclick = function () { restaurar(hist, rehist); };
    bar.querySelector('#cv-red').onclick = function () { restaurar(rehist, hist); };

    /* ---- información de la plantilla ---- */
    function infoHtml(t) {
      var cfg = (DATA && DATA.config) || {}, mu = (t && t.musica_url) || cfg.musica_url || '', p = [];
      p.push('Tema: <b>' + (t ? esc(t.nombre || t.id) : 'sin tema (diseño base)') + '</b>');
      if (t && (t.inicio || t.fin)) p.push(esc(t.inicio || '') + ' → ' + esc(t.fin || ''));
      if (t && t.animacion) p.push('Animación: ' + esc(t.animacion));
      if (t && t.hero_titulo) p.push('Banner: ' + esc(t.hero_titulo));
      var corto = mu.length > 70 ? mu.slice(0, 67) + '…' : mu;
      p.push('Música: ' + (mu ? (/^https?:\/\//i.test(mu) ? '<a href="' + esc(mu) + '" target="_blank" rel="noopener">' + esc(corto) + '</a>' : esc(corto)) + ((t && t.musica_url) ? '' : ' (general)') : 'ninguna'));
      return p.join(' · ');
    }
    function pintarInfo() { info.innerHTML = infoHtml(vista); }
    pintarInfo();
    function temaDe(id) { return ((DATA && DATA.temas) || []).filter(function (x) { return x.id === id; })[0] || null; }
    function llenarSelect() {
      var sl = bar.querySelector('#cv-tema');
      sl.innerHTML = '<option value="">+ Nueva plantilla</option>' + ((DATA && DATA.temas) || []).map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.nombre || t.id) + '</option>'; }).join('');
      sl.value = editId;
    }
    llenarSelect();

    function propio(t) { return t && t.closest && t.closest('.cv-ui,#campus-master,#mst'); }
    function pintar() { edit.textContent = cssDe(est, DATA); aplicarTxEdit(est); }
    function clave() { return selDe(sel, todos) || selDe(sel, false); }
    function hex(v) { return colorOk(v) && /^#[0-9a-f]{6}$/i.test(v) ? v : '#ffffff'; }
    function soltar() {
      if (sel) { sel.classList.remove('cv-sel'); sel = null; }
      if (hov) { hov.classList.remove('cv-hov'); hov = null; }
    }
    function ayuda() { return gateOn ? 'Pantalla de bienvenida: toca cualquier parte para cambiarla, o el borde para editar las columnas.' : 'Toca un texto, botón, tarjeta, banner o el fondo del campus: en «Texto» cambias lo que dice; en las otras pestañas, color o imagen.'; }
    var q = function (id) { return pop.querySelector(id); };

    /* ---- cambios sobre el elemento elegido, con opción de quitar cada uno ---- */
    var NOMBRE = { bg: 'Fondo', col: 'Texto', img: 'Imagen', sc: 'Sombra', r: 'Esquinas', bl: 'Difuminado', ov: 'Oscurecido' };
    var GRUPO = { sc: ['sc', 'sb', 'sd'] };
    function poner(campo, v) {
      snap(); var k = clave(), o = est[k] = est[k] || {};
      if (v) o[campo] = v; else delete o[campo];
      if (!Object.keys(o).length) delete est[k];
      pintar(); vivo();
    }
    function quitar(campo) {
      var k = clave(), o = est[k]; if (!o) return; snap(true);
      (GRUPO[campo] || [campo]).forEach(function (c) { delete o[c]; });
      if (!Object.keys(o).length) delete est[k];
      pintar(); render();
    }
    function quitarTodo() {
      snap(true); [selDe(sel, true), selDe(sel, false)].forEach(function (k) { if (k) delete est[k]; });
      pintar(); render();
    }
    /* actualiza las etiquetas «Aplicado» y los botones ✕ sin cerrar el selector de color que se está usando */
    function vivo() {
      pintarSub();
      var cur = est[clave()] || {};
      [].forEach.call(pop.querySelectorAll('[data-q]'), function (b) { b.disabled = !cur[b.getAttribute('data-q')]; });
      [].forEach.call(pop.querySelectorAll('[data-st]'), function (s) { var on = !!cur[s.getAttribute('data-st')]; s.textContent = on ? 'Aplicado' : 'Sin cambio'; s.classList.toggle('on', on); });
    }
    function pintarSub() {
      var cur = est[clave()] || {};
      var chips = Object.keys(NOMBRE).filter(function (c) { return cur[c]; }).map(function (c) { return '<span class="cv-chip">' + NOMBRE[c] + '<button type="button" data-qc="' + c + '" title="Quitar ' + NOMBRE[c].toLowerCase() + '" aria-label="Quitar ' + NOMBRE[c].toLowerCase() + '">✕</button></span>'; }).join('');
      var eTx = est[selDe(sel, false)];
      if (eTx && eTx.tx) chips += '<span class="cv-chip">Texto<button type="button" data-qc="tx" title="Restaurar el texto original" aria-label="Restaurar el texto original">✕</button></span>';
      subEl.innerHTML = '<div class="cv-r"><code>' + esc(clave()) + '</code><button id="cv-up" type="button">↑ Elemento padre</button><label class="cv-sw"><input type="checkbox" id="cv-todos"' + (todos ? ' checked' : '') + '> Aplicar a todos los iguales</label><button id="cv-ok" type="button">Listo</button></div>' +
        '<div class="cv-r">' + (chips ? '<small>Aplicado aquí:</small>' + chips + '<button class="cv-q" id="cv-qall" type="button">Quitar todo</button>' : '<small>Este elemento aún no tiene cambios.</small>') + '</div>';
    }
    subEl.onclick = function (e) {
      var b = e.target.closest('button'); if (!b || !sel) return;
      if (b.getAttribute('data-qc') === 'tx') quitarTx();
      else if (b.hasAttribute('data-qc')) quitar(b.getAttribute('data-qc'));
      else if (b.id === 'cv-qall') quitarTodo();
      else if (b.id === 'cv-up') { if (sel.parentElement && sel.parentElement !== document.documentElement) elegir(sel.parentElement); }
      else if (b.id === 'cv-ok') { soltar(); render(); }
    };
    subEl.onchange = function (e) { if (e.target.id === 'cv-todos') { todos = e.target.checked; render(); } };

    /* ---- pestañas ---- */
    /* ---- pestaña Texto: cambiar lo que dice el elemento tocado ---- */
    function nodosTxt(el, cur) {
      var r = [];
      if (/^(SCRIPT|STYLE|TEXTAREA|SELECT)$/.test(el.tagName)) return r;
      for (var i = 0; i < el.childNodes.length; i++) {
        var n = el.childNodes[i];
        if (n.nodeType === 3 && (n.nodeValue.trim() || (cur && cur[i] !== undefined))) r.push({ i: i, n: n });
      }
      return r;
    }
    function vivoTx() {
      var c = (est[selDe(sel, false)] || {}).tx || {};
      [].forEach.call(pop.querySelectorAll('[data-tst]'), function (x) { var on = c[x.getAttribute('data-tst')] !== undefined; x.textContent = on ? 'Modificado' : 'Sin cambio'; x.classList.toggle('on', on); });
      [].forEach.call(pop.querySelectorAll('[data-tr]'), function (b) { b.disabled = c[b.getAttribute('data-tr')] === undefined; });
    }
    function ponerTx(i, val) {
      snap(); var k = selDe(sel, false), o = est[k] = est[k] || {}, n = sel.childNodes[i];
      var orig = n ? origTxt(n).trim() : '';
      var v = val === null ? null : String(val).replace(/\s*[\r\n]+\s*/g, ' ').slice(0, 300);
      o.tx = o.tx || {};
      if (v === null || v.trim() === orig) delete o.tx[i]; else o.tx[i] = v;
      if (!Object.keys(o.tx).length) delete o.tx;
      if (!Object.keys(o).length) delete est[k];
      pintar(); pintarSub(); if (tab === 'texto') vivoTx();
    }
    function quitarTx() {
      var k = selDe(sel, false), o = est[k]; if (!o) return; snap(true);
      delete o.tx; if (!Object.keys(o).length) delete est[k];
      pintar(); render();
    }
    function tabTexto() {
      var k = selDe(sel, false), cur = (est[k] && est[k].tx) || {}, lst = nodosTxt(sel, cur);
      if (!lst.length) { pop.innerHTML = '<div class="cv-hint">Este elemento no tiene texto propio. Toca directamente sobre las letras, o usa «↑ Elemento padre» / «↓» según donde esté el texto.</div>'; return; }
      pop.innerHTML = '<div class="cv-g">' + lst.map(function (x, j) {
        var v = cur[x.i] !== undefined ? cur[x.i] : x.n.nodeValue.trim(), o = origTxt(x.n).trim();
        return '<div class="cv-c"><h5>Texto' + (lst.length > 1 ? ' ' + (j + 1) : '') + '</h5>' +
          '<textarea class="cv-tx" data-i="' + x.i + '" maxlength="300" rows="2" aria-label="Texto">' + esc(v) + '</textarea>' +
          '<div class="cv-r"><span class="cv-st" data-tst="' + x.i + '"></span><button class="cv-q" type="button" data-tr="' + x.i + '">↺ Original</button></div>' +
          '<div class="cv-ori">Original: ' + esc(o.length > 80 ? o.slice(0, 77) + '…' : o) + '</div></div>';
      }).join('') + '</div>';
      [].forEach.call(pop.querySelectorAll('.cv-tx'), function (ta) {
        ta.oninput = function () { ponerTx(+ta.getAttribute('data-i'), ta.value); };
      });
      [].forEach.call(pop.querySelectorAll('[data-tr]'), function (b) {
        b.onclick = function () { snap(true); ponerTx(+b.getAttribute('data-tr'), null); render(); };
      });
      vivoTx();
    }
    function tabAspecto() {
      var cur = est[clave()] || {};
      pop.innerHTML = '<div class="cv-g">' +
        '<div class="cv-c"><h5>Fondo</h5><div class="cv-r"><input type="color" id="cv-bg" value="' + hex(cur.bg) + '" aria-label="Color de fondo"><span class="cv-st" data-st="bg"></span><button class="cv-q" type="button" data-q="bg">✕ Quitar</button></div><small>Elige un color para aplicarlo; con ✕ vuelve al original.</small></div>' +
        '<div class="cv-c"><h5>Color del texto</h5><div class="cv-r"><input type="color" id="cv-col" value="' + hex(cur.col) + '" aria-label="Color del texto"><span class="cv-st" data-st="col"></span><button class="cv-q" type="button" data-q="col">✕ Quitar</button></div><small>Cambia el color de las letras de este elemento.</small></div>' +
        '<div class="cv-c"><h5>Sombra del texto</h5><div class="cv-r"><input type="color" id="cv-sc" value="' + (cur.sc ? hex(cur.sc) : '#000000') + '" aria-label="Color de la sombra"><span class="cv-st" data-st="sc"></span><button class="cv-q" type="button" data-q="sc">✕ Quitar</button></div>' +
        '<div class="cv-rg"><span>Desenfoque</span><input type="range" id="cv-sb" min="0" max="30" value="' + esc(cur.sb || '6') + '"><output id="cv-sbo"></output></div>' +
        '<div class="cv-rg"><span>Distancia</span><input type="range" id="cv-sd" min="0" max="20" value="' + esc(cur.sd || '2') + '"><output id="cv-sdo"></output></div></div></div>';
      q('#cv-bg').oninput = function () { poner('bg', this.value); };
      q('#cv-col').oninput = function () { poner('col', this.value); };
      function sombra() { q('#cv-sbo').textContent = q('#cv-sb').value; q('#cv-sdo').textContent = q('#cv-sd').value; poner('sc', q('#cv-sc').value); poner('sb', q('#cv-sb').value); poner('sd', q('#cv-sd').value); }
      q('#cv-sbo').textContent = q('#cv-sb').value; q('#cv-sdo').textContent = q('#cv-sd').value;
      q('#cv-sc').oninput = q('#cv-sb').oninput = q('#cv-sd').oninput = sombra;
      vivo();
    }
    function tabImagen() {
      var cur = est[clave()] || {}, nombres = Object.keys((DATA && DATA.imagenes) || {}).sort(), u = cur.img ? urlImgMant(DATA, cur.img) : '';
      pop.innerHTML = '<div class="cv-g"><div class="cv-c"><h5>Imagen de fondo</h5>' +
        '<div class="cv-r"><input id="cv-img" type="text" list="cv-imgs" placeholder="Nombre de una imagen subida o enlace https" value="' + esc(cur.img || '') + '"></div>' +
        '<div class="cv-r"><button id="cv-sub" type="button">' + ICO_UP + ' Subir imagen o GIF</button><button class="cv-q" type="button" data-q="img">✕ Quitar imagen</button><input id="cv-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden><span id="cv-subm"></span></div>' +
        (u ? '<div class="cv-r"><img id="cv-th" src="' + esc(u) + '" alt="" style="max-height:72px;max-width:100%;border-radius:8px;border:1px solid #e3e7e4"></div>' : '') +
        '<datalist id="cv-imgs">' + nombres.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist></div>' +
        '<div class="cv-c"><h5>Efectos de la imagen</h5>' +
        '<div class="cv-rg"><span>Difuminar</span><input type="range" id="cv-bl" min="0" max="30" value="' + esc(cur.bl || '0') + '"><output id="cv-blo"></output></div>' +
        '<div class="cv-rg"><span>Oscurecer</span><input type="range" id="cv-ov" min="0" max="80" value="' + esc(cur.ov || '0') + '"><output id="cv-ovo"></output></div>' +
        '<div class="cv-r"><button class="cv-q" type="button" data-q="bl">✕ Quitar difuminado</button><button class="cv-q" type="button" data-q="ov">✕ Quitar oscurecido</button></div></div></div>';
      var th = q('#cv-th'); if (th) th.onerror = function () { this.style.display = 'none'; };
      q('#cv-img').onchange = q('#cv-img').oninput = function () { poner('img', this.value.trim()); };
      q('#cv-blo').textContent = q('#cv-bl').value; q('#cv-ovo').textContent = q('#cv-ov').value;
      q('#cv-bl').oninput = function () { q('#cv-blo').textContent = this.value; poner('bl', +this.value > 0 ? this.value : ''); };
      q('#cv-ov').oninput = function () { q('#cv-ovo').textContent = this.value; poner('ov', +this.value > 0 ? this.value : ''); };
      q('#cv-sub').onclick = function () { q('#cv-file').click(); };
      q('#cv-file').onchange = function () {
        var f = this.files[0], m = q('#cv-subm'); if (!f) return;
        if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { m.textContent = 'Usa PNG, JPG, WEBP o GIF.'; return; }
        if (f.size > 4 * 1024 * 1024) { m.textContent = 'Máximo 4 MB.'; return; }
        m.textContent = 'Subiendo…';
        var rd = new FileReader();
        rd.onload = function () {
          post('subir_imagen', { nombre: f.name, mime: f.type, base64: String(rd.result).split(',')[1] }).then(function (j) {
            DATA.imagenes = DATA.imagenes || {}; DATA.imagenes[String(j.nombre).toLowerCase()] = j.url;
            poner('img', j.nombre); render(); flash('Imagen subida ✓');
          }).catch(function (er) { m.textContent = er.message; });
        };
        rd.readAsDataURL(f);
      };
      vivo();
    }
    function tabEsquinas() {
      var cur = est[clave()] || {}, rs = String(cur.r || '').split(','), NM = ['Superior izquierda', 'Superior derecha', 'Inferior derecha', 'Inferior izquierda'];
      var vals = [0, 1, 2, 3].map(function (i) { return Math.max(0, Math.min(200, parseInt(rs[i], 10) || 0)); });
      var fila = function (i) { return '<div class="cv-rg"><span>' + NM[i] + '</span><input type="range" id="cv-s' + (i + 1) + '" min="0" max="100" value="' + Math.min(100, vals[i]) + '"><input class="cv-n" type="number" id="cv-r' + (i + 1) + '" min="0" max="200" value="' + vals[i] + '"></div>'; };
      var todasV = vals.every(function (x) { return x === vals[0]; }) ? vals[0] : 0;
      pop.innerHTML = '<div class="cv-g" style="grid-template-columns:minmax(150px,200px) 1fr">' +
        '<div class="cv-c" style="text-align:center"><h5>Así se ve</h5><div id="cv-prev" style="width:130px;height:130px;margin:8px auto;background:linear-gradient(135deg,#00963f,#0a3d1f);box-shadow:0 6px 16px rgba(0,0,0,.25);border-radius:' + vals.map(function (x) { return Math.min(x, 65) + 'px'; }).join(' ') + ';transition:border-radius .12s"></div><button class="cv-q" type="button" data-q="r">✕ Quitar esquinas</button></div>' +
        '<div class="cv-c"><h5>Esquinas (px)</h5>' +
        '<div class="cv-rg"><span><b>Todas</b></span><input type="range" id="cv-sa" min="0" max="100" value="' + Math.min(100, todasV) + '"><input class="cv-n" type="number" id="cv-ra" min="0" max="200" value="' + todasV + '"></div>' +
        [0, 1, 2, 3].map(fila).join('') +
        '<div class="cv-r"><small>Rápido:</small>' + [['Recto', 0], ['Suave', 12], ['Redondo', 28], ['Píldora', 200]].map(function (p) { return '<button type="button" data-pr="' + p[1] + '">' + p[0] + '</button>'; }).join('') + '</div></div></div>';
      var pv = q('#cv-prev');
      function lim(v) { return Math.max(0, Math.min(200, parseInt(v, 10) || 0)); }
      function esq() {
        var v = [1, 2, 3, 4].map(function (n) { return lim(q('#cv-r' + n).value); });
        pv.style.borderRadius = v.map(function (x) { return Math.min(x, 65) + 'px'; }).join(' ');
        poner('r', v.some(Boolean) ? v.join(',') : '');
      }
      function todas(v) {
        v = lim(v); [1, 2, 3, 4].forEach(function (n) { q('#cv-r' + n).value = v; q('#cv-s' + n).value = Math.min(100, v); });
        q('#cv-sa').value = Math.min(100, v); q('#cv-ra').value = v; esq();
      }
      [1, 2, 3, 4].forEach(function (n) {
        q('#cv-s' + n).oninput = function () { q('#cv-r' + n).value = this.value; esq(); };
        q('#cv-r' + n).oninput = function () { q('#cv-s' + n).value = Math.min(100, lim(this.value)); esq(); };
      });
      q('#cv-sa').oninput = function () { todas(this.value); };
      q('#cv-ra').oninput = function () { todas(this.value); };
      [].forEach.call(pop.querySelectorAll('[data-pr]'), function (b) { b.onclick = function () { snap(true); todas(b.getAttribute('data-pr')); }; });
      vivo();
    }
    function tabAnim() {
      var rg = ANIM_RNG[anim.tipo] || [5, 200], defC = (ANIM_COL[anim.tipo] || []), cs = [0, 1, 2].map(function (i) { return hex(anim.cols[i] || defC[i] || defC[0] || '#ffffff'); });
      var cant = Math.max(rg[0], Math.min(rg[1], anim.cant));
      pop.innerHTML = '<div class="cv-g" style="grid-template-columns:minmax(260px,2fr) minmax(240px,1fr)">' +
        '<div class="cv-c"><h5>Animación de la plantilla</h5><div class="cv-an"><button type="button" data-an=""' + (anim.tipo ? '' : ' class="on"') + '><b>⛔</b>Ninguna</button>' +
        ANIMS.map(function (a) { return '<button type="button" data-an="' + a[0] + '"' + (anim.tipo === a[0] ? ' class="on"' : '') + '><b>' + a[2] + '</b>' + a[1] + '</button>'; }).join('') + '</div></div>' +
        '<div class="cv-c"><h5>Ajustes</h5>' + (anim.tipo ?
          '<div class="cv-rg"><span>Cantidad</span><input type="range" id="cv-ac" min="' + rg[0] + '" max="' + rg[1] + '" value="' + cant + '"><output id="cv-aco">' + cant + '</output></div>' +
          '<div class="cv-rg"><span>Velocidad</span><input type="range" id="cv-av" min="0.3" max="3" step="0.1" value="' + anim.vel + '"><output id="cv-avo">' + anim.vel + '</output></div>' +
          '<div class="cv-r"><small>Colores:</small><input type="color" id="cv-k0" value="' + cs[0] + '"><input type="color" id="cv-k1" value="' + cs[1] + '"><input type="color" id="cv-k2" value="' + cs[2] + '"><button type="button" id="cv-aq" class="cv-q">✕ Originales</button></div>' +
          '<div class="cv-r"><button type="button" id="cv-ar">↻ Repetir</button></div>' : '<small>Elige una animación para verla al instante. Se guarda junto con la plantilla.</small>') +
        '<small style="display:block;margin-top:6px">Para verla a pantalla completa pulsa «Ver como».</small></div></div>';
      [].forEach.call(pop.querySelectorAll('[data-an]'), function (b) {
        b.onclick = function () { anim.tipo = b.getAttribute('data-an'); anim.cant = CANT_DEF[anim.tipo] || 60; anim.cols = []; animar(); render(); };
      });
      if (!anim.tipo) return;
      q('#cv-ac').oninput = function () { anim.cant = +this.value; q('#cv-aco').textContent = this.value; animarDeb(); };
      q('#cv-av').oninput = function () { anim.vel = +this.value; q('#cv-avo').textContent = this.value; animarDeb(); };
      [0, 1, 2].forEach(function (i) { q('#cv-k' + i).oninput = function () { anim.cols = [0, 1, 2].map(function (n) { return q('#cv-k' + n).value; }); animarDeb(); }; });
      q('#cv-aq').onclick = function () { anim.cols = []; animar(); render(); };
      q('#cv-ar').onclick = animar;
    }
    function tabLados() {
      soltar();
      var cur = est['@lados'] || {}, cs = String(cur.col || '').split(','), car = cur.st === 'caramelo';
      pop.innerHTML = '<div class="cv-g"><div class="cv-c"><h5>Columnas de los costados (campus y bienvenida)</h5>' +
        '<div class="cv-r"><label>Estilo <select id="cv-ls"><option value="">Degradado</option><option value="caramelo"' + (car ? ' selected' : '') + '>Bastón de caramelo</option></select></label>' +
        '<label>Color 1 <input type="color" id="cv-l1" value="' + hex(cs[0] || (car ? '#d7263d' : '#0a3d1f')) + '"></label><label>Color 2 <input type="color" id="cv-l2" value="' + hex(cs[1] || cs[0] || (car ? '#ffffff' : '#00963f')) + '"></label></div>' +
        '<div class="cv-rg"><span>Ancho</span><input type="range" id="cv-lws" min="4" max="60" value="' + esc(cur.w || (car ? '14' : '8')) + '"><input type="number" class="cv-n" id="cv-lw" min="4" max="60" value="' + esc(cur.w || '') + '" placeholder="' + (car ? '14' : '8') + '"></div></div>' +
        '<div class="cv-c"><h5>Imagen que se repite (opcional)</h5><div class="cv-r"><input id="cv-li" type="text" list="cv-imgs2" placeholder="Nombre subido o enlace https" value="' + esc(cur.img || '') + '"></div>' +
        '<datalist id="cv-imgs2">' + Object.keys((DATA && DATA.imagenes) || {}).sort().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
        '<div class="cv-r"><button id="cv-lq" class="cv-q" type="button">✕ Quitar columnas</button></div></div></div>';
      function guardarLados() {
        snap();
        var o = { col: q('#cv-l1').value + ',' + q('#cv-l2').value };
        if (q('#cv-ls').value) o.st = q('#cv-ls').value;
        var w = parseInt(q('#cv-lw').value, 10); if (w) o.w = String(Math.max(4, Math.min(60, w)));
        var im = q('#cv-li').value.trim(); if (im) o.img = im;
        est['@lados'] = o; pintar();
      }
      q('#cv-ls').onchange = function () {
        var c = this.value === 'caramelo';
        q('#cv-l1').value = c ? '#d7263d' : '#0a3d1f'; q('#cv-l2').value = c ? '#ffffff' : '#00963f';
        q('#cv-lw').placeholder = c ? '14' : '8'; guardarLados();
      };
      ['#cv-l1', '#cv-l2'].forEach(function (i) { q(i).oninput = guardarLados; });
      q('#cv-lws').oninput = function () { q('#cv-lw').value = this.value; guardarLados(); };
      q('#cv-lw').oninput = function () { q('#cv-lws').value = this.value || 8; guardarLados(); };
      q('#cv-li').oninput = q('#cv-li').onchange = guardarLados;
      q('#cv-lq').onclick = function () { snap(true); delete est['@lados']; pintar(); render(); };
    }
    function render() {
      [].forEach.call(headEl.querySelectorAll('.cv-tab'), function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
      var hayEl = !!(ELEM[tab] && sel);
      subEl.style.display = hayEl ? '' : 'none';
      if (ELEM[tab] && !sel) { pop.innerHTML = '<div class="cv-hint">' + ayuda() + '</div>'; return; }
      if (hayEl) pintarSub();
      ({ texto: tabTexto, aspecto: tabAspecto, imagen: tabImagen, esquinas: tabEsquinas, anim: tabAnim, lados: tabLados })[tab]();
    }
    headEl.onclick = function (e) {
      var b = e.target.closest('.cv-tab'); if (!b) return;
      tab = b.getAttribute('data-tab'); if (popMin) { popMin = false; ajustarVisibles(); } render();
    };
    render(); pintar();

    /* ---- elegir elementos tocando la página ---- */
    function elegir(el) {
      if (sel) sel.classList.remove('cv-sel');
      if (hov) { hov.classList.remove('cv-hov'); hov = null; }
      sel = el; el.classList.add('cv-sel');
      if (!ELEM[tab]) tab = 'aspecto';
      if (popMin) { popMin = false; ajustarVisibles(); }
      render();
    }
    /* un clic en el borde izquierdo o derecho edita las columnas (antes se tomaba como "el fondo") */
    function enBorde(e) {
      var L = est['@lados'] || {}, t = vista || {};
      var w = parseInt(L.w, 10) || num(t.ancho_lados, 0) || (L.st === 'caramelo' ? 14 : (L.img ? 24 : 8));
      var hit = Math.max(w, 10, gateOn ? 16 : 0) + 2;
      return e.clientX <= hit || e.clientX >= window.innerWidth - hit;
    }
    function onOver(e) { if (vistaOn || propio(e.target)) return; if (hov) hov.classList.remove('cv-hov'); if (enBorde(e)) { hov = null; return; } hov = e.target; hov.classList.add('cv-hov'); }
    function onClick(e) {
      if (propio(e.target)) return;
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (vistaOn) return;
      if (enBorde(e)) { tab = 'lados'; if (popMin) { popMin = false; ajustarVisibles(); } render(); return; }
      elegir(e.target);
    }
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);

    /* ---- «Ver como»: oculta el editor y muestra el campus con los cambios y la animación ---- */
    function verComo(on) {
      vistaOn = on;
      if (on) { soltar(); render(); animar(); }
      ajustarVisibles();
    }
    bar.querySelector('#cv-ver').onclick = function () { verComo(true); };
    vbar.querySelector('#cv-vback').onclick = function () { verComo(false); };
    vbar.querySelector('#cv-vrep').onclick = animar;

    function onKey(e) {
      if (e.key === 'Escape' && !$('campus-master')) { if (vistaOn) verComo(false); else salir(); return; }
      if ((e.ctrlKey || e.metaKey) && !vistaOn && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y') && !(e.target && e.target.matches && e.target.matches('input[type=text],input[type=number],textarea'))) {
        e.preventDefault();
        if (e.key === 'y' || e.key === 'Y' || e.shiftKey) restaurar(rehist, hist); else restaurar(hist, rehist);
      }
    }
    document.addEventListener('keydown', onKey, true);
    function salir(keep) {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mouseover', onOver, true); document.removeEventListener('click', onClick, true);
      [].forEach.call(document.querySelectorAll('.cv-hov,.cv-sel'), function (x) { x.classList.remove('cv-hov', 'cv-sel'); });
      if (gateOn) verGate(false);
      clearTimeout(anT); clearTimeout(flT);
      window.removeEventListener('resize', medir); if (ro) ro.disconnect();
      rootEl.classList.remove('cv-on', 'cv-vista'); rootEl.style.removeProperty('--cvh'); rootEl.style.removeProperty('--cvp');
      [chrome, edit, bar, popBox, pt, pb, vbar, fuera].forEach(function (x) { x.remove(); });
      if (mstEl) mstEl.hidden = !mstEstaba;
      if (keep !== true) { try { if (prevAntes === null) localStorage.removeItem(PREV_KEY); else localStorage.setItem(PREV_KEY, prevAntes); } catch (e) {} }
      editor.on = false; aplicar();
    }
    var gateEl = $('gate'), gateOn = false, bGate = bar.querySelector('#cv-gate'), vGate = vbar.querySelector('#cv-vgate');
    function verGate(on) {
      if (!gateEl) return; gateOn = on;
      if (on) { gateEl.inert = false; gateEl.classList.remove('out'); } else { gateEl.classList.add('out'); gateEl.inert = true; }
      if (bGate) bGate.textContent = on ? 'Ver campus' : 'Bienvenida';
      if (vGate) vGate.textContent = on ? 'Ver campus' : 'Ver bienvenida';
      soltar(); render();
    }
    if (bGate) bGate.onclick = function () { verGate(!gateOn); };
    if (vGate) vGate.onclick = function () { verGate(!gateOn); };
    var bMst = bar.querySelector('#cv-mst');
    if (bMst) bMst.onclick = function () { mstEl.hidden = !mstEl.hidden; bMst.innerHTML = mstEl.hidden ? ICO_MST + ' Panel master' : 'Ocultar panel'; };
    bar.querySelector('#cv-salir').onclick = salir; fuera.onclick = salir;
    function vistaTema(id) {
      try { localStorage.setItem(PREV_KEY, JSON.stringify({ tema: id || '', anim: true, intensidad: 100 })); } catch (e) {}
      aplicar();
    }
    function cargar(id) {
      editId = id; var t = temaDe(id);
      est = JSON.parse(JSON.stringify(leerEstilos(t)));
      hist = []; rehist = []; burst = 0; botonesUR();
      soltar();
      vistaTema(id); vista = t; anim = animDe(t); animar(); pintarInfo();
      pintar(); llenarSelect(); render();
      flash(t ? 'Editando «' + (t.nombre || t.id) + '». Toca una parte para cambiarla o pulsa «Guardar plantilla» para cambiar fechas, música o textos.' : 'Nueva plantilla. Toca una parte del campus para empezar.');
    }
    bar.querySelector('#cv-tema').onchange = function () { cargar(this.value); };
    function estadoTema(t) {
      if (!si(t.activo, true)) return ['Apagada', '#8a948d'];
      var y = new Date().getFullYear(), hoy = new Date(), ini = parseRegla(t.inicio, y), fin = parseRegla(t.fin, y);
      if (!ini || !fin) return ['Sin fechas', '#8a948d'];
      if (enRango(t, hoy)) return ['Activa hoy', '#00963f'];
      return ini > dia0(hoy) ? ['Programada', '#f07d00'] : ['Pasada · vuelve el próximo año', '#5a6fd6'];
    }
    function listaPlantillas() {
      var ov = modal('<div class="cm-h"><b>Mis plantillas y fechas festivas</b><button class="cm-x" type="button" aria-label="Cerrar">' + ico('x', 16) + '</button></div><div class="cm-b"><div id="cv-lst"></div><div class="cm-msg err" id="cv-le"></div></div>');
      ov.querySelector('.cm-x').onclick = function () { ov.remove(); };
      var cont = ov.querySelector('#cv-lst'), err = ov.querySelector('#cv-le');
      function pintarLista() {
        var ts = (DATA && DATA.temas) || [];
        cont.innerHTML = ts.length ? ts.map(function (t) {
          var e = estadoTema(t), b = function (a, txt) { return '<button class="cm-btn" type="button" data-a="' + a + '" data-id="' + esc(t.id) + '">' + txt + '</button>'; };
          return '<div class="cm-card" style="margin:8px 0"><b>' + esc(t.nombre || t.id) + '</b><span style="background:' + e[1] + ';color:#fff;border-radius:999px;padding:2px 9px;font-size:.72rem;margin-left:6px">' + esc(e[0]) + '</span>' +
            '<div class="cm-h2" style="margin:4px 0">' + (t.inicio && t.fin ? esc(t.inicio) + ' → ' + esc(t.fin) : 'Sin fechas') + (t.estilos ? ' · con diseño visual' : '') + (t.animacion ? ' · animación: ' + esc(t.animacion) : '') + '</div>' +
            '<div class="cm-row" style="flex-wrap:wrap">' + b('ed', 'Editar') + b('pr', 'Probar') + b('on', si(t.activo, true) ? 'Apagar' : 'Encender') + b('dup', 'Duplicar') + b('del', 'Borrar') + '</div></div>';
        }).join('') : '<p class="cm-h2">Aún no hay plantillas.</p>';
      }
      function recargar() { return refrescar(true).then(pintarLista); }
      pintarLista();
      cont.onclick = function (ev) {
        var bt = ev.target.closest('button[data-a]'); if (!bt) return;
        var a = bt.getAttribute('data-a'), id = bt.getAttribute('data-id'), t = temaDe(id); if (!t) return;
        err.textContent = '';
        if (a === 'ed') { ov.remove(); cargar(id); return; }
        if (a === 'pr') {
          try { localStorage.setItem(PREV_KEY, JSON.stringify({ tema: id, anim: true, intensidad: 100 })); } catch (x) {}
          ov.remove(); salir(true); return;
        }
        if (a === 'del' && !confirm('¿Borrar «' + (t.nombre || id) + '»? No se puede deshacer.')) return;
        err.textContent = 'Un momento…';
        var p;
        if (a === 'on') p = post('fila_guardar', { hoja: 'Temas', fila: { id: id, activo: si(t.activo, true) ? 'NO' : 'SI' } });
        else if (a === 'del') p = post('fila_borrar', { hoja: 'Temas', id: id });
        else {
          var f = {}; Object.keys(t).forEach(function (k) { if (k !== 'id' && !/_url$/.test(k)) f[k] = t[k]; });
          f.nombre = (t.nombre || id) + ' (copia)'; p = post('fila_guardar', { hoja: 'Temas', fila: f });
        }
        p.then(function () { if (a === 'del' && editId === id) cargar(''); return recargar(); }).then(function () { llenarSelect(); err.textContent = ''; }).catch(function (er) { err.textContent = er.message; });
      };
    }
    bar.querySelector('#cv-lista').onclick = listaPlantillas;
    function campoF(id, v) {
      var m = /^(\d{1,2})-(\d{1,2})$/.exec(v || '');
      if (!v) return '<input id="' + id + '" type="date">';
      if (m) return '<input id="' + id + '" type="date" value="' + new Date().getFullYear() + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2) + '">';
      return '<input id="' + id + '" type="text" value="' + esc(v) + '">';
    }
    function leerF(inp) { var v = inp.value.trim(); return inp.type === 'date' ? v.slice(5) : v; }
    bar.querySelector('#cv-save').onclick = function () {
      var t = temaDe(editId) || {};
      if (!editId && !Object.keys(est).length && !anim.tipo) { verComo(false); popMin = false; ajustarVisibles(); flash('Primero cambia algo: toca una parte del campus o elige una animación.'); return; }
      var ov = modal('<div class="cm-h"><b>' + (editId ? 'Guardar «' + esc(t.nombre || editId) + '»' : 'Guardar como plantilla') + '</b><button class="cm-x" type="button" aria-label="Cerrar">' + ico('x', 16) + '</button></div><div class="cm-b">' +
        '<label for="cv-n">Nombre</label><input id="cv-n" type="text" placeholder="Ej. Día de la mujer" value="' + esc(t.nombre || '') + '">' +
        '<label for="cv-d1">Desde (se repite cada año)</label>' + campoF('cv-d1', t.inicio) + '<label for="cv-d2">Hasta</label>' + campoF('cv-d2', t.fin) +
        '<label for="cv-t1">Título del banner (opcional)</label><input id="cv-t1" type="text" value="' + esc(t.hero_titulo || '') + '"><label for="cv-t2">Subtítulo del banner (opcional)</label><input id="cv-t2" type="text" value="' + esc(t.hero_subtitulo || '') + '">' +
        '<label for="cv-mu">Música: enlace mp3 (opcional)</label><input id="cv-mu" type="text" placeholder="https://..." value="' + esc(t.musica_url || '') + '">' +
        (editId ? '<label class="cm-sw"><input type="checkbox" id="cv-copia"> Guardar como copia nueva (sin tocar la original)</label>' : '') +
        '<small class="cm-h2">Sin fechas se guarda pero no se activa sola: la eliges en «Tema» del panel.</small>' +
        '<div class="cm-msg err" id="cv-e"></div><div class="cm-row"><button class="cm-btn cm-pri" id="cv-go" type="button">Guardar</button></div></div>');
      ov.querySelector('.cm-x').onclick = function () { ov.remove(); };
      ov.querySelector('#cv-go').onclick = function () {
        var v = function (id) { return ov.querySelector(id).value.trim(); }, e = ov.querySelector('#cv-e');
        if (!v('#cv-n')) { e.textContent = 'Escribe un nombre.'; return; }
        var d1 = leerF(ov.querySelector('#cv-d1')), d2 = leerF(ov.querySelector('#cv-d2')), y = new Date().getFullYear();
        if ((d1 && !d2) || (!d1 && d2)) { e.textContent = 'Indica las dos fechas (desde y hasta) o déjalas vacías.'; return; }
        if ((d1 && !parseRegla(d1, y)) || (d2 && !parseRegla(d2, y))) { e.textContent = 'Fecha no válida.'; return; }
        var cp = ov.querySelector('#cv-copia'), copia = !!(cp && cp.checked);
        var fila = { nombre: v('#cv-n'), inicio: d1, fin: d2, hero_titulo: v('#cv-t1'), hero_subtitulo: v('#cv-t2'), musica_url: v('#cv-mu'), estilos: JSON.stringify(est),
          animacion: anim.tipo, cantidad: anim.tipo ? String(anim.cant) : '', velocidad: anim.tipo ? String(anim.vel) : '', colores: anim.cols.join(',') };
        if (editId && !copia) fila.id = editId; else { fila.activo = 'SI'; fila.prioridad = '5'; }
        e.textContent = 'Guardando…';
        post('fila_guardar', { hoja: 'Temas', fila: fila }).then(function (j) { if (j && j.id) editId = j.id; return refrescar(true); })
          .then(function () { llenarSelect(); ov.remove(); animar(); flash('Guardado ✓ Puedes seguir editando o pulsar «Salir».'); })
          .catch(function (er) { e.textContent = er.message; });
      };
    };
  }

  /* ------------------------- pipeline principal ------------------------- */
  function aplicar() {
    if (!DATA || !hasDOM) return;
    inyectarCSS(); guardarOriginales();
    var hoy = new Date();
    var tema = resolverTema(DATA, hoy);
    if (hooks && hooks.setData) { try { hooks.setData(build(DATA, tema, hoy)); } catch (e) { console.error('[campus] datos', e); } }
    try { aplicarTextos(DATA, tema); } catch (e) { console.error(e); }
    try { aplicarTema(DATA, tema); } catch (e) { console.error(e); }
    try { aplicarEstilos(DATA, tema); } catch (e) { console.error(e); }
    try { aviso(DATA, hoy); mantenimiento(DATA); badgePrev(DATA); } catch (e) { console.error(e); }
    vigilarIngreso(); iniciarGesto();
  }

  function sinTs(d) { var c = Object.assign({}, d); delete c.generado; return JSON.stringify(c); }
  function traer(fresco) {
    if (!API_URL) return Promise.resolve(null);
    return fetch(API_URL + (API_URL.indexOf('?') >= 0 ? '&' : '?') + 'accion=config' + (fresco ? '&fresco=1' : '') + '&_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { return d && d.config ? d : null; })
      .catch(function () { return null; });
  }
  function refrescar(fresco) {
    return traer(fresco).then(function (d) {
      if (!d) return false;
      var cambio = !DATA || sinTs(d) !== sinTs(DATA);
      DATA = d;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
      if (cambio) aplicar();
      return true;
    });
  }

  /* ------------------------- Panel master ------------------------- */
  function post(accion, extra) {
    if (!API_URL) return Promise.reject(new Error('Falta pegar API_URL en campus-config.js'));
    var body = Object.assign({ accion: accion, clave: claveMaster }, extra || {});
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'Error'); return j; });
  }
  function modal(html, cls) {
    var viejo = $('campus-master'); if (viejo) viejo.remove();
    var ov = document.createElement('div'); ov.id = 'campus-master'; ov.innerHTML = '<div class="cm-box' + (cls ? ' ' + cls : '') + '">' + html + '</div>';
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov); return ov;
  }
  function pedirClave() {
    var ov = modal('<div class="cm-h"><b>Panel master</b><button class="cm-x" type="button" aria-label="Cerrar">' + ico('x', 16) + '</button></div>' +
      '<div class="cm-b"><label for="cm-k">Clave master</label><input id="cm-k" type="password" autocomplete="off">' +
      '<div class="cm-msg err" id="cm-e"></div><div class="cm-row"><button class="cm-btn cm-pri" id="cm-go" type="button">Entrar</button></div></div>');
    ov.querySelector('.cm-x').onclick = function () { ov.remove(); };
    var k = ov.querySelector('#cm-k'), e = ov.querySelector('#cm-e'); k.focus();
    function entrar() {
      e.textContent = 'Verificando…'; claveMaster = k.value;
      post('verificar').then(function (j) {
        hojaUrl = (j && j.hoja_url) || '';
        try { sessionStorage.setItem('campus_master', '1'); } catch (x) {}
        mantenimiento(DATA || { config: {} }); abrirPanel();
      }).catch(function (er) { claveMaster = ''; e.textContent = er.message; });
    }
    ov.querySelector('#cm-go').onclick = entrar;
    k.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') entrar(); });
  }
  function abrirMaster() {
    if (!hasDOM) return;
    inyectarCSS();
    if (!API_URL) { modal('<div class="cm-h"><b>Panel master</b><button class="cm-x" type="button" onclick="this.closest(\'#campus-master\').remove()">' + ico('x', 16) + '</button></div><div class="cm-b"><p>Falta conectar la hoja: pega la URL de la app web en <b>API_URL</b> dentro de campus-config.js.</p></div>'); return; }
    if (claveMaster) abrirPanel(); else pedirClave();
  }
  var hojaUrl = '';
  var HOJAS = [['Frases', 'Frases del corazón'], ['Enlaces', 'Botones (ocultar, agregar, reordenar)'], ['Secciones', 'Secciones (ocultar, reordenar)'], ['Calculadoras', 'Calculadoras'],
    ['Contactos', 'Contactos de WhatsApp'], ['Avisos', 'Avisos'], ['Temas', 'Temas festivos (programar fechas)']];
  var KEYS = { Frases: 'frases', Enlaces: 'enlaces', Secciones: 'secciones', Calculadoras: 'calculadoras', Contactos: 'contactos', Avisos: 'avisos', Temas: 'temas' };
  var LBL = { Frases: 'frase', Enlaces: 'texto', Secciones: 'titulo', Calculadoras: 'nombre', Contactos: 'nombre', Avisos: 'texto', Temas: 'nombre' };
  var CON_ORDEN = { Enlaces: 1, Secciones: 1, Calculadoras: 1, Contactos: 1 };
  var SINO = { activo: 1, activa: 1, clave: 1 };
  var AREA = { frase: 1, descripcion: 1, descripcion_inicio: 1 };
  var IMGK = { banner_imagen: 1, imagen_lados: 1, hero_imagen: 1, logo_imagen: 1, imagen: 1, gorro: 1 };
  var ESQ_DEF = {
    Frases: ['id', 'frase', 'tema', 'activa', 'fecha', 'autor'],
    Temas: ['id', 'nombre', 'activo', 'inicio', 'fin', 'prioridad', 'animacion', 'cantidad', 'velocidad', 'colores', 'decoracion', 'gorro', 'gorro_x', 'gorro_y', 'gorro_alto', 'gorro_giro', 'etiqueta_hero', 'color_etiqueta', 'banner_color_1', 'banner_color_2', 'hero_imagen', 'musica_url', 'banner_imagen', 'color_lados', 'imagen_lados', 'ancho_lados', 'color_separador'],
    Secciones: ['id', 'titulo', 'descripcion', 'icono', 'paleta', 'url', 'activo', 'ubicacion', 'orden', 'descripcion_inicio'],
    Enlaces: ['id', 'seccion', 'grupo', 'texto', 'icono', 'url', 'clave', 'destacado', 'abre', 'orden', 'activo'],
    Calculadoras: ['id', 'nombre', 'imagen', 'url', 'color', 'orden', 'activo'],
    Contactos: ['id', 'nombre', 'detalle', 'url', 'orden', 'activo'],
    Avisos: ['id', 'texto', 'inicio', 'fin', 'color', 'enlace', 'activo']
  };
  var ETQ = {
    frase: 'Frase', tema: 'Tema (todos, o el id de un tema)', activa: 'Activa', activo: 'Activo', fecha: 'Fecha fija (MM-DD, opcional)', autor: 'Autor (opcional)',
    seccion: 'Sección (id)', grupo: 'Grupo / subtítulo (opcional)', texto: 'Texto', icono: 'Icono (chat, mail, calc, search, book, star…)', url: 'Enlace (https://…)',
    clave: 'Pide clave de simuladores', destacado: 'Destacado (1 o 2, opcional)', abre: 'Abre (calc, mas o vacío)', orden: 'Orden (número)',
    titulo: 'Título', descripcion: 'Descripción', paleta: 'Paleta de color (0 a 5)', ubicacion: 'Ubicación (inicio, inferior, interna)', descripcion_inicio: 'Descripción en la página de inicio',
    nombre: 'Nombre', imagen: 'Imagen (nombre de archivo, id de Drive o enlace)', color: 'Color (#rrggbb)', detalle: 'Detalle',
    inicio: 'Inicio (MM-DD o regla)', fin: 'Fin (MM-DD o regla)', enlace: 'Enlace (opcional)', prioridad: 'Prioridad', animacion: 'Animación (nieve, corazones, confeti, lluvia, burbujas, luciernagas, hojas, globos, chispas, fugaces, mariposas, serpentinas, fuegos…)',
    cantidad: 'Cantidad de partículas', velocidad: 'Velocidad', colores: 'Colores (separados por coma)', decoracion: 'Decoración (luces, banderines, ninguna)',
    gorro: 'Gorro del logo (santa, bruja, ninguno o archivo)', gorro_x: 'Gorro: posición X', gorro_y: 'Gorro: posición Y', gorro_alto: 'Gorro: tamaño', gorro_giro: 'Gorro: giro',
    etiqueta_hero: 'Etiqueta del banner', color_etiqueta: 'Color de la etiqueta', banner_color_1: 'Banner: color 1', banner_color_2: 'Banner: color 2',
    banner_imagen: 'Banner: imagen de fondo (archivo o enlace https)', color_lados: 'Costados: colores separados por coma (#rrggbb)',
    imagen_lados: 'Costados: imagen que se repite (archivo o enlace https)', ancho_lados: 'Costados: ancho en píxeles (4 a 60)', color_separador: 'Separadores: color (#rrggbb)',
    hero_imagen: 'Imagen del banner (archivo)', musica_url: 'Música (enlace mp3, opcional)'
  };
  var AJ = [
    ['hero_etiqueta', 'Etiqueta del banner'], ['hero_titulo', 'Título del banner'], ['hero_subtitulo', 'Subtítulo del banner'],
    ['hero_imagen', 'Imagen del banner (nombre de archivo)'], ['logo_imagen', 'Logo alternativo (nombre de archivo)'],
    ['gate_titulo', 'Título de la pantalla del PIN'], ['gate_texto', 'Texto bajo el título del PIN'],
    ['titulo_tienda', 'Título «Asesores en tienda»'], ['titulo_formacion', 'Título «Mi formación»'],
    ['footer_titulo', 'Pie de página: línea 1'], ['footer_sedes', 'Pie de página: línea 2 (sedes)'],
    ['calc_pie', 'Texto al pie del calculador'], ['mas_texto_1', 'Más herramientas: título'], ['mas_texto_2', 'Más herramientas: texto'],
    ['musica_url', 'Música de fondo (enlace mp3)'], ['volumen_inicial', 'Volumen inicial (0 a 1)']
  ];
  function det(t, html, abierto) {
    return '<details class="cm-d"' + (abierto ? ' open' : '') + '><summary>' + t + '</summary><div class="cm-dc">' + html + '</div></details>';
  }

  var hojaPend = '';
  function abrirPanel(hojaIr) {
    hojaIr = hojaIr || hojaPend; hojaPend = '';
    var d = DATA || { config: {}, temas: [] };
    var prev = leerPrev(), cfg = d.config || {};
    var modo = String(cfg.modo_tema || 'auto').toLowerCase();
    var sel = prev ? (prev.tema || '__ninguno') : (modo === 'manual' ? (cfg.tema_manual || '__auto') : modo === 'ninguno' ? '__ninguno' : '__auto');
    var temas = d.temas || [];
    var opts = '<option value="__auto">Automático (según fechas)</option><option value="__ninguno">Sin tema</option>' +
      temas.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.nombre || t.id) + '</option>'; }).join('');
    var optsFrase = '<option value="todos">Para todos los días</option>' +
      temas.map(function (t) { return '<option value="' + esc(t.id) + '">Solo ' + esc(t.nombre || t.id) + '</option>'; }).join('');
    var ahora = resolverTema(d, new Date());
    var HNOM = { Frases: 'Frases del corazón', Enlaces: 'Botones', Secciones: 'Secciones', Calculadoras: 'Calculadoras', Contactos: 'Contactos de WhatsApp', Avisos: 'Avisos', Temas: 'Temas festivos' };
    var HDESC = {
      Frases: 'Las frases del botón del corazón: agrega, edita, oculta o programa por tema.',
      Enlaces: 'Los botones de cada sección: ocultar, agregar, editar y reordenar.',
      Secciones: 'Títulos, orden y visibilidad de cada sección del campus.',
      Calculadoras: 'Nombres, imágenes y orden de las calculadoras.',
      Contactos: 'Asesores y enlaces de contacto de WhatsApp.',
      Avisos: 'Mensaje superior con fecha de inicio y fin.',
      Temas: 'Temas festivos: programa de cuándo a cuándo se activan.'
    };
    var NAV = [
      ['Apariencia', [['tema', 'tema', 'Tema y animaciones'], ['textos', 'textos', 'Textos del campus'], ['imgs', 'imgs', 'Imágenes']]],
      ['Contenido', [['h:Frases', 'frases', 'Frases del corazón'], ['h:Enlaces', 'enlaces', 'Botones'], ['h:Secciones', 'secciones', 'Secciones'], ['h:Calculadoras', 'calc', 'Calculadoras'],
        ['h:Contactos', 'chat', 'Contactos de WhatsApp'], ['h:Avisos', 'bell', 'Avisos'], ['h:Temas', 'spark', 'Temas festivos']]],
      ['Seguridad', [['claves', 'key', 'Claves']]]
    ];
    var navHtml = NAV.map(function (g) {
      return '<div class="cm-ng">' + esc(g[0]) + '</div>' + g[1].map(function (i) {
        return '<button type="button" class="cm-nv" data-p="' + i[0] + '"><span class="cm-ico">' + ico(i[1], 18) + '</span><span class="cm-nt">' + esc(i[2]) + '</span><span class="cm-bd" data-bd="' + i[0] + '"></span></button>';
      }).join('');
    }).join('');
    var AGR = [
      ['Banner de inicio', ['hero_etiqueta', 'hero_titulo', 'hero_subtitulo', 'hero_imagen', 'logo_imagen']],
      ['Pantalla del PIN', ['gate_titulo', 'gate_texto']],
      ['Títulos del inicio', ['titulo_tienda', 'titulo_formacion', 'mas_texto_1', 'mas_texto_2', 'calc_pie']],
      ['Pie de página', ['footer_titulo', 'footer_sedes']],
      ['Música', ['musica_url', 'volumen_inicial']]
    ];
    function ajCampo(k) {
      var a = AJ.filter(function (x) { return x[0] === k; })[0] || [k, k];
      var ayuda = (d.config_ayuda || {})[k] || '';
      return '<div class="cm-f"><label for="cm-a-' + k + '">' + esc(a[1]) + '</label><input type="text" id="cm-a-' + k + '" data-k="' + k + '"' +
        (IMGK[k] ? ' list="cm-imgs"' : '') + ' value="' + esc(cfg[k] || '') + '">' + (ayuda ? '<small class="cm-h2">' + esc(ayuda) + '</small>' : '') + '</div>';
    }
    var textosHtml = AGR.map(function (g) {
      return '<div class="cm-card cm-sec"><h4>' + esc(g[0]) + '</h4><div class="cm-g2">' + g[1].map(ajCampo).join('') + '</div></div>';
    }).join('');
    var paneTema = '<section class="cm-pane" data-pane="tema"><div class="cm-ph"><h3>Tema, animaciones y mantenimiento</h3><p>Cambia el aspecto del campus para todos, o pruébalo primero solo en tu pantalla.</p></div>' +
      '<p class="cm-st">Tema ahora: <b>' + esc(ahora ? ahora.nombre : 'ninguno') + '</b>' + (prev ? ' (vista previa)' : '') + '</p>' +
      '<div class="cm-g2"><div class="cm-card"><h4>Tema</h4><select id="cm-tema">' + opts + '</select><small class="cm-h2">«Automático» sigue las fechas de los temas festivos.</small></div>' +
      '<div class="cm-card"><h4>Animaciones</h4><label class="cm-sw"><input type="checkbox" id="cm-anim"> Animaciones encendidas</label><label for="cm-int">Intensidad: <span id="cm-iv"></span></label><input id="cm-int" type="range" min="30" max="150" step="10"></div>' +
      '<div class="cm-card cm-span"><h4>Pantalla de mantenimiento</h4>' +
        '<label class="cm-sw"><input type="checkbox" id="cm-mt"> Activar mantenimiento (aparece al entrar al campus; la bienvenida siempre se ve y tú sigues entrando)</label>' +
        '<label for="cm-mtit">Título</label><input id="cm-mtit" type="text" placeholder="Campus en mantenimiento" value="' + esc(cfg.mantenimiento_titulo || '') + '">' +
        '<label for="cm-mm">Mensaje</label><textarea id="cm-mm" rows="3" placeholder="Estamos mejorando el campus. Vuelve en unos minutos.">' + esc(cfg.mantenimiento_mensaje || '') + '</textarea>' +
        '<label for="cm-mimg">Imagen o GIF (opcional)</label><input id="cm-mimg" type="text" list="cm-imgs" placeholder="Nombre de una imagen subida, o enlace https / de Drive" value="' + esc(cfg.mantenimiento_imagen || '') + '">' +
        '<small class="cm-h2">Sube el archivo en «Imágenes» (admite GIF) y escribe aquí su nombre, o pega un enlace. Déjalo vacío para no mostrar imagen.</small>' +
        '<div class="cm-row"><button class="cm-btn" id="cm-mprev" type="button">Ver cómo se ve</button></div></div></div>' +
      '<div class="cm-card"><h4>Editor visual</h4><small class="cm-h2">Toca cualquier parte del campus para cambiarle el color o ponerle una imagen, y guárdalo como plantilla con fechas, música y textos.</small><div class="cm-row"><button class="cm-btn cm-pri" id="cm-ev" type="button">Abrir editor visual</button></div></div>' +
      '<div class="cm-row"><button class="cm-btn" id="cm-prev" type="button">Probar en mi pantalla</button><button class="cm-btn cm-pri" id="cm-pub" type="button">Publicar para todos</button></div></section>';
    var paneTextos = '<section class="cm-pane" data-pane="textos" hidden><div class="cm-ph"><h3>Textos del campus</h3><p>Banner, pantalla del PIN, títulos, pie de página y música. Los campos que cambies se marcan en naranja hasta que los guardes.</p></div>' +
      textosHtml + '<div class="cm-sticky"><span class="cm-h2" id="cm-chg" style="margin:0">Sin cambios</span><button class="cm-btn cm-pri" id="cm-as" type="button">Guardar textos</button></div></section>';
    var paneImgs = '<section class="cm-pane" data-pane="imgs" hidden><div class="cm-ph"><h3>Imágenes</h3><p>Sube imágenes a la carpeta de Drive. Toca una miniatura para copiar su nombre y pegarlo en cualquier campo de imagen.</p></div>' +
      '<div class="cm-card"><h4>Subir imagen</h4><input id="cm-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><img id="cm-pv" class="cm-prv" alt="" hidden>' +
      '<label for="cm-uso">Usar la imagen como</label><select id="cm-uso"><option value="">Solo subirla (la uso después)</option><option value="hero">Imagen del banner</option><option value="logo">Logo del campus</option></select>' +
      '<button class="cm-btn cm-pri" id="cm-up" type="button">Subir a la carpeta de Drive</button></div>' +
      '<div class="cm-card"><h4>Imágenes en la carpeta</h4><div class="cm-gal" id="cm-gal"></div></div></section>';
    var paneEd = '<section class="cm-pane" data-pane="ed" hidden><div class="cm-ph cm-phr"><div><h3 id="cm-et"></h3><p id="cm-ep"></p></div><button class="cm-btn cm-pri" id="cm-new" type="button">+ Nuevo</button></div>' +
      '<div class="cm-card" id="cm-fx" hidden><h4>Cómo cambia la frase</h4><div class="cm-row"><select id="cm-fm" style="flex:1"><option value="dia">Una por día (la misma todo el día)</option><option value="aleatoria">Aleatoria (cambia en cada toque)</option></select><button class="cm-btn" id="cm-fms" type="button">Guardar</button></div>' +
      '<h4>Agregar una frase rápida</h4><textarea id="cm-fr" rows="2" placeholder="Escribe una frase nueva"></textarea><div class="cm-row"><select id="cm-ft" style="flex:1">' + optsFrase + '</select><button class="cm-btn cm-pri" id="cm-fa" type="button">Agregar</button></div></div>' +
      '<div class="cm-tools"><input type="text" id="cm-q" placeholder="Buscar en esta lista…" autocomplete="off"><select id="cm-sf" style="display:none"></select></div>' +
      '<div id="cm-ed" class="cm-split"><div id="cm-lst" class="cm-list"></div><div id="cm-fo" class="cm-fcol"></div></div></section>';
    var paneClaves = '<section class="cm-pane" data-pane="claves" hidden><div class="cm-ph"><h3>Claves</h3><p>PIN de entrada, clave de simuladores y clave master. Deja vacío lo que no quieras cambiar.</p></div>' +
      '<div class="cm-g2"><div class="cm-card"><h4>Claves actuales</h4><button class="cm-btn" id="cm-vk" type="button">Ver claves actuales</button><p class="cm-st" id="cm-kv" hidden></p></div>' +
      '<div class="cm-card"><h4>Cambiar claves</h4><input id="cm-pin" type="text" inputmode="numeric" maxlength="4" placeholder="Nuevo PIN (4 dígitos)"><input id="cm-ck" type="text" placeholder="Nueva clave de simuladores (mín. 4)"><input id="cm-mk" type="text" placeholder="Nueva clave master (mín. 8)"><button class="cm-btn cm-pri" id="cm-sk" type="button">Guardar claves</button></div></div></section>';

    var ov = modal(
      '<div class="cm-h"><div><b>Panel master</b><small>Configura el campus sin tocar la hoja</small></div><button class="cm-x" type="button" aria-label="Cerrar">' + ico('x', 16) + '</button></div>' +
      '<div class="cm-wrap"><div class="cm-nav" role="navigation" aria-label="Secciones del panel">' + navHtml + '</div><div class="cm-main cm-b">' +
      '<datalist id="cm-imgs"></datalist><datalist id="cm-secs"></datalist>' +
      paneTema + paneTextos + paneImgs + paneEd + paneClaves + '</div></div>' +
      '<div class="cm-bar cm-b"><div class="cm-msg" id="cm-m"></div><div class="cm-row"><button class="cm-btn" id="cm-ref" type="button">' + ico('refresh', 16) + 'Refrescar datos</button><button class="cm-btn" id="cm-hoja" type="button">Abrir la hoja' + ico('ext', 16) + '</button></div></div>', 'cm-wide');

    var $$ = function (s) { return ov.querySelector(s); };
    var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
    function m(t, ok) { var el = $$('#cm-m'); el.textContent = t; el.className = 'cm-msg ' + (ok ? 'ok' : 'err'); }
    var ed = { hoja: 'Frases', id: null, nueva: false };

    /* ---- listas auxiliares (nombres de imágenes, ids de secciones) ---- */
    function badges() {
      each(ov.querySelectorAll('[data-bd]'), function (el) {
        var p = el.getAttribute('data-bd'), n = '';
        if (p.indexOf('h:') === 0) n = String(filas(p.slice(2)).length);
        else if (p === 'imgs') n = String(Object.keys((DATA && DATA.imagenes) || {}).length);
        el.textContent = (n === '0') ? '' : n;
      });
    }
    function listas() {
      var imgs = (DATA && DATA.imagenes) || {}, im = Object.keys(imgs).sort();
      $$('#cm-imgs').innerHTML = im.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
      var ids = ['tienda'].concat(((DATA && DATA.secciones) || []).map(function (s) { return s.id; }));
      $$('#cm-secs').innerHTML = ids.map(function (i) { return '<option value="' + esc(i) + '">'; }).join('');
      var sf = $$('#cm-sf'), v = sf.value;
      sf.innerHTML = '<option value="">Todas las secciones</option>' + ids.map(function (i) { return '<option value="' + esc(i) + '">' + esc(i) + '</option>'; }).join('');
      sf.value = v;
      $$('#cm-gal').innerHTML = im.length
        ? im.map(function (n) { return '<button type="button" class="cm-th" data-n="' + esc(n) + '" title="Clic para copiar el nombre"><img loading="lazy" alt="" src="' + esc(imgs[n]) + '"><span>' + esc(n) + '</span></button>'; }).join('')
        : '<p class="cm-h2">La carpeta aún no tiene imágenes (o falta usar «Compartir carpeta» en el menú de la hoja).</p>';
      badges();
    }

    /* ---- editor genérico de hojas ---- */
    function filas(hoja) { return (DATA && DATA[KEYS[hoja]]) || []; }
    function colsDe(hoja) {
      var c = ((DATA && DATA.esquema) || ESQ_DEF)[hoja] || ESQ_DEF[hoja];
      c = c.filter(function (k) { return k !== 'estilos'; });
      if (hoja !== 'Temas') return c;
      return c.concat(['banner_imagen', 'color_lados', 'imagen_lados', 'ancho_lados', 'color_separador'].filter(function (k) { return c.indexOf(k) < 0; }));
    }
    function campo(c, v, hoja, nueva) {
      v = (v === undefined || v === null) ? '' : v;
      var lb = '<label>' + esc(ETQ[c] || c) + '</label>';
      if (SINO[c]) {
        var on = v === '' ? true : si(v, true);
        return lb + '<select data-c="' + c + '"><option value="SI"' + (on ? ' selected' : '') + '>SI</option><option value="NO"' + (on ? '' : ' selected') + '>NO</option></select>';
      }
      if ((c === 'inicio' || c === 'fin') && (hoja === 'Temas' || hoja === 'Avisos')) {
        return lb + '<div class="cm-row"><input type="text" data-c="' + c + '" value="' + esc(v) + '" placeholder="MM-DD, ej. 12-01" style="flex:1;min-width:110px"><input type="date" class="cm-dp" aria-label="Elegir fecha" style="flex:none"></div>' +
          '<small class="cm-h2">Elige la fecha en el calendario (el año no importa: se repite cada año) o escribe MM-DD.</small>';
      }
      if (AREA[c] || (c === 'texto' && hoja === 'Avisos')) return lb + '<textarea data-c="' + c + '" rows="3">' + esc(v) + '</textarea>';
      var lista = IMGK[c] ? ' list="cm-imgs"' : (c === 'seccion' ? ' list="cm-secs"' : '');
      return lb + '<input type="text" data-c="' + c + '"' + lista + ' value="' + esc(v) + '">';
    }
    function formHTML(hoja, fila) {
      var cols = colsDe(hoja).filter(function (c) { return c !== 'id'; });
      var base = fila || {};
      if (!fila && hoja === 'Enlaces' && $$('#cm-sf').value) base = { seccion: $$('#cm-sf').value };
      return '<div class="cm-form"><h4>' + (fila ? 'Editar' : 'Nuevo') + '</h4>' +
        cols.map(function (c) { return campo(c, base[c], hoja, !fila); }).join('') +
        '<div class="cm-row"><button class="cm-btn cm-pri" type="button" data-a="save">Guardar</button><button class="cm-btn" type="button" data-a="cancel">Cancelar</button></div></div>';
    }
    function renderList() {
      var box = $$('#cm-lst'), hoja = ed.hoja, sf = $$('#cm-sf');
      sf.style.display = hoja === 'Enlaces' ? '' : 'none';
      var filtro = hoja === 'Enlaces' ? sf.value : '';
      var q = $$('#cm-q').value.trim().toLowerCase();
      var todas = filas(hoja), act = hoja === 'Frases' ? 'activa' : 'activo';
      var lista = todas.filter(function (r) { return !filtro || r.seccion === filtro; });
      if (CON_ORDEN[hoja]) lista = lista.slice().sort(function (a, b) {
        return (hoja === 'Enlaces' ? String(a.seccion).localeCompare(String(b.seccion)) : 0) || porOrden(a, b);
      });
      var total = lista.length;
      if (q) lista = lista.filter(function (r) { return Object.keys(r).some(function (k) { return String(r[k]).toLowerCase().indexOf(q) >= 0; }); });
      var html = '';
      if (todas.some(function (r) { return !r.id; })) html += '<p class="cm-st">Hay filas sin ID, no se pueden editar todavía. <button class="cm-btn" type="button" data-a="fix">Reparar hojas</button></p>';
      html += '<p class="cm-cnt">' + (q ? lista.length + ' de ' + total : total) + (total === 1 ? ' elemento' : ' elementos') + '</p>';
      html += lista.length ? lista.map(function (r) {
        var on = si(r[act], true);
        var lbl = String(r[LBL[hoja]] || r.id || '(sin texto)'); if (lbl.length > 70) lbl = lbl.slice(0, 70) + '…';
        var meta = hoja === 'Enlaces' ? (r.seccion || '') + (r.grupo ? ' · ' + r.grupo : '')
          : hoja === 'Frases' ? (r.fecha ? r.fecha + ' · ' : '') + (r.tema || 'todos')
          : hoja === 'Temas' ? (r.inicio || '') + ' a ' + (r.fin || '') : '';
        var sel = (!ed.nueva && r.id && r.id === ed.id);
        return '<div class="cm-r' + (on ? '' : ' off') + (sel ? ' sel' : '') + '" data-id="' + esc(r.id || '') + '"><div class="cm-rt"><b>' + esc(lbl) + (on ? '' : '<span class="cm-pill">oculto</span>') + '</b>' + (meta ? '<small>' + esc(meta) + '</small>' : '') + '</div><div class="cm-ra">' +
          (CON_ORDEN[hoja] ? '<button type="button" data-a="up" title="Subir">' + ico('up') + '</button><button type="button" data-a="dn" title="Bajar">' + ico('dn') + '</button>' : '') +
          '<button type="button" data-a="tg" title="' + (on ? 'Ocultar' : 'Mostrar') + '">' + ico(on ? 'eye' : 'eyeoff') + '</button>' +
          '<button type="button" data-a="ed" title="Editar">' + ico('pen') + '</button><button type="button" data-a="del" title="Borrar">' + ico('trash') + '</button></div></div>';
      }).join('') : '<p class="cm-h2">' + (q ? 'Nada coincide con la búsqueda.' : 'No hay filas todavía. Pulsa «+ Nuevo» para agregar la primera.') + '</p>';
      box.innerHTML = html;
    }
    function renderForm() {
      var fo = $$('#cm-fo'), hoja = ed.hoja, html = '';
      if (ed.nueva) html = formHTML(hoja, null);
      else if (ed.id) {
        var fila = filas(hoja).filter(function (r) { return r.id === ed.id; })[0];
        if (fila) html = formHTML(hoja, fila); else ed.id = null;
      }
      fo.innerHTML = html || '<div class="cm-empty"><b>Nada seleccionado</b><span>Toca un elemento de la lista para editarlo, o pulsa «+ Nuevo».</span></div>';
      each(fo.querySelectorAll('.cm-dp'), function (dp) {
        var t = dp.previousElementSibling, mm = /^(\d{2})-(\d{2})$/.exec(t.value.trim());
        if (mm) dp.value = new Date().getFullYear() + '-' + mm[1] + '-' + mm[2];
      });
    }
    function renderEd() { renderList(); renderForm(); badges(); }
    function recargar() { return refrescar(true).then(function (ok) { listas(); renderEd(); return ok; }); }
    function accion(promesa, ok) {
      return promesa.then(function () { return recargar(); }).then(function () { m(ok, true); }).catch(function (er) { m(er.message); });
    }

    $$('#cm-ed').addEventListener('change', function (e) {
      var dp = e.target; if (!dp.classList || !dp.classList.contains('cm-dp')) return;
      if (dp.value) dp.previousElementSibling.value = dp.value.slice(5);
    });
    $$('#cm-sf').onchange = function () { ed.id = null; ed.nueva = false; renderEd(); };
    $$('#cm-ed').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-a]') : null;
      if (!b) {
        var rw = e.target.closest ? e.target.closest('.cm-r') : null;
        if (rw && rw.getAttribute('data-id')) { ed.nueva = false; ed.id = rw.getAttribute('data-id'); renderEd(); var f0 = $$('.cm-form'); if (f0 && f0.scrollIntoView) f0.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      var a = b.getAttribute('data-a'), row = b.closest ? b.closest('.cm-r') : null, id = row ? row.getAttribute('data-id') : '';
      var hoja = ed.hoja, act = hoja === 'Frases' ? 'activa' : 'activo';
      if (['up', 'dn', 'tg', 'ed', 'del'].indexOf(a) >= 0 && !id) { m('Esta fila no tiene ID. Usa «Reparar hojas».'); return; }
      var fila = id ? filas(hoja).filter(function (r) { return r.id === id; })[0] : null;
      if (a === 'new') { ed.nueva = true; ed.id = null; renderEd(); var f1 = $$('.cm-form'); if (f1) f1.scrollIntoView({ block: 'nearest' }); }
      else if (a === 'ed') { ed.nueva = false; ed.id = id; renderEd(); var f2 = $$('.cm-form'); if (f2) f2.scrollIntoView({ block: 'nearest' }); }
      else if (a === 'cancel') { ed.nueva = false; ed.id = null; renderEd(); }
      else if (a === 'fix') { m('Reparando…', true); accion(post('reparar'), 'Hojas reparadas.'); }
      else if (a === 'up' || a === 'dn') { accion(post('fila_mover', { hoja: hoja, id: id, dir: a === 'up' ? -1 : 1 }), 'Orden actualizado.'); }
      else if (a === 'tg') { accion(post('fila_guardar', { hoja: hoja, fila: (function () { var o = { id: id }; o[act] = si(fila && fila[act], true) ? 'NO' : 'SI'; return o; })() }), 'Listo.'); }
      else if (a === 'del') {
        var nom = fila ? String(fila[LBL[hoja]] || id) : id;
        if (!confirm('¿Borrar «' + nom.slice(0, 60) + '»? No se puede deshacer.\n\nSi solo quieres ocultarlo, desactívalo con el círculo.')) return;
        accion(post('fila_borrar', { hoja: hoja, id: id }), 'Borrado.');
      }
      else if (a === 'save') {
        var datos = {};
        each($$('#cm-ed').querySelectorAll('[data-c]'), function (el) { datos[el.getAttribute('data-c')] = el.value; });
        if (ed.id) datos.id = ed.id;
        var estabaNueva = ed.nueva; ed.id = null; ed.nueva = false;
        m('Guardando…', true);
        post('fila_guardar', { hoja: hoja, fila: datos }).then(function () { return recargar(); })
          .then(function () { m(estabaNueva ? 'Creado.' : 'Guardado.', true); })
          .catch(function (er) { m(er.message); });
      }
    });

    /* ---- tema, animaciones, mantenimiento ---- */
    $$('#cm-tema').value = sel;
    $$('#cm-anim').checked = prev && prev.anim !== undefined ? !!prev.anim : si(cfg.animaciones, true);
    $$('#cm-mt').checked = si(cfg.mantenimiento, false);
    $$('#cm-int').value = intensidad(d); $$('#cm-iv').textContent = $$('#cm-int').value;
    $$('.cm-x').onclick = function () { ov.remove(); };
    $$('#cm-int').oninput = function () { $$('#cm-iv').textContent = this.value; };
    $$('#cm-prev').onclick = function () {
      var v = $$('#cm-tema').value, o = { anim: $$('#cm-anim').checked, intensidad: +$$('#cm-int').value };
      if (v === '__auto') { try { localStorage.removeItem(PREV_KEY); } catch (e) {} }
      else { o.tema = v === '__ninguno' ? '' : v; try { localStorage.setItem(PREV_KEY, JSON.stringify(o)); } catch (e) {} }
      aplicar(); m('Vista previa aplicada solo en tu pantalla.', true);
    };
    $$('#cm-ev').onclick = function () { ov.remove(); iniciarEditor(); };
    $$('#cm-mprev').onclick = function () {
      previaMantenimiento(DATA, { mantenimiento_titulo: $$('#cm-mtit').value, mantenimiento_mensaje: $$('#cm-mm').value, mantenimiento_imagen: $$('#cm-mimg').value.trim() });
    };
    $$('#cm-pub').onclick = function () {
      var v = $$('#cm-tema').value, c = {
        animaciones: $$('#cm-anim').checked ? 'SI' : 'NO', intensidad: $$('#cm-int').value,
        mantenimiento: $$('#cm-mt').checked ? 'SI' : 'NO', mantenimiento_mensaje: $$('#cm-mm').value,
        mantenimiento_titulo: $$('#cm-mtit').value, mantenimiento_imagen: $$('#cm-mimg').value.trim()
      };
      if (v === '__auto') { c.modo_tema = 'auto'; c.tema_manual = ''; } else if (v === '__ninguno') { c.modo_tema = 'ninguno'; } else { c.modo_tema = 'manual'; c.tema_manual = v; }
      m('Publicando…', true);
      post('guardar', { cambios: c }).then(function () { try { localStorage.removeItem(PREV_KEY); } catch (e) {} return refrescar(true); })
        .then(function () { m('Publicado: ya lo ven todos los asesores.', true); }).catch(function (er) { m(er.message); });
    };

    /* ---- claves ---- */
    $$('#cm-vk').onclick = function () {
      m('Consultando…', true);
      post('ver_claves').then(function (j) {
        var k = $$('#cm-kv'); k.hidden = false;
        k.textContent = 'PIN: ' + (j.pin || '(vacío)') + '   ·   Clave de simuladores: ' + (j.clave_simuladores || '(vacía)');
        m('', true);
      }).catch(function (er) { m(er.message); });
    };
    $$('#cm-sk').onclick = function () {
      var c = {}, p = $$('#cm-pin').value.trim(), k = $$('#cm-ck').value.trim(), mk = $$('#cm-mk').value.trim();
      if (p) c.pin = p; if (k) c.clave_simuladores = k; if (mk) c.clave_master = mk;
      if (!p && !k && !mk) { m('Escribe un PIN o una clave nueva.'); return; }
      post('guardar', { cambios: c }).then(function () {
        if (mk) claveMaster = mk;
        $$('#cm-pin').value = ''; $$('#cm-ck').value = ''; $$('#cm-mk').value = ''; $$('#cm-kv').hidden = true;
        return refrescar(true);
      }).then(function () { m('Claves actualizadas.' + (mk ? ' La clave master nueva ya está activa.' : ''), true); }).catch(function (er) { m(er.message); });
    };

    /* ---- frase del corazón ---- */
    $$('#cm-fm').value = String(cfg.frase_modo || 'dia').toLowerCase() === 'aleatoria' ? 'aleatoria' : 'dia';
    $$('#cm-fms').onclick = function () {
      post('guardar', { cambios: { frase_modo: $$('#cm-fm').value } }).then(function () { return refrescar(true); })
        .then(function () { m('Modo de frase guardado.', true); }).catch(function (er) { m(er.message); });
    };
    $$('#cm-fa').onclick = function () {
      post('agregar_frase', { frase: $$('#cm-fr').value, tema: $$('#cm-ft').value })
        .then(function () { $$('#cm-fr').value = ''; return recargar(); }).then(function () { m('Frase agregada.', true); }).catch(function (er) { m(er.message); });
    };

    /* ---- textos y ajustes ---- */
    $$('#cm-as').onclick = function () {
      var cur = (DATA && DATA.config) || {}, c = {};
      each(ov.querySelectorAll('[data-k]'), function (i) { var k = i.getAttribute('data-k'); if (i.value !== (cur[k] || '')) c[k] = i.value; });
      if (!Object.keys(c).length) { m('No hay cambios que guardar.'); return; }
      m('Guardando…', true);
      post('guardar', { cambios: c }).then(function () { return recargar(); }).then(function () { chg(); m('Textos guardados.', true); }).catch(function (er) { m(er.message); });
    };

    /* ---- imágenes ---- */
    $$('#cm-up').onclick = function () {
      var f = $$('#cm-file').files[0]; if (!f) { m('Elige una imagen.'); return; }
      if (f.size > 3.5 * 1024 * 1024) { m('La imagen pesa más de 3.5 MB.'); return; }
      var rd = new FileReader(); m('Subiendo…', true);
      rd.onload = function () {
        post('subir_imagen', { nombre: f.name, mime: f.type, base64: String(rd.result).split(',')[1], usar_como: $$('#cm-uso').value })
          .then(function (j) {
            return recargar().then(function () {
              m('Subida como «' + j.nombre + '»' + (j.uso ? ' y puesta como ' + j.uso + '.' : '. Escribe ese nombre en la hoja o en el campo de imagen.'), true);
            });
          }).catch(function (er) { m(er.message); });
      };
      rd.readAsDataURL(f);
    };

    $$('#cm-ref').onclick = function () { m('Actualizando…', true); recargar().then(function (ok) { m(ok ? 'Datos actualizados.' : 'No se pudo conectar con la hoja.', ok); }); };
    $$('#cm-hoja').onclick = function () {
      var u = hojaUrl || (DATA && DATA.hoja_url);
      if (u) window.open(u, '_blank', 'noopener'); else m('No hay enlace de la hoja (vuelve a entrar al panel).');
    };

    function go(p) {
      var esH = p.indexOf('h:') === 0, key = esH ? 'ed' : p;
      each(ov.querySelectorAll('.cm-nv'), function (b) { b.classList.toggle('on', b.getAttribute('data-p') === p); });
      each(ov.querySelectorAll('.cm-pane'), function (s) { s.hidden = s.getAttribute('data-pane') !== key; });
      if (esH) {
        var h = p.slice(2);
        ed.hoja = h; ed.id = null; ed.nueva = false;
        $$('#cm-q').value = '';
        $$('#cm-et').textContent = HNOM[h] || h; $$('#cm-ep').textContent = HDESC[h] || '';
        $$('#cm-fx').hidden = h !== 'Frases';
        renderEd();
      }
      $$('.cm-main').scrollTop = 0;
    }
    function chg() {
      var cur = (DATA && DATA.config) || {}, n = 0;
      each(ov.querySelectorAll('[data-k]'), function (i) {
        var k = i.getAttribute('data-k'), c = i.value !== (cur[k] || '');
        i.classList.toggle('chg', c); if (c) n++;
      });
      $$('#cm-chg').textContent = n ? n + (n === 1 ? ' cambio sin guardar' : ' cambios sin guardar') : 'Sin cambios';
      var nv = $$('.cm-nv[data-p="textos"]'); if (nv) nv.classList.toggle('dirty', n > 0);
    }
    each(ov.querySelectorAll('.cm-nv'), function (b) { b.onclick = function () { go(b.getAttribute('data-p')); }; });
    $$('#cm-q').oninput = renderList;
    $$('#cm-new').onclick = function () {
      ed.nueva = true; ed.id = null; renderEd();
      var fo = $$('#cm-fo'), f = fo.querySelector('input,textarea'); if (f) f.focus();
      if (fo.scrollIntoView) fo.scrollIntoView({ block: 'nearest' });
    };
    $$('[data-pane="textos"]').addEventListener('input', chg);
    $$('#cm-file').onchange = function () {
      var f = this.files[0], pv = $$('#cm-pv');
      if (!f) { pv.hidden = true; return; }
      pv.src = URL.createObjectURL(f); pv.hidden = false;
    };
    $$('#cm-gal').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.cm-th') : null; if (!b) return;
      var n = b.getAttribute('data-n');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(n).then(function () { m('Nombre copiado: ' + n, true); }, function () { m('Nombre de la imagen: ' + n, true); });
      else m('Nombre de la imagen: ' + n, true);
    });
    function onEsc(e) {
      if (!document.body.contains(ov)) { document.removeEventListener('keydown', onEsc); return; }
      if (e.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', onEsc); }
    }
    document.addEventListener('keydown', onEsc);

    listas(); chg();
    go(hojaIr && KEYS[hojaIr] ? 'h:' + hojaIr : 'tema');
  }

  /* ------------------------- gesto secreto: 7 toques al logo ------------------------- */
  var gestoListo = false;
  function iniciarGesto() {
    if (gestoListo) return; gestoListo = true;
    var n = 0, tm = 0;
    /* Los 7 toques al logo se quitaron: el master entra con su clave y usa el botón "Configurar campus" */
    document.addEventListener('keydown', function (e) { if (e.ctrlKey && e.shiftKey && (e.key === 'M' || e.key === 'm')) { e.preventDefault(); abrirMaster(); } });
    if (location.hash === '#master') setTimeout(abrirMaster, 400);
  }

  /* ------------------------- arranque ------------------------- */
  if (hasDOM) {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && c.d && c.d.config) DATA = c.d;
    } catch (e) {}
    refrescar(false);
  }

  var Campus = {
    attach: function (h) { hooks = h; if (DATA) aplicar(); else if (hasDOM) { inyectarCSS(); iniciarGesto(); } },
    refrescar: refrescar,
    abrirMaster: function (k) {
      if (!hasDOM) return;
      if (k && !claveMaster) {
        inyectarCSS(); claveMaster = k;
        return post('verificar').then(function (j) {
          hojaUrl = (j && j.hoja_url) || '';
          try { sessionStorage.setItem('campus_master', '1'); } catch (x) {}
          mantenimiento(DATA || { config: {} }); abrirPanel();
        }).catch(function () { claveMaster = ''; pedirClave(); });
      }
      abrirMaster();
    },
    abrirEditorVisual: iniciarEditor,
    abrirEditor: function (k, hoja) { hojaPend = hoja || ''; return Campus.abrirMaster(k); },
    setMaster: function (k) {
      if (!hasDOM || !k) return;
      claveMaster = k;
      try { sessionStorage.setItem('campus_master', '1'); } catch (x) {}
      mantenimiento(DATA || { config: {} });
      return post('verificar').then(function (j) { hojaUrl = (j && j.hoja_url) || ''; }).catch(function () {});
    },
    sha: sha,
    _t: { parseRegla: parseRegla, enRango: enRango, temaDeFecha: temaDeFecha, build: build, frases: frases, si: si, esc: esc, urlSegura: urlSegura, resolverTema: resolverTema }
  };
  if (typeof window !== 'undefined') window.Campus = Campus;
  if (typeof module !== 'undefined' && module.exports) module.exports = Campus;
})();
