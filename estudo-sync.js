/*!
 * estudo-sync.js — sincroniza o progresso da pagina de estudos entre dispositivos.
 *
 * O que ele faz:
 *   - Ao abrir a pagina, busca a copia na nuvem e mescla com o progresso local
 *     ANTES da prova renderizar (por isso este script roda no <head>).
 *   - A cada resposta, envia o progresso atualizado para a nuvem (com debounce).
 *   - Mescla POR ITEM com carimbo de tempo: a alteracao mais recente vence.
 *     Assim, um erro corrigido no PC nao "ressuscita" ao abrir no celular.
 *
 * Nao altera nenhuma questao, alternativa ou regra da prova.
 */
(function () {
  'use strict';

  /* ======================= CONFIGURACAO ======================= */
  var CFG = {
    BIN_ID: '6b120c2575de94618d41d994',
    MASTER_KEY: '$2a$10$nual06GJo2/ydxjXYcOPjukeCUo.WoGBK/Ti9/evyv4ST8NRIckaa',
    DEBOUNCE_MS: 1500,
    TOMBSTONE_DIAS: 90,
    DEBUG: false
  };
  /* ============================================================ */

  var API = 'https://api.jsonbin.io/v3/b/';
  var FIELDS = ['matao_missed', 'matao_starred'];
  var MAP_KEY = 'matao_sync_map_v1';

  function log() {
    if (CFG.DEBUG) console.log.apply(console, ['[estudo-sync]'].concat([].slice.call(arguments)));
  }

  if (!CFG.BIN_ID || CFG.BIN_ID.indexOf('COLE') === 0 ||
      !CFG.MASTER_KEY || CFG.MASTER_KEY.indexOf('COLE') === 0) {
    console.warn('[estudo-sync] BIN_ID/MASTER_KEY nao configurados — sincronizacao desativada.');
    return;
  }

  if (!window.localStorage) return;

  // Importante: patchamos Storage.prototype, NAO localStorage.setItem.
  // Atribuir no objeto Storage grava a funcao como item ("setItem") por
  // causa do comportamento legado de propriedades nomeadas.
  var PROTO = Storage.prototype;
  var nativeSetItem = PROTO.setItem;
  var nativeGetItem = PROTO.getItem;

  function safeGet(k) { try { return nativeGetItem.call(localStorage, k); } catch (e) { return null; } }
  function safeSet(k, v) { try { nativeSetItem.call(localStorage, k, v); } catch (e) {} }

  /* ---------- estado ---------- */

  function readMap() {
    var m = null;
    var raw = safeGet(MAP_KEY);
    if (raw) { try { m = JSON.parse(raw); } catch (e) { m = null; } }
    if (!m || typeof m !== 'object') m = {};
    FIELDS.forEach(function (f) {
      if (!m[f] || typeof m[f] !== 'object' || Array.isArray(m[f])) m[f] = {};
    });
    return m;
  }

  function writeMap(m) { safeSet(MAP_KEY, JSON.stringify(m)); }

  function readLocalArr(field) {
    var raw = safeGet(field), arr = [];
    if (raw) {
      try { var p = JSON.parse(raw); if (Array.isArray(p)) arr = p; } catch (e) {}
    }
    return arr;
  }

  function writeLocalArr(field, arr) { safeSet(field, JSON.stringify(arr)); }

  function keyOf(v) { return String(v); }
  function valKey(k) { return /^-?\d+$/.test(k) ? Number(k) : k; }

  /* ---------- mesclagem ---------- */

  // Cada entrada e [timestamp, estado] onde estado 1 = presente, 0 = removido.
  function mergeMaps(local, remote) {
    var out = {};
    FIELDS.forEach(function (f) {
      out[f] = {};
      var keys = {};
      Object.keys(local[f] || {}).forEach(function (k) { keys[k] = 1; });
      Object.keys(remote && remote[f] || {}).forEach(function (k) { keys[k] = 1; });
      Object.keys(keys).forEach(function (k) {
        var a = local[f][k];
        var b = remote && remote[f] ? remote[f][k] : null;
        if (!a) { out[f][k] = b; return; }
        if (!b) { out[f][k] = a; return; }
        // empate de horario: mantem o local (e o que esta na tela)
        out[f][k] = (Number(b[0]) > Number(a[0])) ? b : a;
      });
    });
    return out;
  }

  function prune(map) {
    var cutoff = Date.now() - CFG.TOMBSTONE_DIAS * 86400000;
    FIELDS.forEach(function (f) {
      Object.keys(map[f]).forEach(function (k) {
        var e = map[f][k];
        if (e && Number(e[1]) === 0 && Number(e[0]) && Number(e[0]) < cutoff) delete map[f][k];
      });
    });
  }

  // Progresso antigo (sem carimbo) entra com timestamp 0, para perder
  // para qualquer alteracao registrada na nuvem.
  function bootstrap(map) {
    FIELDS.forEach(function (f) {
      readLocalArr(f).forEach(function (v) {
        var k = keyOf(v);
        if (!map[f][k]) map[f][k] = [0, 1];
      });
    });
    prune(map);
    return map;
  }

  function applyMap(map) {
    FIELDS.forEach(function (f) {
      var arr = Object.keys(map[f])
        .filter(function (k) { return map[f][k] && Number(map[f][k][1]) === 1; })
        .map(valKey)
        .sort(function (a, b) {
          if (typeof a === 'number' && typeof b === 'number') return a - b;
          return String(a).localeCompare(String(b));
        });
      writeLocalArr(f, arr);
    });
  }

  /* ---------- nuvem ---------- */

  function unwrap(j) {
    if (j && typeof j === 'object' && j.record !== undefined) return j.record;
    return j;
  }

  function pullRemote() {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', API + CFG.BIN_ID + '/latest', false);
    xhr.setRequestHeader('X-Master-Key', CFG.MASTER_KEY);
    xhr.send(null);
    if (xhr.status < 200 || xhr.status >= 300) throw new Error('HTTP ' + xhr.status);
    return unwrap(JSON.parse(xhr.responseText)) || {};
  }

  var pushTimer = null, pushing = false, dirty = false, attempts = 0;

  function schedulePush(delay) {
    dirty = true;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(flushPush, delay || CFG.DEBOUNCE_MS);
  }

  function backoff() {
    var d = CFG.DEBOUNCE_MS * Math.pow(2, Math.min(attempts, 5));
    return Math.min(30000, d);
  }

  function flushPush() {
    pushTimer = null;
    if (pushing || !dirty) return;
    if (navigator.onLine === false) { dirty = true; return; }

    pushing = true;
    dirty = false;

    var map = readMap();
    var payload = {};
    FIELDS.forEach(function (f) { payload[f] = map[f] || {}; });

    fetch(API + CFG.BIN_ID, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Master-Key': CFG.MASTER_KEY
      },
      body: JSON.stringify(payload)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      attempts = 0;
      log('progresso enviado');
    }).catch(function (e) {
      attempts++;
      dirty = true;
      log('falha ao enviar (' + attempts + '):', e && e.message);
    }).then(function () {
      pushing = false;
      if (dirty) schedulePush(attempts ? backoff() : undefined);
    });
  }

  /* ---------- gancho no localStorage ---------- */

  var lastArr = {};

  function stampDiff(field, nextArr) {
    var map = readMap();
    var prev = lastArr[field] || [];
    var prevSet = {}, nextSet = {};
    prev.forEach(function (v) { prevSet[keyOf(v)] = 1; });
    nextArr.forEach(function (v) { nextSet[keyOf(v)] = 1; });

    var now = Date.now();
    Object.keys(prevSet).forEach(function (k) {
      if (!nextSet[k]) map[field][k] = [now, 0];
    });
    Object.keys(nextSet).forEach(function (k) {
      if (!prevSet[k]) map[field][k] = [now, 1];
    });

    writeMap(map);
    lastArr[field] = nextArr;
  }

  function installHook() {
    var patched = function (key, value) {
      nativeSetItem.call(this, key, value);
      if (this !== localStorage) return;              // ignora sessionStorage
      if (FIELDS.indexOf(key) === -1) return;
      try {
        var arr = JSON.parse(value);
        if (!Array.isArray(arr)) return;
        stampDiff(key, arr);
        schedulePush();
      } catch (e) { log('valor invalido em', key); }
    };

    try { PROTO.setItem = patched; }
    catch (e) { log('nao foi possivel instalar o gancho:', e && e.message); }
  }

  /* ---------- inicializacao ---------- */

  (function init() {
    // limpa residuo da versao anterior (gravava a funcao como item "setItem")
    try {
      var junk = nativeGetItem.call(localStorage, 'setItem');
      if (junk && junk.slice(0, 8) === 'function') localStorage.removeItem('setItem');
    } catch (e) {}

    var localMap = bootstrap(readMap());
    var merged = localMap;
    var remote = null;

    if (navigator.onLine !== false) {
      try { remote = pullRemote(); } catch (e) { log('busca falhou, usando dados locais:', e && e.message); }
      if (remote) merged = mergeMaps(localMap, remote);
    }

    writeMap(merged);
    applyMap(merged);

    FIELDS.forEach(function (f) { lastArr[f] = readLocalArr(f); });
    installHook();

    if (remote && JSON.stringify(merged) !== JSON.stringify(remote)) {
      schedulePush();
    }

    window.addEventListener('online', function () { schedulePush(); });
    window.addEventListener('pagehide', function () { if (dirty) flushPush(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && dirty) flushPush();
    });

    log('ativo');
  })();
})();
