/* Emerald Kids local game runtime. No app state, menu, or outside navigation. */
(function (global) {
  'use strict';
  var C = {}, currentStrings = {}, pauseHooks = [], resumeHooks = [], start = performance.now();
  var names = { help: 'Help', close: 'Close', cancel: 'Cancel', done: 'Done', back: 'Back', settings: 'Settings',
    again: 'Again', pause: 'Pause', resume: 'Resume', finished: 'Finished', won: 'Well done', you: 'You', bot: 'Computer',
    playerN: 'Player {n}', easy: 'Easy', medium: 'Medium', hard: 'Hard', tutorial: 'How to play',
    seeBoard: 'See board', start: 'Start', keyboard: 'Keyboard', score: 'Score', difficulty: 'Level', time: 'Time', lost: 'The bot won', resetWarn: 'The game you are playing will end.', newMatch: 'New game', newGame: 'New game', result: 'Result' };
  function el(tag, props, kids) {
    var n = document.createElement(tag), k, v, i;
    for (k in props || {}) {
      v = props[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'style') { for (i in v) n.style.setProperty(i, v[i]); }
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    if (kids !== undefined && kids !== null) {
      (Array.isArray(kids) ? kids : [kids]).forEach(function (c) {
        if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return n;
  }
  C.el = el;
  C.$ = function (s, r) { return (r || document).querySelector(s); };
  C.$$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  C.clamp = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  C.num = function (v) { return String(v); };
  C.time = function (n) { var s = Math.floor(n / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  C.now = function () { return performance.now() - start; };
  C.keyIs = function (e, key) { return e.key === key || e.code === key; };
  C.t = function (key, values) {
    var s = currentStrings[key] || names[key] || key;
    for (var k in values || {}) s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), values[k]);
    return s;
  };
  C.boot = function () { document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'; };
  C.state = { settings: { lang: 'en', music: false, sound: true, sfx: true, showTimer: false } };
  C.eink = function () { return false; };
  C.undoKey = function (e) { return e.key === 'Backspace' || e.key === 'z'; };
  C.rrect = function (g, x, y, w, h, r) { g.beginPath(); r = Math.max(0, Math.min(r, w / 2, h / 2)); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
  C.rng = function (seed) { var a = (seed >>> 0) || 1; var f = function () { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; }; f.int = function (n) { return Math.floor(f() * n); }; f.range = function (a, b) { return a + f.int(b - a + 1); }; f.pick = function (a) { return a[f.int(a.length)]; }; f.shuffle = function (a) { return a.slice().sort(function () { return f() - .5; }); }; return f; };
  C.icon = function (name, size) { return el('span', { class: 'ek-icon', 'aria-hidden': 'true', style: { 'font-size': (size || 22) + 'px' }, text: ({ help: '?', undo: '↶', refresh: '⟳', check: '✓', gear: '⚙', play: '▶', pause: 'Ⅱ', music: '♫', back: '‹', forward: '›', bulb: '✦', calendar: '▦', user: '●' })[name] || '●' }); };
  /* The page names the level a game against the computer opens on. The frame cannot keep a choice between visits. */
  function startLevel() {
    var level = new URLSearchParams(location.search).get('level');
    return level === 'medium' || level === 'hard' ? level : 'easy';
  }
  function storage(id) {
    if (!/^(fourrow|minigolf|bowling|carrom|tanks|chess|blockdrop|bricktumble|jigsaw|piano|petgame|motorush)$/.test(id)) throw new Error('Unknown game');
    var pre = 'chogan.' + id + '.';
    if (id === 'bricktumble') return { id: id, prefix: pre, get: function (key, def) { return def; }, set: function (key, val) { return val; }, remove: function () {} };
    var allowed = {
      fourrow: 'mode level first', minigolf: 'players', bowling: 'mode level', carrom: 'mode level',
      tanks: 'mode level control', chess: 'mode level human flip face tier', blockdrop: 'mode', bricktumble: '',
      jigsaw: 'count', piano: 'mode base base2 inst fx pedal colors labels hold blacks ckey c7',
      petgame: 'mode speed sound', motorush: 'diff scene mode bike'
    }[id].split(' ').filter(Boolean);
    function prefs(v) {
      var clean = {};
      if (v && typeof v === 'object') allowed.forEach(function (k) { if (v[k] !== undefined) clean[k] = v[k]; });
      var q = new URLSearchParams(location.search).get('players');
      if (q === '1' || q === '2') {
        if (id === 'minigolf') clean.players = Number(q);
        if (/^(fourrow|bowling|carrom|tanks|chess)$/.test(id)) clean.mode = q === '2' ? (id === 'fourrow' || id === 'chess' ? 'two' : 'people') : (id === 'chess' ? 'ai' : 'bot');
        if (q === '1' && allowed.indexOf('level') >= 0) clean.level = startLevel();
      }
      if (id === 'motorush' && (q === '1' || q === null)) clean.diff = startLevel();
      return clean;
    }
    return { id: id, prefix: pre,
      get: function (key, def) { if (key !== 'prefs') return def; try { var s = localStorage.getItem(pre + key); return prefs(s === null ? def : JSON.parse(s)); } catch (e) { return prefs(def); } },
      set: function (key, val) { if (key !== 'prefs') return val; try { localStorage.setItem(pre + key, JSON.stringify(prefs(val))); } catch (e) {} return val; },
      remove: function (key) { if (key !== 'prefs') return; try { localStorage.removeItem(pre + key); } catch (e) {} }
    };
  }
  C.storage = storage;
  // Inert compatibility callbacks still called by the games: no data or device action.
  C.haptic = function () {};
  C.onPause = function (fn) { pauseHooks.push(fn); };
  C.onResume = function (fn) { resumeHooks.push(fn); };
  document.addEventListener('visibilitychange', function () {
    (document.hidden ? pauseHooks : resumeHooks).forEach(function (fn) { try { fn(); } catch (e) {} });
  });
  var audioCtx = null;
  function tone(f, duration, instrument) {
    try {
      audioCtx = audioCtx || new (global.AudioContext || global.webkitAudioContext)();
      var o = audioCtx.createOscillator(), gain = audioCtx.createGain(), t = audioCtx.currentTime;
      o.frequency.value = f; o.type = instrument === 'synth' || instrument === 'bright' ? 'sawtooth' : instrument === 'organ' ? 'square' : 'sine';
      gain.gain.setValueAtTime(instrument ? .035 : .018, t);
      o.connect(gain); gain.connect(audioCtx.destination); o.start(t);
      if (duration) { gain.gain.exponentialRampToValueAtTime(.001, t + duration); o.stop(t + duration); }
      return { stop: function () { try { gain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + .08); o.stop(audioCtx.currentTime + .09); } catch (e) {} } };
    } catch (e) { return null; }
  }
  C.feedback = function (kind) { if (kind !== 'bad') tone(kind === 'good' ? 660 : 360, .05); };
  C.audio = { sfxOn: function () { return true; }, sfx: function () { tone(440, .06); }, piano: function (f, instrument) { return tone(f, null, instrument); }, pianoFx: function () {}, pianoPedal: function () {} };
  function modal(o) {
    var scrim = el('div', { class: 'ch-scrim' }), card = el('div', { class: 'ch-modal', role: 'dialog', 'aria-modal': 'true' });
    var close = function (via) { scrim.remove(); if (o.onClose) o.onClose(via); };
    card.appendChild(el('div', { class: 'ch-modal__head' }, [el('h2', { text: o.title || '' }), el('button', { type: 'button', onclick: function () { close('close'); }, 'aria-label': 'Close' }, '×')]));
    var body = el('div', { class: 'ch-modal__body' });
    var parts = Array.isArray(o.body) ? o.body : [o.body];
    // The wall has no keyboard: a help box leaves out its heading and list of keys.
    var keys = parts.findIndex(function (p, i) { var list = parts[i + 1]; return p && p.tagName === 'H3' && /^keyboard$/i.test(p.textContent) && list && list.className === 'ch-list'; });
    if (keys >= 0) parts = parts.slice(0, keys).concat(parts.slice(keys + 2));
    parts.forEach(function (p) { if (p !== null && p !== undefined) body.appendChild(typeof p === 'string' ? el('p', { text: p }) : p); });
    card.appendChild(body);
    var actions = el('div', { class: 'ch-modal__actions' });
    (o.actions || []).forEach(function (a) { actions.appendChild(el('button', { type: 'button', class: a.kind === 'primary' ? 'ch-btn--primary' : '', onclick: function () { if (!a.keepOpen) close('action'); if (a.onClick) a.onClick(); } }, a.label)); });
    card.appendChild(actions); scrim.appendChild(card); document.body.appendChild(scrim);
    var on = C.el('button', { type: 'button', class: 'ch-more', text: 'More below \u2193', onclick: function () { body.scrollTop += Math.max(80, body.clientHeight - 110); } });
    var more = function () { on.hidden = body.scrollHeight - (on.hidden ? 0 : on.offsetHeight + 8) - body.scrollTop - body.clientHeight <= 12; };
    on.hidden = true; body.appendChild(on); body.addEventListener('scroll', more, { passive: true }); more(); setTimeout(more, 400); // again once the letters and pictures are in
    return { close: close, node: scrim };
  }
  C.ui = {
    modal: modal,
    confirm: function (o) { return modal({ title: o.title, body: o.body, actions: [{ label: C.t('cancel') }, { label: C.t('done'), kind: 'primary', onClick: o.onOk }] }); },
    segmented: function (options, selected, change) {
      var row = el('div', { class: 'ch-seg' }, options.map(function (o) {
        return el('button', { type: 'button', 'aria-pressed': o.value === selected ? 'true' : 'false', onclick: function (e) {
          C.$$('button', row).forEach(function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); });
          change(o.value);
        } }, o.label);
      }));
      return row;
    },
    toast: function (o) { var n = el('div', { class: 'ch-toast', text: o.title || '' }); document.body.appendChild(n); setTimeout(function () { n.remove(); }, 2500); },
    reduceMotion: function () { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); }, motionOff: function () { return false; },
    fly: function () {}, shake: function () {}, burst: function () {}
  };
  C.game = function (cfg) {
    currentStrings = cfg.strings && cfg.strings.en || {};
    document.title = (cfg.name && cfg.name.en) || cfg.id;
    var store = storage(cfg.id), root = el('div', { class: 'ch-gameroot', 'data-game': cfg.id });
    var main = el('main', { class: 'ch-gamemain' }), controls = el('div', { class: 'ek-controls' });
    root.appendChild(main); root.appendChild(controls);
    var saveFn = null, stats = {};
    var ctx = { id: cfg.id, store: store, root: root, bar: controls, main: main, t: C.t, num: C.num,
      firstLevel: startLevel,
      mount: function () { document.body.appendChild(root); return ctx; },
      button: function (o) { var b = el('button', { type: 'button', title: o.label, 'aria-label': o.label, 'data-repeat-tap': '', onclick: function () { o.onClick(b); } }, [C.icon(o.icon, 24)]); controls.appendChild(b); return b; },
      autosave: function (fn) { saveFn = fn; },
      save: function () { if (!saveFn) return; var v = saveFn(); if (v && v.inProgress !== false && !v.keep) store.set('session', v); else if (!v || v.inProgress === false) store.remove('session'); },
      loadSave: function () { return store.get('session', null); }, clearSave: function () { store.remove('session'); },
      tutorialIfNew: function () { return false; },
      showTutorial: function (pages) { modal({ title: C.t('tutorial'), body: pages.map(function (p) { return el('p', { text: p.title + ': ' + p.text }); }), actions: [{ label: C.t('done'), kind: 'primary' }] }); },
      stat: function (key, label) { var n = el('b', { text: '0' }); stats[key] = n; var box = el('div', { class: 'ch-gamebar__stat' }, [n, el('span', { text: label })]); controls.appendChild(box); return box; },
      setStat: function (key, value) { if (stats[key]) stats[key].textContent = C.num(value); },
      finish: function (o) {
        if (!o.keepSave) store.remove('session');
        var rows = (o.lines || []).map(function (l) { return el('p', { text: l.label + ': ' + l.value }); });
        if (o.note) rows.push(el('p', { text: o.note }));
        var show = function () { modal({ title: o.title || C.t('finished'), body: rows, actions: o.onAgain ? [{ label: o.againLabel || C.t('again'), kind: 'primary', onClick: o.onAgain }] : [{ label: C.t('close'), kind: 'primary' }] }); };
        if (o.wait) setTimeout(show, o.wait); else show();
      }
    };
    return ctx;
  };
  global.Chogan = C;
})(window);
