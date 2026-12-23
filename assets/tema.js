// =============================================
// TEMA & BACKSOUND — dimuat di semua halaman
// Pengaturan disimpan di tabel system_settings (diubah HANYA oleh Leader):
//   tema_aktif       : none | christmas | cny | spring | summer | autumn | winter
//   tema_efek        : 'true' / 'false'  (animasi jatuh-jatuh)
//   backsound_aktif  : 'true' / 'false'
//   backsound_url    : URL file audio (bucket storage 'backsound')
//   backsound_nama   : nama tampilan lagu
//   backsound_volume : 0-100
// =============================================
(function () {
  if (window.BMMTema) return;

  var KEYS = ['tema_aktif', 'tema_efek', 'backsound_aktif', 'backsound_url', 'backsound_nama', 'backsound_volume'];
  var CACHE_KEY = 'bmm_tema_cfg';

  var TEMA = {
    none: { label: 'Normal (Default)', emoji: '🎀', vars: null, fx: null, swatch: ['#C2185B', '#C9972B', '#1E0A14', '#FDF5F8'] },
    christmas: {
      label: 'Christmas', emoji: '🎄',
      vars: { '--pink': '#C62828', '--pink-dark': '#7F1D1D', '--pink-light': '#FDECEA', '--pink-mid': '#E53935',
              '--gold': '#C9A227', '--gold-dark': '#8F7312', '--gold-light': '#FFF9E0', '--gold-bright': '#F4D35E',
              '--dark': '#0E2A1B', '--dark-2': '#173D28', '--border': '#D9E7D6', '--bg': '#F6FBF5', '--text-2': '#4C6A55' },
      fx: { chars: ['🎄', '🎁', '⭐', '🔔', '🎅', '🍬'], color: '#C62828', count: 22, size: [18, 30], speed: [0.6, 1.4], dir: 1 },
      deco: 'lights',
      swatch: ['#C62828', '#2E7D32', '#0E2A1B', '#F6FBF5']
    },
    cny: {
      label: 'Chinese New Year', emoji: '🧧',
      vars: { '--pink': '#C8102E', '--pink-dark': '#7A0A19', '--pink-light': '#FFEDE0', '--pink-mid': '#E02A3E',
              '--gold': '#E0A100', '--gold-dark': '#A87800', '--gold-light': '#FFF6D6', '--gold-bright': '#FFD23F',
              '--dark': '#3A0A0F', '--dark-2': '#55121A', '--border': '#F2D3B3', '--bg': '#FFF8EC', '--text-2': '#7A4A3A' },
      fx: { chars: ['🧧', '🪙', '✨'], color: '#E0A100', count: 26, size: [16, 28], speed: [0.6, 1.5], dir: 1 },
      deco: 'lanterns',
      swatch: ['#C8102E', '#FFD23F', '#3A0A0F', '#FFF8EC']
    },
    spring: {
      label: 'Spring (Semi)', emoji: '🌸',
      vars: { '--pink': '#D6457F', '--pink-dark': '#8E2557', '--pink-light': '#FFE9F2', '--pink-mid': '#EC6AA0',
              '--gold': '#7CB342', '--gold-dark': '#4F7F22', '--gold-light': '#F1F9E6', '--gold-bright': '#A5D66B',
              '--dark': '#2A1A24', '--dark-2': '#3D2635', '--border': '#F3D6E3', '--bg': '#FFF8FB', '--text-2': '#7A5568' },
      fx: { chars: ['🌸', '🌸', '🌷', '🍃'], color: '#EC6AA0', count: 28, size: [14, 24], speed: [0.4, 1.1], dir: 1 },
      deco: null,
      swatch: ['#D6457F', '#7CB342', '#2A1A24', '#FFF8FB']
    },
    summer: {
      label: 'Summer (Panas)', emoji: '☀️',
      vars: { '--pink': '#0288D1', '--pink-dark': '#01579B', '--pink-light': '#E1F5FE', '--pink-mid': '#29B6F6',
              '--gold': '#F9A825', '--gold-dark': '#B57600', '--gold-light': '#FFF8E1', '--gold-bright': '#FFD54F',
              '--dark': '#0B3350', '--dark-2': '#114A70', '--border': '#CDE7F5', '--bg': '#F3FAFE', '--text-2': '#476A80' },
      fx: { chars: ['○', '◌', '○'], color: '#4FC3F7', count: 30, size: [10, 26], speed: [0.4, 1.0], dir: -1 },
      deco: 'sun',
      swatch: ['#0288D1', '#F9A825', '#0B3350', '#F3FAFE']
    },
    autumn: {
      label: 'Autumn (Gugur)', emoji: '🍁',
      vars: { '--pink': '#BF5B17', '--pink-dark': '#7A3508', '--pink-light': '#FFEEDD', '--pink-mid': '#E07B2A',
              '--gold': '#D98E04', '--gold-dark': '#9A6502', '--gold-light': '#FFF4D6', '--gold-bright': '#F2B33D',
              '--dark': '#3A1E0C', '--dark-2': '#52301A', '--border': '#EBD3BD', '--bg': '#FFF8F0', '--text-2': '#7A5A42' },
      fx: { chars: ['🍂', '🍁', '🍂'], color: '#BF5B17', count: 26, size: [16, 28], speed: [0.6, 1.5], dir: 1 },
      deco: null,
      swatch: ['#BF5B17', '#D98E04', '#3A1E0C', '#FFF8F0']
    },
    winter: {
      label: 'Winter (Dingin)', emoji: '❄️',
      vars: { '--pink': '#1E6FBF', '--pink-dark': '#0F4380', '--pink-light': '#E6F1FB', '--pink-mid': '#3D8FDB',
              '--gold': '#6FA8DC', '--gold-dark': '#3F78AE', '--gold-light': '#EEF5FC', '--gold-bright': '#A9CDEE',
              '--dark': '#0D2438', '--dark-2': '#16364F', '--border': '#D3E2F0', '--bg': '#F3F8FC', '--text-2': '#4D6980' },
      fx: { chars: ['❄', '❅', '❆', '✦'], color: '#7FB2E5', count: 60, size: [10, 26], speed: [0.3, 1.0], dir: 1 },
      deco: 'frost',
      swatch: ['#1E6FBF', '#A9CDEE', '#0D2438', '#F3F8FC']
    }
  };

  var cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch (e) { cfg = {}; }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var styleEl = null, canvas = null, ctx = null, raf = 0, parts = [], decoEl = null;

  // ---------- CSS umum (dekorasi) ----------
  function ensureBaseCss() {
    if (document.getElementById('bmm-tema-base')) return;
    var s = document.createElement('style');
    s.id = 'bmm-tema-base';
    s.textContent =
      '#bmm-fx{position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:45}' +
      '#bmm-deco{position:fixed;left:0;top:0;width:100%;height:0;pointer-events:none;z-index:46}' +
      '.bmm-lights{position:fixed;left:0;top:0;width:100%;height:14px;' +
        'background:radial-gradient(circle at 10px 6px,#ff5252 0 4px,transparent 5px) 0 0/40px 14px repeat-x,' +
        'radial-gradient(circle at 30px 8px,#ffd740 0 4px,transparent 5px) 0 0/40px 14px repeat-x;' +
        'animation:bmmBlink 1.6s infinite alternate}' +
      '@keyframes bmmBlink{from{opacity:1;filter:drop-shadow(0 0 3px #ffd740)}to{opacity:.55;filter:none}}' +
      '.bmm-lantern{position:fixed;top:0;font-size:46px;transform-origin:50% 0;animation:bmmSway 3.4s ease-in-out infinite alternate;line-height:1}' +
      '.bmm-lantern::before{content:"";position:absolute;left:50%;top:-30px;width:2px;height:30px;background:#C8102E}' +
      '@keyframes bmmSway{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}' +
      '.bmm-frost{position:fixed;left:0;top:0;width:100%;height:100vh;box-shadow:inset 0 0 90px 10px rgba(170,205,240,.55),inset 0 0 220px rgba(210,230,250,.35)}' +
      '.bmm-sun{position:fixed;right:-60px;top:-60px;width:180px;height:180px;border-radius:50%;' +
        'background:radial-gradient(circle,rgba(255,213,79,.85) 0 30%,rgba(255,213,79,.0) 70%);animation:bmmPulse 4s ease-in-out infinite alternate}' +
      '@keyframes bmmPulse{from{transform:scale(1)}to{transform:scale(1.12)}}' +
      '#bmm-bgm-btn{position:fixed;left:14px;bottom:14px;z-index:9999;width:42px;height:42px;border-radius:50%;border:1px solid rgba(0,0,0,.12);' +
        'background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.2);cursor:pointer;font-size:19px;line-height:1;display:flex;align-items:center;justify-content:center}' +
      '#bmm-bgm-btn:hover{transform:scale(1.07)}' +
      '@media print{#bmm-fx,#bmm-deco,#bmm-bgm-btn{display:none!important}}';
    document.head.appendChild(s);
  }

  // ---------- warna (variabel CSS) ----------
  function applyVars(t) {
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'bmm-tema-vars'; document.head.appendChild(styleEl); }
    if (!t || !t.vars) { styleEl.textContent = ''; return; }
    var css = ':root{';
    Object.keys(t.vars).forEach(function (k) { css += k + ':' + t.vars[k] + ';'; });
    styleEl.textContent = css + '}';
  }

  // ---------- dekorasi ----------
  function applyDeco(t) {
    if (decoEl) { decoEl.remove(); decoEl = null; }
    if (!t || !t.deco) return;
    decoEl = document.createElement('div');
    decoEl.id = 'bmm-deco';
    if (t.deco === 'lights') decoEl.innerHTML = '<div class="bmm-lights"></div>';
    else if (t.deco === 'lanterns') decoEl.innerHTML =
      '<div class="bmm-lantern" style="left:14px;margin-top:30px">🏮</div><div class="bmm-lantern" style="right:14px;margin-top:30px;animation-delay:-1.7s">🏮</div>';
    else if (t.deco === 'frost') decoEl.innerHTML = '<div class="bmm-frost"></div>';
    else if (t.deco === 'sun') decoEl.innerHTML = '<div class="bmm-sun"></div>';
    document.body.appendChild(decoEl);
  }

  // ---------- partikel ----------
  function stopFx() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; parts = [];
    if (canvas) { canvas.remove(); canvas = null; ctx = null; }
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function startFx(t) {
    stopFx();
    if (!t || !t.fx || reduceMotion || cfg.tema_efek === 'false') return;
    canvas = document.createElement('canvas');
    canvas.id = 'bmm-fx';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    var W = 0, H = 0;
    function size() { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
    size();
    window.addEventListener('resize', size);
    var f = t.fx, n = Math.round(f.count * (window.innerWidth < 700 ? 0.55 : 1));
    for (var i = 0; i < n; i++) {
      parts.push({
        x: rnd(0, W), y: rnd(0, H), s: rnd(f.size[0], f.size[1]), v: rnd(f.speed[0], f.speed[1]) * f.dir,
        ph: rnd(0, 6.28), ch: f.chars[Math.floor(Math.random() * f.chars.length)], r: rnd(0, 6.28), vr: rnd(-0.02, 0.02)
      });
    }
    (function loop() {
      raf = requestAnimationFrame(loop);
      if (document.hidden || !ctx) return;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = f.color; ctx.globalAlpha = 0.8; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j];
        p.y += p.v; p.ph += 0.02; p.x += Math.sin(p.ph) * 0.6; p.r += p.vr;
        if (f.dir > 0 && p.y > H + 30) { p.y = -30; p.x = rnd(0, W); }
        if (f.dir < 0 && p.y < -30) { p.y = H + 30; p.x = rnd(0, W); }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.font = p.s + 'px serif'; ctx.fillText(p.ch, 0, 0);
        ctx.restore();
      }
    })();
  }

  // ---------- backsound ----------
  var audio = null, btn = null, muted = localStorage.getItem('bmm_bgm_muted') === '1', gestureBound = false;

  function saveTime() {
    try { if (audio && audio.src) sessionStorage.setItem('bmm_bgm_t', JSON.stringify({ u: audio.src, t: audio.currentTime })); } catch (e) {}
  }
  function updateBtn() {
    if (!btn) return;
    btn.textContent = muted || (audio && audio.paused) ? '🔇' : '🔊';
    btn.title = (muted ? 'Nyalakan' : 'Matikan') + ' backsound' + (cfg.backsound_nama ? ' — ' + cfg.backsound_nama : '');
  }
  function tryPlay() {
    if (!audio || muted) { updateBtn(); return; }
    var pr = audio.play();
    if (pr && pr.catch) pr.then(updateBtn).catch(function () { bindGesture(); updateBtn(); });
  }
  function bindGesture() {
    if (gestureBound) return;
    gestureBound = true;
    var go = function () {
      gestureBound = false;
      ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.removeEventListener(ev, go, true); });
      if (audio && !muted) audio.play().then(updateBtn).catch(function () {});
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, go, true); });
  }
  function stopAudio() {
    if (audio) { try { audio.pause(); } catch (e) {} audio.removeAttribute('src'); audio.load(); audio = null; }
    if (btn) { btn.remove(); btn = null; }
  }
  function applyAudio() {
    var on = cfg.backsound_aktif === 'true' && cfg.backsound_url;
    if (!on) { stopAudio(); return; }
    var vol = Math.min(Math.max(parseInt(cfg.backsound_volume, 10), 0), 100);
    if (isNaN(vol)) vol = 40;
    if (!audio || audio.getAttribute('data-src') !== cfg.backsound_url) {
      stopAudio();
      audio = new Audio();
      audio.loop = true; audio.preload = 'auto';
      audio.setAttribute('data-src', cfg.backsound_url);
      audio.src = cfg.backsound_url;
      try {
        var sv = JSON.parse(sessionStorage.getItem('bmm_bgm_t') || 'null');
        if (sv && sv.u === audio.src && sv.t > 0) audio.addEventListener('loadedmetadata', function () { try { audio.currentTime = sv.t % (audio.duration || 1e9); } catch (e) {} }, { once: true });
      } catch (e) {}
      btn = document.createElement('button');
      btn.id = 'bmm-bgm-btn'; btn.type = 'button';
      btn.onclick = function () {
        muted = !muted;
        localStorage.setItem('bmm_bgm_muted', muted ? '1' : '0');
        if (muted) audio.pause(); else tryPlay();
        updateBtn();
      };
      document.body.appendChild(btn);
      audio.addEventListener('play', updateBtn);
      audio.addEventListener('pause', updateBtn);
    }
    audio.volume = vol / 100;
    updateBtn();
    tryPlay();
  }

  // ---------- terapkan semua ----------
  function apply(newCfg) {
    if (newCfg) { cfg = Object.assign({}, cfg, newCfg); try { localStorage.setItem(CACHE_KEY, JSON.stringify(cfg)); } catch (e) {} }
    var key = TEMA[cfg.tema_aktif] ? cfg.tema_aktif : 'none';
    var t = TEMA[key];
    ensureBaseCss();
    document.documentElement.setAttribute('data-tema', key);
    applyVars(t);
    applyDeco(t);
    startFx(t);
    applyAudio();
  }

  async function refresh() {
    try {
      if (typeof db === 'undefined') return;
      var r = await db.from('system_settings').select('key,value').in('key', KEYS);
      if (r.error || !r.data) return;
      var fresh = {};
      r.data.forEach(function (x) { fresh[x.key] = x.value; });
      KEYS.forEach(function (k) { if (!(k in fresh)) fresh[k] = undefined; });
      cfg = {};
      apply(fresh);
    } catch (e) { console.warn('tema:', e); }
  }

  function boot() {
    apply(null);
    refresh();
    setInterval(function () { if (!document.hidden) refresh(); }, 5 * 60 * 1000);
    window.addEventListener('pagehide', saveTime);
    setInterval(saveTime, 5000);
  }

  window.BMMTema = { TEMA: TEMA, apply: apply, refresh: refresh, get config() { return cfg; } };
  if (document.body) boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
