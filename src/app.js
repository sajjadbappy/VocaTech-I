/* VocaTech I UI logic. Depends on window.VocaCore (core.js). */
(function () {
  'use strict';

  var core = window.VocaCore;
  var STORAGE_KEY = 'vocatech_data_v2';
  var RECOVERY_KEY = 'vocatech_restore_v2';
  var UI_PREF_KEY = 'vocatech_ui_v1';
  var unsaved = false, uiUnsaved = false;
  // Access inside callers' try blocks: browsers can block the getter.
  function studyStorage() { return window.localStorage; }
  var TEXT_SCALES = [0.92, 1, 1.08, 1.16];
  var THEME_COLORS = { light: '#fcfcf9', dark: '#15201c', sepia: '#fffaf0' };
  var VIEWS = ['practice', 'vocabulary', 'progress', 'archive', 'settings'];

  var state = null;
  var lastStoredRaw = null;
  var pausedPreviewTimer = null;
  var protectStoredData = false;
  var session = null;
  var masteryModal = null;
  var editModal = null;
  var bulkPreview = null;
  var currentView = 'practice';
  var calendarYear = null;
  var calendarMonth = null;
  var selectedDate = '';
  var systemThemeQuery = null;
  var installPrompt = null;
  var wakeLock = null;
  var initialRouteSynced = false;
  var uiPrefs = { textScale: 1 };
  var paletteState = { open: false, items: [], index: 0, returnFocus: null };

  var MODE_LABELS = {
    'word-sentence': 'Word + sentence',
    'words-only': 'Words only',
    'definitions': 'Definitions',
    'sentences-only': 'Sentences only',
    'recall': 'Recall from clue',
    'story': 'Story'
  };
  var WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function $(id) { return document.getElementById(id); }
  function displayQuizLabel(id) { return core.displayQuizLabel(id, state); }
  function esc(s) { return core.xmlEscape(s === null || s === undefined ? '' : s); }
  function modeLabel(mode) { return MODE_LABELS[mode] || mode; }

  function closestEl(el, selector) {
    while (el && el !== document) {
      if (el.matches && el.matches(selector)) { return el; }
      if (el.msMatchesSelector && el.msMatchesSelector(selector)) { return el; }
      if (el.webkitMatchesSelector && el.webkitMatchesSelector(selector)) { return el; }
      el = el.parentNode;
    }
    return null;
  }

  // ---------- Storage ----------
  function showStorageWarning(msg) {
    var el = $('storage-warning');
    if (!el) { return; }
    if (msg) {
      el.textContent = msg;
      el.classList.remove('hidden');
    } else {
      el.textContent = '';
      el.classList.add('hidden');
    }
  }

  function loadInitialState() {
    var raw;
    try {
      raw = studyStorage().getItem(STORAGE_KEY);
    } catch (e) {
      protectStoredData = true;
      showStorageWarning('Browser storage is blocked or unavailable. VocaTech I will keep working in memory, but changes will not be saved. Use Export JSON backup in the Mastered Archive view to keep a copy. (' + (e && e.message ? e.message : 'storage error') + ')');
      return null;
    }
    if (raw === null) { return null; }
    try {
      var parsed = JSON.parse(raw);
      var res = core.validateAndNormalizeImport(parsed, null);
      if (res.ok) { lastStoredRaw = raw; return res.state; }
      throw new Error(res.error);
    } catch (e2) {
      protectStoredData = true;
      showStorageWarning('Saved data could not be loaded. Your original data is untouched. Changes are temporary. Download the original in Settings before importing a valid backup.');
    }
    return null;
  }

  function updateLocalStatus() {
    $('offline-notice').classList.toggle('hidden', navigator.onLine);
    var text = protectStoredData || unsaved ? 'Changes in memory only. Export a backup before leaving.' : '';
    if (uiUnsaved) { text += ' Text size could not be saved.'; }
    if ($('local-save-status').textContent !== text) $('local-save-status').textContent = text;
    $('retry-save').classList.toggle('hidden', !(unsaved || uiUnsaved));
  }

  function parseStoredState(raw) {
    if (typeof raw !== 'string' || !raw) { return null; }
    try {
      var res = core.validateAndNormalizeImport(JSON.parse(raw), null);
      return res.ok ? res.state : null;
    } catch (e) {
      return null;
    }
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && Object.prototype.toString.call(value) === '[object Object]';
  }

  function ownKey(obj, key) {
    return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  }

  // Deep equality for JSON-shaped saved state. Used to detect which sections
  // changed between tabs without rebuilding unrelated views.
  function sameValue(a, b) {
    if (a === b) { return true; }
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { return false; }
    var aArray = Array.isArray(a), bArray = Array.isArray(b);
    if (aArray !== bArray) { return false; }
    var i;
    if (aArray) {
      if (a.length !== b.length) { return false; }
      for (i = 0; i < a.length; i++) {
        if (!sameValue(a[i], b[i])) { return false; }
      }
      return true;
    }
    var aKeys = Object.keys(a), bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) { return false; }
    for (i = 0; i < aKeys.length; i++) {
      var key = aKeys[i];
      if (!ownKey(b, key) || !sameValue(a[key], b[key])) { return false; }
    }
    return true;
  }

  function cloneValue(value) {
    if (value === null || typeof value !== 'object') { return value; }
    var i, out;
    if (Array.isArray(value)) {
      out = [];
      for (i = 0; i < value.length; i++) { out.push(cloneValue(value[i])); }
      return out;
    }
    out = {};
    var keys = Object.keys(value);
    for (i = 0; i < keys.length; i++) { out[keys[i]] = cloneValue(value[keys[i]]); }
    return out;
  }

  // Three-way merge of our local changes with a newer save from another tab.
  // Each side is compared with the shared baseline: unchanged side takes the
  // other side, settings objects merge recursively, and unresolved conflicts
  // prefer this tab's action. Word/history lists merge by record ID.
  function mergeValue(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (isPlainObject(local) && isPlainObject(remote)) { return mergePlain(base, local, remote); }
    return cloneValue(local);
  }

  function mergePlain(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (!isPlainObject(local) || !isPlainObject(remote)) { return cloneValue(local); }
    var b = isPlainObject(base) ? base : {};
    var keys = [], seen = {};
    function addKeys(obj) {
      Object.keys(obj).forEach(function (key) {
        if (!seen[key]) { seen[key] = true; keys.push(key); }
      });
    }
    addKeys(b);
    addKeys(local);
    addKeys(remote);
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var hasLocal = ownKey(local, key), hasRemote = ownKey(remote, key);
      var merged = mergeValue(ownKey(b, key) ? b[key] : undefined,
        hasLocal ? local[key] : undefined,
        hasRemote ? remote[key] : undefined);
      if (merged !== undefined) { out[key] = merged; }
    }
    return out;
  }

  function indexById(list) {
    var map = {};
    if (!Array.isArray(list)) { return map; }
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && item.id) { map[item.id] = item; }
    }
    return map;
  }

  function orderedIds(base, local, remote) {
    var order = [], seen = {};
    function add(list) {
      if (!Array.isArray(list)) { return; }
      for (var i = 0; i < list.length; i++) {
        var id = list[i] && list[i].id;
        if (id && !seen[id]) { seen[id] = true; order.push(id); }
      }
    }
    add(local);
    add(remote);
    add(base);
    return order;
  }

  function mergeWordList(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (!Array.isArray(local) || !Array.isArray(remote)) { return cloneValue(local); }
    var bMap = indexById(base), lMap = indexById(local), rMap = indexById(remote);
    var ids = orderedIds(base, local, remote), out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var hasBase = ownKey(bMap, id), hasLocal = ownKey(lMap, id), hasRemote = ownKey(rMap, id);
      var merged;
      if (!hasBase && hasLocal && hasRemote && !sameValue(lMap[id], rMap[id])) {
        merged = cloneValue(lMap[id]);
      } else {
        merged = mergeValue(hasBase ? bMap[id] : undefined,
          hasLocal ? lMap[id] : undefined, hasRemote ? rMap[id] : undefined);
      }
      if (merged !== undefined) { out.push(merged); }
    }
    return out;
  }

  function mergeQuizzes(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (!isPlainObject(local) || !isPlainObject(remote)) { return cloneValue(local); }
    var b = isPlainObject(base) ? base : {};
    var keys = [], seen = {};
    function addKeys(obj) {
      Object.keys(obj).forEach(function (key) {
        if (!seen[key]) { seen[key] = true; keys.push(key); }
      });
    }
    addKeys(b);
    addKeys(local);
    addKeys(remote);
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var hasLocal = ownKey(local, key), hasRemote = ownKey(remote, key);
      var lv = hasLocal ? local[key] : undefined;
      var rv = hasRemote ? remote[key] : undefined;
      var bv = ownKey(b, key) ? b[key] : undefined;
      var merged = (Array.isArray(lv) || lv === undefined) && (Array.isArray(rv) || rv === undefined)
        ? mergeWordList(bv, lv, rv) : mergeValue(bv, lv, rv);
      if (merged !== undefined) { out[key] = merged; }
    }
    return out;
  }

  function mergeHistory(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (!Array.isArray(local) || !Array.isArray(remote)) { return cloneValue(local); }
    var bMap = indexById(base), lMap = indexById(local), rMap = indexById(remote);
    var ids = orderedIds(base, local, remote), out = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var hasBase = ownKey(bMap, id), hasLocal = ownKey(lMap, id), hasRemote = ownKey(rMap, id);
      var merged;
      if (!hasBase && hasLocal && hasRemote && !sameValue(lMap[id], rMap[id])) {
        merged = cloneValue(lMap[id]);
      } else {
        merged = mergeValue(hasBase ? bMap[id] : undefined,
          hasLocal ? lMap[id] : undefined, hasRemote ? rMap[id] : undefined);
      }
      if (merged !== undefined) { out.push(merged); }
    }
    return out;
  }

  function mergeMissed(base, local, remote) {
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    if (!isPlainObject(local) || !isPlainObject(remote)) { return cloneValue(local); }
    var out = mergePlain(base, local, remote);
    var keys = Object.keys(out);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (!ownKey(local, key) || !ownKey(remote, key) ||
          !isPlainObject(local[key]) || !isPlainObject(remote[key]) ||
          !isPlainObject(out[key])) { continue; }
      var localCount = local[key].count, remoteCount = remote[key].count;
      if (typeof localCount !== 'number' || typeof remoteCount !== 'number') { continue; }
      var baseEntry = isPlainObject(base) && isPlainObject(base[key]) ? base[key] : {};
      var baseCount = typeof baseEntry.count === 'number' ? baseEntry.count : 0;
      if (localCount !== baseCount && remoteCount !== baseCount) {
        out[key].count = baseCount + Math.max(0, localCount - baseCount) + Math.max(0, remoteCount - baseCount);
      }
    }
    return out;
  }

  function mergeStates(base, local, remote) {
    if (!isPlainObject(local) || !isPlainObject(remote)) {
      return cloneValue(local);
    }
    if (base === null || base === undefined) { base = {}; }
    if (!isPlainObject(base)) { return cloneValue(local); }
    if (sameValue(local, base)) { return cloneValue(remote); }
    if (sameValue(remote, base)) { return cloneValue(local); }
    var keys = [], seen = {};
    function addKeys(obj) {
      Object.keys(obj).forEach(function (key) {
        if (!seen[key]) { seen[key] = true; keys.push(key); }
      });
    }
    addKeys(base);
    addKeys(local);
    addKeys(remote);
    var out = {};
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var hasLocal = ownKey(local, key), hasRemote = ownKey(remote, key);
      var lv = hasLocal ? local[key] : undefined;
      var rv = hasRemote ? remote[key] : undefined;
      var bv = ownKey(base, key) ? base[key] : undefined;
      var merged;
      if (key === 'quizzes') { merged = mergeQuizzes(bv, lv, rv); }
      else if (key === 'history') { merged = mergeHistory(bv, lv, rv); }
      else if (key === 'missed') { merged = mergeMissed(bv, lv, rv); }
      else { merged = mergeValue(bv, lv, rv); }
      if (merged !== undefined || hasLocal || hasRemote) { out[key] = merged; }
    }
    return out;
  }

  function quizOptionSnapshot(snapshotState) {
    return core.getQuizIds(snapshotState).map(function (id) {
      return id + '\t' + core.displayQuizLabel(id, snapshotState);
    });
  }

  function schedulePracticePreviewRefresh() {
    if (pausedPreviewTimer) { clearTimeout(pausedPreviewTimer); }
    pausedPreviewTimer = setTimeout(function () {
      pausedPreviewTimer = null;
      if (state && !session && currentView === 'practice') { renderPracticeIdleMessage(); }
    }, 220);
  }

  function syncUiAfterExternalChange(previousState) {
    if (!state || !state.settings) { return; }
    var previous = previousState || state;
    var prevSettings = previous.settings || {};
    var nextSettings = state.settings || {};
    applyTheme();
    var quizOptionsChanged = !sameValue(quizOptionSnapshot(previous), quizOptionSnapshot(state));
    if (quizOptionsChanged) {
      populateQuizSelects();
      populateSearchFilters('vocab');
      populateSearchFilters('archive');
    }
    var quizzesChanged = !sameValue(previous.quizzes, state.quizzes);
    var progressChanged = !sameValue(previous.history, state.history) ||
      !sameValue(previous.missed, state.missed);
    var settingsChanged = !sameValue(prevSettings, nextSettings);
    var pausedChanged = !sameValue(previous.pausedSession, state.pausedSession);
    if (quizzesChanged || quizOptionsChanged) {
      renderVocabulary();
      renderArchive();
      renderProgress();
    } else if (progressChanged) {
      renderProgress();
    }
    if (settingsChanged) { renderSettings(); }
    if (!session) {
      if (currentView === 'practice' && (pausedChanged || settingsChanged)) {
        schedulePracticePreviewRefresh();
      }
    } else {
      syncPracticeControls();
      updatePracticeStats();
    }
  }

  function onStorageSync(event) {
    if (!state || protectStoredData || !event) { return; }
    if (event.key === UI_PREF_KEY) {
      loadUiPrefs();
      applyTextScale();
      return;
    }
    if (event.key === RECOVERY_KEY) {
      if (currentView === 'settings') { renderRecovery(); }
      return;
    }
    if (event.key !== STORAGE_KEY || event.newValue === null) { return; }
    if (unsaved || event.newValue === lastStoredRaw) { return; }
    var remote = parseStoredState(event.newValue);
    if (!remote) { return; }
    var previous = state;
    state = remote;
    lastStoredRaw = event.newValue;
    syncUiAfterExternalChange(previous);
  }

  function saveState() {
    if (protectStoredData) { return; }
    try {
      var store = studyStorage();
      var currentRaw = store.getItem(STORAGE_KEY);
      var previousState = null;
      if (currentRaw !== null && currentRaw !== lastStoredRaw) {
        var remote = parseStoredState(currentRaw);
        if (!remote) {
          unsaved = true;
          showStorageWarning('Not saved. Another tab changed saved data and it could not be read. Export a JSON backup before reloading.');
          updateLocalStatus();
          return;
        }
        var base = lastStoredRaw === null ? null : parseStoredState(lastStoredRaw);
        previousState = cloneValue(state);
        state = mergeStates(base, state, remote);
      }
      var serialized = JSON.stringify(state);
      store.setItem(STORAGE_KEY, serialized);
      lastStoredRaw = serialized;
      unsaved = false;
      showStorageWarning('');
      if (previousState) {
        (function (before) {
          setTimeout(function () {
            if (state) { syncUiAfterExternalChange(before); }
          }, 0);
        }(previousState));
      }
    } catch (e) {
      unsaved = true;
      showStorageWarning('Not saved. Export JSON now or retry in Settings → Install & offline before leaving. (' + (e && e.message ? e.message : 'storage error') + ')');
    }
    updateLocalStatus();
  }

  // ---------- Toasts / messages ----------
  function toast(msg, type) {
    var root = $('toast-root');
    if (!root) { return; }
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) { el.parentNode.removeChild(el); }
    }, 4200);
  }

  function setPracticeMessage(msg, cls) {
    var el = $('practice-message');
    if (!el) { return; }
    el.textContent = msg || '';
    el.className = 'practice-message' + (cls ? ' ' + cls : '');
  }

  function setImportMsg(targetId, msg, cls) {
    var el = $(targetId || 'archive-msg');
    if (!el) { return; }
    el.textContent = msg || '';
    el.className = 'inline-msg' + (cls ? ' ' + cls : '');
  }

  function setSettingsMsg(msg, cls) {
    setImportMsg('settings-msg', msg, cls);
  }

  function setSettingsPracticeMsg(msg, cls) {
    setImportMsg('settings-practice-msg', msg, cls);
  }

  // ---------- Clock ----------
  function updateClock() {
    var timeEl = $('clock-time');
    var dateEl = $('clock-date');
    if (!timeEl || !dateEl) { return; }
    var d = new Date();
    timeEl.textContent = core.formatClock12(d);
    dateEl.textContent = WEEKDAYS[d.getDay()] + ' · ' + core.formatDate(d);
  }

  // ---------- Theme / Appearance ----------
  function getSystemPrefersDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  function currentThemePreference() {
    var pref = state && state.settings ? state.settings.theme : 'system';
    return core.THEMES.indexOf(pref) >= 0 ? pref : 'system';
  }

  function themeDisplayName(name) {
    if (name === 'dark') { return 'Dark'; }
    if (name === 'sepia') { return 'Sepia'; }
    if (name === 'light') { return 'Light'; }
    if (name === 'system') { return 'System Default'; }
    return String(name || '');
  }

  function updateThemeStatus(pref, resolved) {
    var el = $('theme-status');
    if (!el) { return; }
    if (pref === 'system') {
      el.textContent = 'Following your device (' + resolved + ').';
    } else {
      el.textContent = 'Active theme: ' + themeDisplayName(resolved);
    }
  }

  function applyTheme() {
    var pref = currentThemePreference();
    var resolved = core.resolveTheme(pref, getSystemPrefersDark());
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-preference', pref);
    var toggle = $('toggle-theme');
    toggle.title = 'Switch to ' + (resolved === 'dark' ? 'light' : 'dark') + ' theme';
    toggle.setAttribute('aria-label', toggle.title);
    var meta = $('meta-theme-color');
    if (meta) { meta.setAttribute('content', THEME_COLORS[resolved] || '#ffffff'); }
    updateThemeStatus(pref, resolved);
    return resolved;
  }

  // ---------- Device UI preferences (text size) ----------
  function loadUiPrefs() {
    try {
      var raw = studyStorage().getItem(UI_PREF_KEY);
      if (!raw) { return; }
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.textScale === 'number') {
        var step = Math.round(parsed.textScale);
        if (step >= 0 && step < TEXT_SCALES.length) { uiPrefs.textScale = step; }
      }
    } catch (e) { /* first run or storage blocked */ }
  }

  function saveUiPrefs() {
    try { studyStorage().setItem(UI_PREF_KEY, JSON.stringify(uiPrefs)); uiUnsaved = false; }
    catch (e) { uiUnsaved = true; }
    updateLocalStatus();
  }

  function applyTextScale() {
    var step = Math.max(0, Math.min(TEXT_SCALES.length - 1, Math.round(uiPrefs.textScale || 0)));
    uiPrefs.textScale = step;
    var scale = TEXT_SCALES[step];
    document.documentElement.style.setProperty('--font-scale', String(scale));
    document.documentElement.setAttribute('data-text-scale', String(step));
    var status = $('text-size-status');
    if (status) {
      status.textContent = step === 1 ? 'Default (100%)' : (Math.round(scale * 100) + '% text size');
    }
    var smaller = $('btn-text-smaller');
    var reset = $('btn-text-reset');
    var larger = $('btn-text-larger');
    if (smaller) { smaller.disabled = step <= 0; smaller.classList.toggle('active', false); }
    if (reset) { reset.classList.toggle('active', step === 1); }
    if (larger) { larger.disabled = step >= TEXT_SCALES.length - 1; }
  }

  function setTextScale(step) {
    uiPrefs.textScale = Math.max(0, Math.min(TEXT_SCALES.length - 1, step));
    saveUiPrefs();
    applyTextScale();
  }

  function changeTextScale(delta) {
    setTextScale((uiPrefs.textScale || 0) + delta);
  }

  // ---------- Keep the screen awake during an active session ----------
  function requestWakeLock() {
    try {
      if (!navigator.wakeLock || !navigator.wakeLock.request || wakeLock) { return; }
      if (document.visibilityState && document.visibilityState !== 'visible') { return; }
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
        if (lock && lock.addEventListener) {
          lock.addEventListener('release', function () { if (wakeLock === lock) { wakeLock = null; } });
        }
      }).catch(function () { /* not supported or denied */ });
    } catch (e) { /* ignore */ }
  }

  function releaseWakeLock() {
    try {
      if (wakeLock && wakeLock.release) { wakeLock.release(); }
    } catch (e) { /* ignore */ }
    wakeLock = null;
  }

  function setThemePreference(pref) {
    if (core.THEMES.indexOf(pref) < 0) { pref = 'system'; }
    state.settings.theme = pref;
    saveState();
    applyTheme();
    renderSettings();
    renderProgress();
    toast(pref === 'system' ? 'Theme set to System Default. Saved for next session.' : 'Theme set to ' + themeDisplayName(pref) + '. Saved for next session.');
  }

  function bindSystemThemeWatcher() {
    if (!window.matchMedia) { return; }
    try {
      systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
      var onChange = function () {
        if (currentThemePreference() !== 'system') { return; }
        applyTheme();
        if (state) { renderProgress(); }
      };
      if (systemThemeQuery.addEventListener) { systemThemeQuery.addEventListener('change', onChange); }
      else if (systemThemeQuery.addListener) { systemThemeQuery.addListener(onChange); }
    } catch (e) {
      systemThemeQuery = null;
    }
  }

  function renderSettings() {
    if (!state || !state.settings) { return; }
    $('settings-show-parts').checked = state.settings.showPartsOfSpeech;
    var pref = currentThemePreference();
    var labels = document.querySelectorAll('.theme-option');
    var i;
    for (i = 0; i < labels.length; i++) {
      var radio = labels[i].querySelector('input[type="radio"]');
      var isSelected = !!(radio && radio.value === pref);
      if (radio) { radio.checked = isSelected; }
      labels[i].classList.toggle('selected', isSelected);
    }
    updateThemeStatus(pref, core.resolveTheme(pref, getSystemPrefersDark()));
    var quizSel = $('settings-quiz-select');
    if (quizSel) { quizSel.value = state.settings.currentQuiz; }
    var modeSel = $('settings-mode-select');
    if (modeSel) { modeSel.value = state.settings.mode; }
    updateInstallUi();
  }

  // ---------- Quiz selects ----------
  function populateQuizSelects() {
    var ids = core.getQuizIds(state);
    var fields = ['practice-quiz-select', 'vocab-quiz-select', 'entry-category', 'settings-quiz-select'];
    var previous = {};
    var i, el;
    for (i = 0; i < fields.length; i++) {
      el = $(fields[i]);
      if (el) { previous[fields[i]] = el.value; }
    }
    var html = '';
    for (i = 0; i < ids.length; i++) {
      html += '<option value="' + esc(ids[i]) + '">' + esc(displayQuizLabel(ids[i])) + '</option>';
    }
    $('practice-quiz-select').innerHTML = html;
    $('vocab-quiz-select').innerHTML = html;
    $('entry-category').innerHTML = html;
    if ($('settings-quiz-select')) { $('settings-quiz-select').innerHTML = html; }
    var fallback = ids.indexOf(state.settings.currentQuiz) >= 0 ? state.settings.currentQuiz : ids[0];
    for (i = 0; i < fields.length; i++) {
      el = $(fields[i]);
      if (!el) { continue; }
      var old = previous[fields[i]];
      el.value = old && ids.indexOf(old) >= 0 ? old : fallback;
    }
  }

  function syncQuizSelects(quizId) {
    var valid = false;
    var ids = core.getQuizIds(state);
    var i;
    for (i = 0; i < ids.length; i++) { if (ids[i] === quizId) { valid = true; break; } }
    if (!valid) { quizId = 'QZ1'; }
    var p = $('practice-quiz-select');
    var v = $('vocab-quiz-select');
    if (p) { p.value = quizId; }
    if (v) { v.value = quizId; }
    $("entry-category").value = quizId;
  }

  // ---------- Practice engine ----------
  function itemCount(mode, n) {
    return n + ' ' + (mode === 'story' ? (n === 1 ? 'story' : 'stories') : (n === 1 ? 'word' : 'words'));
  }

  function buildQuizQueue(quizId, mode) {
    if (mode === 'story') {
      return core.getStory(quizId) ? [{ quizId: quizId, wordId: core.STORY_WORD_ID }] : [];
    }
    var quiz = state.quizzes[quizId] || [];
    var q = [];
    var i;
    for (i = 0; i < quiz.length; i++) {
      if (quiz[i].status === 'active') {
        q.push({ quizId: quizId, wordId: quiz[i].id });
      }
    }
    return q;
  }

  function currentQueueEntry() {
    if (!session || session.completed) { return null; }
    return session.queue[session.index] || null;
  }

  function getQueueItem(entry) {
    if (!entry) { return null; }
    if (entry.wordId === core.STORY_WORD_ID) {
      var story = core.getStoryPrompt(entry.quizId);
      return story && { quizId: entry.quizId, item: story };
    }
    var quiz = state.quizzes[entry.quizId] || [];
    var idx = core.findWordIndexById(quiz, entry.wordId);
    if (idx < 0) { return null; }
    return { quizId: entry.quizId, item: quiz[idx], index: idx };
  }

  function setConfigLocked(locked) {
    var ids = ['practice-quiz-select', 'practice-mode-select', 'btn-practice-start', 'btn-practice-review'];
    var i, el;
    for (i = 0; i < ids.length; i++) {
      el = $(ids[i]);
      if (el) { el.disabled = !!locked; }
    }
  }

  function isPausedSession() {
    return !!(state && state.pausedSession && !session);
  }

  function getActiveElapsedMs(sess, now) {
    if (!sess) { return 0; }
    now = now || new Date().getTime();
    var elapsed = sess.elapsedMs || 0;
    if (sess.startedAt) { elapsed += Math.max(0, now - sess.startedAt); }
    return elapsed;
  }

  function serializeSession(sess) {
    if (!sess) { return null; }
    return {
      queue: sess.queue.map(function (e) { return { quizId: e.quizId, wordId: e.wordId }; }),
      index: sess.index,
      quizId: sess.quizId,
      mode: sess.mode,
      label: sess.label,
      stats: { typed: sess.stats.typed || 0, correct: sess.stats.correct || 0, errors: sess.stats.errors || 0 },
      itemsDone: sess.itemsDone || 0,
      elapsedMs: getActiveElapsedMs(sess),
      itemPrevInput: sess.itemPrevInput || '',
      storySentences: sess.storySentences !== false,
      itemHadMistake: !!sess.itemHadMistake,
      itemMistakeRecorded: !!sess.itemMistakeRecorded,
      mistakes: (sess.mistakes || []).map(function (e) { return { quizId: e.quizId, wordId: e.wordId }; }),
      allowArchived: !!sess.allowArchived,
      preserveMissed: !!sess.preserveMissed
    };
  }

  function sessionFromPaused(p) {
    if (!p) { return null; }
    return {
      queue: p.queue.map(function (e) { return { quizId: e.quizId, wordId: e.wordId }; }),
      index: p.index,
      quizId: p.quizId,
      mode: p.mode,
      label: p.label,
      stats: { typed: p.stats.typed || 0, correct: p.stats.correct || 0, errors: p.stats.errors || 0 },
      itemsDone: p.itemsDone || 0,
      startedAt: null,
      elapsedMs: p.elapsedMs || 0,
      itemPrevInput: p.itemPrevInput || '',
      storySentences: p.storySentences,
      itemHadMistake: !!p.itemHadMistake,
      itemMistakeRecorded: !!p.itemMistakeRecorded,
      completed: false,
      recorded: false,
      durationMs: 0,
      mistakes: (p.mistakes || []).map(function (e) { return { quizId: e.quizId, wordId: e.wordId }; }),
      allowArchived: !!p.allowArchived,
      preserveMissed: !!p.preserveMissed
    };
  }

  // Save the live session as a resumable snapshot (used continuously as an
  // automatic backup and when moving to another view). state.pausedSession is
  // the single persisted representation; live runtime state stays in session.
  function persistLiveSnapshot() {
    if (!state || !session || session.completed) { return; }
    state.pausedSession = serializeSession(session);
    saveState();
  }

  function applySessionControls(sess) {
    // A paused session locks Practice only. Vocabulary can browse another quiz.
    var id = sess && sess.quizId;
    $('practice-quiz-select').value = state.quizzes[id] ? id : state.settings.currentQuiz;
    $('practice-mode-select').value = sess ? sess.mode : state.settings.mode;
  }

  function syncPracticeControls() {
    var live = !!(session && !session.completed);
    var paused = isPausedSession();
    var locked = live || paused;
    setConfigLocked(locked);
    if (!locked && $('practice-mode-select').value === 'story' && !core.getStory($('practice-quiz-select').value)) {
      $('btn-practice-start').disabled = true;
    }
    var pauseBtn = $('btn-practice-pause');
    if (pauseBtn) { pauseBtn.disabled = !live; }
    var banner = $('practice-paused-banner');
    if (banner) { banner.classList.toggle('hidden', !paused); }
    var card = document.querySelector('.practice-card');
    if (card) {
      card.classList.toggle('session-live', live);
      card.classList.toggle('story-live', live && session.mode === 'story');
    }
    var retryBox = $('practice-summary-actions');
    if (retryBox) {
      var showRetry = !!(session && session.completed && session.mistakes && session.mistakes.length > 0);
      retryBox.classList.toggle('hidden', !showRetry);
      var retryBtn = $('btn-retry-session-mistakes');
      if (retryBtn && showRetry) {
        retryBtn.textContent = 'Retry This Session\u2019s Mistakes (' + session.mistakes.length + ')';
      }
    }
  }

  function renderPausedPreview() {
    var p = state.pausedSession;
    if (!p) { return; }
    applySessionControls(p);
    var remaining = p.queue.length - p.index;
    var total = p.itemsDone + remaining;
    var current = p.queue[p.index] || p.queue[p.queue.length - 1];
    var wordText = '';
    if (p.mode === 'story') {
      wordText = core.getStory(current.quizId).title;
    } else if (current) {
      var quiz = state.quizzes[current.quizId] || [];
      var idx = core.findWordIndexById(quiz, current.wordId);
      if (idx >= 0) { wordText = quiz[idx].id; }
    }
    $('practice-label').textContent = 'Paused session';
    var promptEl = $('prompt-text');
    promptEl.classList.remove('clue');
    promptEl.textContent = 'Paused at ' + (wordText || 'the current word') + '. Resume to continue ' + modeLabel(p.mode) + ' with your saved progress.';
    var input = $('practice-input');
    input.value = '';
    input.disabled = true;
    input.placeholder = 'Session paused — press Resume session to continue.';
    $('practice-enter-hint').classList.add('hidden');
    $('practice-queue-info').textContent = 'Paused · ' + p.label + ' · ' + itemCount(p.mode, total);
    $('practice-item-info').textContent = (wordText ? wordText + ' \u00b7 ' : '') + 'Item ' + (p.itemsDone + 1) + ' of ' + total + ' \u00b7 paused';
    $('stat-accuracy').textContent = core.accuracyFromStats(p.stats) + '%';
    $('stat-wpm').textContent = p.elapsedMs > 0 ? core.computeWpm(p.stats.typed, p.elapsedMs) : 0;
    $('stat-session').textContent = itemCount(p.mode, p.itemsDone);
    updatePracticeProgress(p.itemsDone, total);
    $('practice-paused-info').textContent = p.label + ' \u00b7 ' + p.itemsDone + ' of ' + total + ' done \u00b7 ' + remaining + ' remaining \u00b7 ' + modeLabel(p.mode);
    setPracticeMessage('Session paused and saved automatically. Resume whenever you are ready — paused time does not count toward WPM.', '');
    syncPracticeControls();
  }

  function renderPracticeIdleMessage() {
    if (session && !session.completed) { return; }
    if (isPausedSession()) {
      renderPausedPreview();
      return;
    }
    applySessionControls(null);
    var quizId = $('practice-quiz-select').value || state.settings.currentQuiz;
    var mode = $('practice-mode-select').value || state.settings.mode;
    var active = buildQuizQueue(quizId, mode).length;
    $('practice-label').textContent = displayQuizLabel(quizId) + ' · ' + modeLabel(mode);
    var promptEl = $('prompt-text');
    promptEl.classList.remove('clue');
    promptEl.textContent = active + ' active word' + (active === 1 ? '' : 's') + '. ' +
      (mode === 'recall' ? 'Type the word that matches each clue and press Enter.' :
      'Match each prompt exactly to advance to the next word.');
    if (mode === 'story') {
      promptEl.textContent = active ? core.getStory(quizId).title + ' · Type the complete story, including punctuation. Bold words are the quiz vocabulary.' :
        'Story is available for Quick Quizzes 1–86. Choose a book quiz or another practice mode.';
    }
    var input = $('practice-input');
    input.value = '';
    input.disabled = true;
    input.placeholder = 'Choose a quiz and press Start quiz to begin.';
    $('practice-enter-hint').classList.add('hidden');
    $('practice-queue-info').textContent = 'No active session';
    $('practice-item-info').textContent = '';
    $('practice-paused-info').textContent = '';
    $('stat-accuracy').textContent = '100%';
    $('stat-wpm').textContent = '0';
    $('stat-session').textContent = itemCount(mode, 0);
    updatePracticeProgress(0, 0);
    setPracticeMessage('');
    syncPracticeControls();
  }

  function updatePracticeProgress(done, total) {
    var fill = $('practice-progress-fill');
    if (!fill) { return; }
    var pct = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
    fill.style.width = pct + '%';
  }

  function finalizeSession(optionalNow) {
    if (!session || session.recorded || session.itemsDone === 0) { return; }
    var now = optionalNow || new Date().getTime();
    var elapsed = getActiveElapsedMs(session, now);
    var duration = Math.max(1000, elapsed);
    session.durationMs = duration;
    var words = session.mode === 'story' ? core.getStoryTypingTarget(session.quizId).split(/\s+/).length : session.itemsDone;
    core.recordSession(state, session.quizId, session.mode, words, session.stats, duration);
    session.recorded = true;
    state.pausedSession = null;
    saveState();
    renderProgress();
  }

  function beginSession(queue, quizId, mode, label, options) {
    if (!queue || !queue.length) {
      setPracticeMessage('No active words available for this practice.', 'error');
      return;
    }
    finalizeSession();
    options = options || {};
    // Single-word, missed and archive actions always have word queues.
    if (mode === 'story' && queue[0].wordId !== core.STORY_WORD_ID) { mode = 'word-sentence'; }
    session = {
      queue: queue,
      index: 0,
      quizId: quizId,
      mode: mode,
      label: label,
      stats: { typed: 0, correct: 0, errors: 0 },
      itemsDone: 0,
      startedAt: null,
      elapsedMs: 0,
      itemPrevInput: '',
      itemHadMistake: false,
      itemMistakeRecorded: false,
      completed: false,
      recorded: false,
      durationMs: 0,
      mistakes: [],
      allowArchived: !!options.allowArchived,
      preserveMissed: !!options.preserveMissed
    };
    state.pausedSession = null;
    applySessionControls(session);
    var input = $('practice-input');
    input.disabled = false;
    input.value = '';
    $('practice-enter-hint').classList.add('hidden');
    syncPracticeControls();
    $('practice-queue-info').textContent = label + ' · ' + itemCount(mode, queue.length);
    setPracticeMessage('');
    renderCurrentPrompt();
    updatePracticeStats();
    persistLiveSnapshot();
    requestWakeLock();
    input.focus();
  }

  function pauseCurrentSession(silent) {
    if (!session || session.completed) { return; }
    releaseWakeLock();
    var now = new Date().getTime();
    if (session.startedAt) {
      session.elapsedMs = (session.elapsedMs || 0) + Math.max(0, now - session.startedAt);
      session.startedAt = null;
    }
    state.pausedSession = serializeSession(session);
    session = null;
    saveState();
    if (!silent) {
      setPracticeMessage('Session paused and saved. Resume whenever you are ready.', '');
    }
    renderPracticeIdleMessage();
    if (!silent) {
      toast('Session paused and saved. Press Resume session to continue.', 'success');
    }
  }

  // The queue may have lost an already completed word during a pause.
  function sessionTotal() {
    return session.itemsDone + session.queue.length - session.index;
  }

  function resumePausedSession() {
    if (!state.pausedSession || session) { return; }
    var restored = sessionFromPaused(state.pausedSession);
    if (!restored) {
      state.pausedSession = null;
      saveState();
      renderPracticeIdleMessage();
      return;
    }
    session = restored;
    state.pausedSession = null;
    saveState();
    applySessionControls(session);
    var input = $('practice-input');
    input.disabled = false;
    setPracticeMessage('Session resumed — paused time was excluded from WPM.');
    syncPracticeControls();
    renderCurrentPrompt(true);
    updatePracticeStats();
    $('practice-queue-info').textContent = session.label + ' · ' + itemCount(session.mode, sessionTotal()) + ' (resumed)';
    persistLiveSnapshot();
    requestWakeLock();
    input.focus();
  }

  function discardPausedSession() {
    if (!state.pausedSession || session) { return; }
    state.pausedSession = null;
    saveState();
    renderPracticeIdleMessage();
    toast('Paused session discarded.', '');
  }

  function startQuizPractice() {
    var quizId = $('practice-quiz-select').value;
    var mode = $('practice-mode-select').value;
    state.settings.currentQuiz = quizId;
    state.settings.mode = mode;
    saveState();
    renderVocabulary();
    var queue = buildQuizQueue(quizId, mode);
    session = null;
    if (!queue.length) {
      renderPracticeIdleMessage();
      if (mode === 'story') { return; }
      if (quizId === core.OTHER_QUIZ) {
        setPracticeMessage('No active words in Other words yet. Legacy unassigned words appear here after import.', 'error');
      } else {
        setPracticeMessage('No active words in ' + displayQuizLabel(quizId) + ' yet. Choose another quiz, restore a mastered word, or add a word in Settings.', 'error');
      }
      return;
    }
    beginSession(queue, quizId, mode, displayQuizLabel(quizId));
  }

  function hasUnfinishedPractice() {
    if (!isPausedSession()) { return false; }
    toast('Resume or discard your paused session in Practice before starting another session.', 'error');
    return true;
  }

  function startSinglePractice(quizId, wordId) {
    if (hasUnfinishedPractice()) { return; }
    var quiz = state.quizzes[quizId] || [];
    var idx = core.findWordIndexById(quiz, wordId);
    if (idx < 0) { return; }
    if (quiz[idx].status !== 'active') {
      toast('Restore this word before practising it.', 'error');
      return;
    }
    showView('practice');
    var mode = $('practice-mode-select').value || state.settings.mode;
    state.settings.currentQuiz = quizId;
    state.settings.mode = mode;
    saveState();
    syncQuizSelects(quizId);
    beginSession([{ quizId: quizId, wordId: wordId }], quizId, mode, 'Single word: ' + quiz[idx].word);
  }

  function startMissedPractice() {
    var queue = [];
    var ids = core.getQuizIds(state);
    var i, j, quiz, item;
    for (i = 0; i < ids.length; i++) {
      quiz = state.quizzes[ids[i]] || [];
      for (j = 0; j < quiz.length; j++) {
        item = quiz[j];
        if (item.status === 'active' && state.missed[item.id] && state.missed[item.id].count > 0) {
          queue.push({ quizId: ids[i], wordId: item.id });
        }
      }
    }
    showView('practice');
    if (!queue.length) {
      session = null;
      renderPracticeIdleMessage();
      setPracticeMessage('No missed words to review yet. Typos made during practice are collected here until you type that word cleanly.', 'error');
      return;
    }
    var mode = $('practice-mode-select').value || state.settings.mode;
    state.settings.mode = mode;
    saveState();
    beginSession(queue, 'MISSED', mode, 'Review missed');
  }

  // Retry only the unique words missed during the just-finished session,
  // using the same practice mode. This list is independent of Review missed.
  function startRetryMistakes() {
    if (!session || !session.completed || !session.mistakes || !session.mistakes.length) { return; }
    var mode = session.mode;
    if (mode === 'story') {
      beginSession(buildQuizQueue(session.quizId, mode), session.quizId, mode, 'Retry · ' + displayQuizLabel(session.quizId));
      return;
    }
    var seen = {};
    var queue = [];
    var i, ref, quiz, idx, key;
    for (i = 0; i < session.mistakes.length; i++) {
      ref = session.mistakes[i];
      key = ref.quizId + '::' + ref.wordId;
      if (seen[key]) { continue; }
      seen[key] = true;
      quiz = state.quizzes[ref.quizId] || [];
      idx = core.findWordIndexById(quiz, ref.wordId);
      if (idx >= 0 && (quiz[idx].status === 'archived') === session.allowArchived) {
        queue.push({ quizId: ref.quizId, wordId: ref.wordId });
      }
    }
    if (!queue.length) {
      setPracticeMessage('None of this session\u2019s missed words are still available in this practice list.', 'error');
      return;
    }
    beginSession(queue, 'MISTAKES', mode, 'Retry this session\u2019s mistakes', { preserveMissed: true, allowArchived: session.allowArchived });
  }

  // Practise archived words without restoring them. Nothing in the archive or
  // mastery data is modified; only ordinary practice history/stats are updated.
  function startMasteredPractice(quizId) {
    if (hasUnfinishedPractice()) { return; }
    var filter = quizId || 'ALL';
    var queue = core.getMasteredPracticeQueue(state, filter);
    if (!queue.length) {
      setArchivePracticeMsg('No mastered words to practise yet. Archive a word first with 3 clean mastery passes.', 'error');
      return;
    }
    var mode = $('practice-mode-select').value || state.settings.mode;
    var label = 'Mastered practice \u2014 ' + (filter === 'ALL' ? 'all archived words' : displayQuizLabel(filter));
    state.settings.mode = mode;
    saveState();
    showView('practice');
    beginSession(queue, 'MASTERED', mode, label, { allowArchived: true });
    setPracticeMessage('Practising mastered words without restoring them. Archive status, mastery passes, quiz assignments, and IDs stay unchanged.', '');
    setArchivePracticeMsg('', '');
  }

  function setArchivePracticeMsg(msg, cls) {
    setImportMsg('archive-practise-msg', msg, cls);
  }

  function renderCharsInto(el, target, typed, ranges, previous) {
    // Keep story formatting and untouched character nodes during live edits.
    var spans = el.storySpans;
    if (ranges && typeof previous === 'string' && spans && spans.length === target.length &&
        el.contains(spans[0]) && previous.length <= target.length && typed.length <= target.length) {
      var end = Math.min(target.length - 1, Math.max(previous.length, typed.length));
      var start = 0;
      while (start < end && start < previous.length && previous[start] === typed[start]) start++;
      for (var j = start; j <= end; j++) {
        spans[j].className = 'prompt-char ' + (j < typed.length ?
          (typed[j] === target[j] ? 'correct' : 'wrong') : j === typed.length ? 'next' : 'pending');
      }
      centerStoryCursor(el);
      return;
    }
    var html = '';
    var range = 0;
    var i, ch, cls;
    for (i = 0; i < target.length; i++) {
      ch = target.charAt(i);
      cls = 'prompt-char';
      if (i < typed.length) {
        cls += typed.charAt(i) === ch ? ' correct' : ' wrong';
      } else if (i === typed.length) {
        cls += ' next';
      } else {
        cls += ' pending';
      }
      if (ranges && ranges[range] && i === ranges[range].start) { html += '<strong>'; }
      html += '<span class="' + cls + '">' + esc(ch) + '</span>';
      if (ranges && ranges[range] && i + 1 === ranges[range].end) { html += '</strong>'; range++; }
    }
    // Extra characters past the end of the target are mistakes; show them so the
    // typist can see why the prompt has not advanced yet.
    for (i = target.length; i < typed.length; i++) {
      html += '<span class="prompt-char wrong extra">' + esc(typed.charAt(i)) + '</span>';
    }
    el.innerHTML = html;
    el.storySpans = ranges ? el.querySelectorAll('.prompt-char') : null;
    if (ranges) centerStoryCursor(el);
  }

  function centerStoryCursor(el) {
    if (el.scrollHeight > el.clientHeight) {
      var cursor = el.querySelector('.next') || el.lastElementChild;
      el.scrollTop = cursor.offsetTop - el.clientHeight / 2;
    }
  }

  function renderCurrentPrompt(restoreInput) {
    var entry = currentQueueEntry();
    if (!entry) { return; }
    var qi = getQueueItem(entry);
    var unavailable = !qi || (session.mode !== 'story' && qi.item.status !== 'active' && !session.allowArchived);
    if (unavailable) {
      session.index++;
      session.itemPrevInput = '';
      session.itemHadMistake = false;
      session.itemMistakeRecorded = false;
      if (session.index >= session.queue.length) { finishSession(); }
      else { renderCurrentPrompt(false); }
      return;
    }
    var item = qi.item;
    var mode = session.mode;
    var target = core.getTypingTarget(item, mode, session.storySentences);
    if (mode === 'story') {
      $('practice-item-info').textContent = entry.quizId + ' · Story 1 of 1';
      $('practice-label').textContent = 'Story · ' + item.title;
    } else {
      $('practice-item-info').textContent = item.id + ' · Item ' + (session.itemsDone + 1) + ' of ' + sessionTotal();
      $('practice-label').textContent = modeLabel(mode) + (mode === 'recall' ? ' — guess the word from this clue' : ' — type this text');
    }
    var promptEl = $('prompt-text');
    var input = $('practice-input');
    var savedInput = restoreInput ? (session.itemPrevInput || '') : '';
    input.value = savedInput;
    input.disabled = false;
    if (mode === 'recall') {
      promptEl.classList.add('clue');
      promptEl.textContent = core.getDisplayText(item, mode);
      $('practice-enter-hint').classList.remove('hidden');
      input.placeholder = 'Type the word, then press Enter';
    } else {
      promptEl.classList.remove('clue');
      renderCharsInto(promptEl, target, savedInput, item.boldRanges);
      $('practice-enter-hint').classList.add('hidden');
      input.placeholder = 'Type the prompt exactly — no Enter needed';
    }
    if (!restoreInput) { input.focus(); }
  }

  function addSessionMistake(item) {
    if (!session) { return; }
    var entry = currentQueueEntry();
    if (!entry) { return; }
    session.mistakes = session.mistakes || [];
    var key = entry.quizId + '::' + entry.wordId;
    var i;
    for (i = 0; i < session.mistakes.length; i++) {
      if (session.mistakes[i].quizId + '::' + session.mistakes[i].wordId === key) { return; }
    }
    session.mistakes.push({ quizId: entry.quizId, wordId: entry.wordId });
  }

  function recordMistake(item) {
    addSessionMistake(item);
    if (session.mode === 'story' || session.preserveMissed || session.allowArchived) {
      // Retries and archived words stay separate from the active Review missed queue.
      session.itemMistakeRecorded = true;
      session.itemHadMistake = true;
      return;
    }
    if (!session.itemMistakeRecorded) {
      session.itemMistakeRecorded = true;
      if (!state.missed[item.id]) {
        var entry = currentQueueEntry();
        state.missed[item.id] = { quizId: entry ? entry.quizId : session.quizId, wordId: item.id, word: item.word, count: 0 };
      }
      state.missed[item.id].count += 1;
      saveState();
    }
    session.itemHadMistake = true;
  }

  function handlePracticeInput() {
    if (!session || session.completed || session.paused) { return; }
    var entry = currentQueueEntry();
    if (!entry) { return; }
    var qi = getQueueItem(entry);
    if (!qi) { return; }
    var item = qi.item;
    var target = core.getTypingTarget(item, session.mode, session.storySentences);
    var input = $('practice-input');
    var value = input.value;
    var now = new Date().getTime();
    if (!session.startedAt) { session.startedAt = now; }
    if (session.mode === 'recall') {
      // Recall is judged on Enter: each submitted attempt counts as one word typed
      // (all characters correct only when the recalled word matches). This keeps
      // case-insensitive recall fair while still penalising wrong attempts.
      session.itemPrevInput = value;
      updatePracticeStats();
      persistLiveSnapshot();
      return;
    }
    var previous = session.itemPrevInput;
    var info = core.applyTypingInput(session.stats, previous, value, target);
    session.itemPrevInput = value;
    if (info.hadMistake) { recordMistake(item); }
    renderCharsInto($('prompt-text'), target, value, item.boldRanges, previous);
    updatePracticeStats();
    if (value === target) {
      completeCurrentItem();
    } else {
      persistLiveSnapshot();
    }
  }

  function clearMissedIfClean(item) {
    if (session && session.preserveMissed) { return; }
    if (!session.itemHadMistake && state.missed[item.id]) {
      delete state.missed[item.id];
      saveState();
    }
  }

  function completeCurrentItem() {
    var entry = currentQueueEntry();
    if (!entry) { return; }
    var qi = getQueueItem(entry);
    if (!qi) { return; }
    if (qi.item.status === 'active') { clearMissedIfClean(qi.item); }
    session.itemsDone++;
    session.storySentences = true;
    session.index++;
    session.itemPrevInput = '';
    session.itemHadMistake = false;
    session.itemMistakeRecorded = false;
    var input = $('practice-input');
    input.value = '';
    if (session.index >= session.queue.length) {
      finishSession();
    } else {
      renderCurrentPrompt();
      updatePracticeStats();
      persistLiveSnapshot();
    }
  }

  function finishSession() {
    if (!session) { return; }
    finalizeSession();
    releaseWakeLock();
    session.completed = true;
    state.pausedSession = null;
    saveState();
    var input = $('practice-input');
    input.value = '';
    input.disabled = true;
    var acc = core.accuracyFromStats(session.stats);
    var wpm = core.computeWpm(session.stats.typed, session.durationMs || 1000);
    applySessionControls(null);
    var completed = itemCount(session.mode, session.itemsDone);
    $('practice-label').textContent = 'Session summary';
    var promptEl = $('prompt-text');
    promptEl.classList.remove('clue');
    promptEl.textContent = 'Done! ' + session.itemsDone + ' of ' + itemCount(session.mode, sessionTotal()) + ' completed. Your stats and calendar have been updated.';
    $('practice-enter-hint').classList.add('hidden');
    $('practice-item-info').textContent = 'Completed · ' + session.label;
    $('practice-queue-info').textContent = session.label + ' · complete';
    var summaryExtra = '';
    if (session.mistakes && session.mistakes.length) {
      summaryExtra = ' Missed this session: ' + session.mistakes.length + ' word' + (session.mistakes.length === 1 ? '' : 's') + ' — use Retry This Session\u2019s Mistakes to practise only those words in ' + modeLabel(session.mode) + '.';
    }
    if (session.mode === 'story' && summaryExtra) { summaryExtra = ' You can retry the full story to practise the corrections.'; }
    setPracticeMessage('Session complete — ' + completed + ' typed · Accuracy ' + acc + '% · WPM ' + wpm + '. Saved to Progress.' + summaryExtra, 'success');
    syncPracticeControls();
    input.placeholder = session.mistakes && session.mistakes.length ? 'Session complete — retry this session\u2019s mistakes or press Start quiz.' : 'Session complete — press Start quiz to practise again.';
    updatePracticeStats();
    renderProgress();
  }

  function updatePracticeStats() {
    if (!session) { return; }
    $('stat-accuracy').textContent = core.accuracyFromStats(session.stats) + '%';
    var elapsed = session.completed ? session.durationMs : getActiveElapsedMs(session);
    $('stat-wpm').textContent = elapsed > 0 ? core.computeWpm(session.stats.typed, elapsed) : 0;
    $('stat-session').textContent = itemCount(session.mode, session.itemsDone);
    updatePracticeProgress(session.itemsDone, sessionTotal());
  }

  function handlePracticeKeydown(e) {
    if (!session || session.completed) { return; }
    if (e.key === 'Enter') {
      if (session.mode === 'recall') {
        e.preventDefault();
        submitRecall();
      } else {
        e.preventDefault();
      }
    }
  }

  function submitRecall() {
    if (!session || session.completed || session.mode !== 'recall') { return; }
    var entry = currentQueueEntry();
    if (!entry) { return; }
    var qi = getQueueItem(entry);
    if (!qi) { return; }
    var item = qi.item;
    var input = $('practice-input');
    var cleaned = input.value.replace(/^\s+|\s+$/g, '');
    if (!cleaned) {
      setPracticeMessage('Type the word first, then press Enter.', 'error');
      input.focus();
      return;
    }
    if (!session.startedAt) { session.startedAt = new Date().getTime(); }
    var ok = core.isRecallAnswerCorrect(item, cleaned);
    session.stats.typed = (session.stats.typed || 0) + item.word.length;
    if (ok) {
      session.stats.correct = (session.stats.correct || 0) + item.word.length;
      completeCurrentItem();
      if (session && !session.completed) { setPracticeMessage('Correct — next clue.', 'success'); }
    } else {
      session.stats.errors = (session.stats.errors || 0) + 1;
      recordMistake(item);
      session.itemPrevInput = '';
      input.value = '';
      setPracticeMessage('Not quite. Type the word again and press Enter.', 'error');
      updatePracticeStats();
      persistLiveSnapshot();
      input.focus();
    }
  }

  // ---------- Vocabulary / cross-quiz search & filters ----------
  function trimInput(s) {
    return String(s === null || s === undefined ? '' : s).replace(/^\s+|\s+$/g, '');
  }

  function populateSearchFilters(prefix) {
    function option(value, label) {
      return '<option value="' + esc(value) + '">' + esc(label) + '</option>';
    }
    function filter(key, label, choices) {
      return '<label class="field"><span>' + label + '</span><select id="' + prefix +
        '-filter-' + key + '">' + choices + '</select></label>';
    }
    var keys = ['quiz', 'part', 'mastery'];
    var previous = {};
    keys.forEach(function (key) {
      var el = $(prefix + '-filter-' + key);
      if (el) { previous[key] = el.value; }
    });
    var quizzes = option('', 'All quizzes') + core.getQuizIds(state).map(function (id) {
      return option(id, displayQuizLabel(id));
    }).join('');
    var parts = option('', 'Any part of speech') + core.PARTS_OF_SPEECH.map(function (part) {
      return option(part, part);
    }).join('') + option('none', 'Unassigned');
    var mastery = option('', 'All levels') + option('active', 'All active') +
      option('0', '0/3 passes') + option('1', '1/3 passes') + option('2', '2/3 passes') +
      option('archived', 'Mastered (3/3)');
    $(prefix + '-filters').innerHTML = filter('quiz', 'Quiz', quizzes) +
      filter('part', 'Part of speech', parts) + filter('mastery', 'Mastery', mastery);
    keys.forEach(function (key) {
      var el = $(prefix + '-filter-' + key);
      if (!el) { return; }
      var old = previous[key];
      var exists = old !== undefined && Array.prototype.some.call(el.options, function (opt) {
        return opt.value === old;
      });
      el.value = exists ? old : '';
    });
  }

  function readSearchControls(prefix) {
    var mm = $(prefix + '-filter-missing-meaning');
    var me = $(prefix + '-filter-missing-example');
    return {
      query: $(prefix + '-search-input').value,
      quizId: $(prefix + '-filter-quiz').value,
      partOfSpeech: $(prefix + '-filter-part').value,
      mastery: $(prefix + '-filter-mastery').value,
      missingMeaning: !!(mm && mm.checked),
      missingExample: !!(me && me.checked)
    };
  }

  function studyFields(prefix, item) {
    item = item || {};
    function listField(field, label) {
      return '<label class="field"><span>' + label + '</span><input type="text" class="input" id="' +
        prefix + '-' + field + '" autocomplete="off" placeholder="Separate with commas" value="' +
        esc((item[field] || []).join(', ')) + '"></label>';
    }
    return listField('synonyms', 'Synonyms') + listField('antonyms', 'Antonyms') +
      '<label class="field notes-field"><span>Personal notes</span><textarea class="input" id="' +
      prefix + '-notes" rows="2" placeholder="Usage tips or a memory hint">' +
      esc(item.notes) + '</textarea></label>';
  }

  function readStudyFields(prefix, value) {
    function read(key) { return value ? value(key) : $(prefix + '-' + key).value; }
    return { synonyms: read('synonyms'), antonyms: read('antonyms'), notes: read('notes'), usage: read('usage') };
  }

  function studyDetails(item) {
    var lines = [];
    function add(label, value) {
      if (value) { lines.push('<div><strong>' + label + '</strong> ' + esc(value) + '</div>'); }
    }
    add('Synonyms', (item.synonyms || []).join(', '));
    add('Antonyms', (item.antonyms || []).join(', '));
    add('Notes', item.notes);
    return lines.length ? '<div class="study-details">' + lines.join('') + '</div>' : '';
  }

  function renderPartPicker(id, selected) {
    var options = core.PARTS_OF_SPEECH.map(function (part) {
      var checked = selected && selected.indexOf(part) >= 0 ? ' checked' : '';
      return '<label class="filter-check"><input type="checkbox" autocomplete="off" value="' +
        esc(part) + '"' + checked + '> ' + esc(part) + '</label>';
    });
    $(id).innerHTML = '<legend>Part of speech (optional)</legend><div class="speech-options">' + options.join('') + '</div>';
  }

  function readParts(id) {
    return Array.prototype.map.call($(id).querySelectorAll('input:checked'), function (box) {
      return box.value;
    });
  }

  function wordWithParts(item) {
    var html = '<span class="vocab-word">' + esc(item.word) + '</span>';
    if (!state.settings.showPartsOfSpeech) { return html; }
    var entry = core.dictionaryEntry(item.word);
    return html + (entry ? entry.parts : (item.partsOfSpeech || [])).map(function (part) {
      return '<span class="vocab-badge part-label">' + esc(part) + '</span>';
    }).join('');
  }

  function renderSearchResults(prefix, normalListId) {
    var resultsEl = $(prefix + '-search-results');
    var listEl = $(normalListId);
    var countEl = $(prefix + '-results-count');
    if (!resultsEl) { return; }
    var opts = readSearchControls(prefix);
    var active = !!(trimInput(opts.query) || opts.quizId || opts.partOfSpeech || opts.mastery || opts.missingMeaning || opts.missingExample);
    if (prefix === 'vocab') {
      $('vocab-results-bar').classList.toggle('hidden', !active);
      $('quiz-toolbar').classList.toggle('hidden', active);
    }
    $(prefix + '-filter-toggle').classList.toggle('filtered', !!(opts.quizId || opts.partOfSpeech || opts.mastery || opts.missingMeaning || opts.missingExample));
    if (!active) {
      resultsEl.innerHTML = '';
      resultsEl.classList.add('hidden');
      if (listEl) { listEl.classList.remove('hidden'); }
      if (countEl) { countEl.textContent = ''; }
      return;
    }
    var results = core.searchWords(state, opts.query, opts);
    var html = '';
    var i, w, isArch;
    for (i = 0; i < results.length; i++) {
      w = results[i];
      isArch = w.status === 'archived';
      html += '<div class="search-result" data-quiz="' + esc(w.quizId) + '" data-id="' + esc(w.wordId) + '" data-status="' + esc(w.status) + '">' +
        '<div class="search-result-main">' +
          '<div class="search-result-title"><span class="vocab-id">' + esc(w.wordId) + '</span>' + wordWithParts(w) +
            '<span class="vocab-badge ' + (isArch ? 'badge-archived' : 'badge-active') + '">' + (isArch ? 'Mastered' : 'Active') + '</span>' +
            '<span class="quiz-chip">' + esc(w.quizLabel) + ' (' + esc(w.quizId) + ')</span>' +
            (w.missingMeaning ? '<span class="vocab-badge badge-missing">Missing meaning</span>' : '') +
            (w.missingExample ? '<span class="vocab-badge badge-missing">Missing example</span>' : '') +
          '</div>' +
          '<div class="vocab-meaning">' + (w.meaning ? esc(w.meaning) : '<span class="muted">No meaning saved yet.</span>') + '</div>' +
          '<div class="vocab-example">' + (w.example ? '<span class="sentence-label">Example</span> ' + esc(w.example) : '<span class="muted">No example sentence saved yet.</span>') + '</div>' +
          (w.usage ? '<div class="vocab-usage"><span class="sentence-label">Usage</span> ' + esc(w.usage) + '</div>' : '') +
          studyDetails(w) +
        '</div>' +
        '<div class="vocab-actions">' +
          '<button type="button" class="btn small-btn" data-action="edit">Edit</button>' +
          '<button type="button" class="btn small-btn" data-action="open-entry">Open in quiz</button>' +
        '</div>' +
      '</div>';
    }
    resultsEl.innerHTML = html || '<div class="empty-state">No saved words match these filters.</div>';
    resultsEl.classList.remove('hidden');
    if (listEl) { listEl.classList.add('hidden'); }
    if (countEl) {
      var countParts = [results.length + ' matching word' + (results.length === 1 ? '' : 's') + (opts.quizId ? ' in ' + displayQuizLabel(opts.quizId) : ' across all quizzes')];
      if (opts.missingMeaning) { countParts.push('missing meaning'); }
      if (opts.missingExample) { countParts.push('missing example'); }
      countEl.textContent = countParts.join(' \u00b7 ');
    }
  }

  function clearSearchControls(prefix) {
    var input = $(prefix + '-search-input');
    var mm = $(prefix + '-filter-missing-meaning');
    var me = $(prefix + '-filter-missing-example');
    if (input) { input.value = ''; }
    if (mm) { mm.checked = false; }
    if (me) { me.checked = false; }
    ['quiz', 'part', 'mastery'].forEach(function (key) { $(prefix + '-filter-' + key).value = ''; });
  }

  function bindSearchEvents(prefix, normalListId) {
    populateSearchFilters(prefix);
    $(prefix + '-filter-toggle').addEventListener('click', function () {
      var closed = $(prefix + '-filter-panel').classList.toggle('hidden');
      this.setAttribute('aria-expanded', String(!closed));
    });
    $(prefix + '-filters').addEventListener('change', refresh);
    var input = $(prefix + '-search-input');
    var clearBtn = $(prefix + '-search-clear');
    var mm = $(prefix + '-filter-missing-meaning');
    var me = $(prefix + '-filter-missing-example');
    var resultsEl = $(prefix + '-search-results');
    function refresh() {
      renderSearchResults(prefix, normalListId);
    }
    if (input) { input.addEventListener('input', refresh); }
    if (mm) { mm.addEventListener('change', refresh); }
    if (me) { me.addEventListener('change', refresh); }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        clearSearchControls(prefix);
        refresh();
        if (input) { input.focus(); }
      });
    }
    if (resultsEl) { resultsEl.addEventListener('click', onSearchResultClick); }
  }

  function onSearchResultClick(e) {
    var btn = closestEl(e.target, 'button[data-action]');
    if (!btn) { return; }
    var row = closestEl(btn, '.search-result');
    if (!row) { return; }
    var quizId = row.getAttribute('data-quiz');
    var wordId = row.getAttribute('data-id');
    var action = btn.getAttribute('data-action');
    if (action === 'edit') { openManagedWord(quizId, wordId); }
    else if (action === 'open-entry') { openOriginalEntry(quizId, wordId); }
  }

  function openOriginalEntry(quizId, wordId) {
    var quiz = state.quizzes[quizId] || [];
    var idx = core.findWordIndexById(quiz, wordId);
    if (idx < 0) { toast('Word not found.', 'error'); return; }
    var statusBefore = quiz[idx].status;
    var wordText = quiz[idx].word;
    clearSearchControls('archive');
    clearSearchControls('vocab');
    state.settings.currentQuiz = quizId;
    saveState();
    syncQuizSelects(quizId);
    showView('vocabulary');
    var sel = $('vocab-quiz-select');
    if (sel) { sel.value = quizId; }
    renderVocabulary();
    var row = document.querySelector('#vocab-list .vocab-row[data-id="' + String(wordId).replace(/"/g, '\\"') + '"]');
    if (row) {
      row.open = true;
      row.querySelector('summary').focus();
      row.classList.add('search-highlight');
      if (row.scrollIntoView) { row.scrollIntoView({ block: 'center' }); }
    }
    var afterIdx = core.findWordIndexById(state.quizzes[quizId] || [], wordId);
    var statusAfter = afterIdx >= 0 ? state.quizzes[quizId][afterIdx].status : '';
    toast('Opened ' + wordId + ' \u2014 ' + wordText + ' in ' + displayQuizLabel(quizId) + '. Status unchanged (' + (statusAfter || statusBefore) + ').', '');
  }

  function renderVocabulary() {
    var list = $('vocab-list');
    var select = $('vocab-quiz-select');
    var quizId = (select && select.value) || state.settings.currentQuiz;
    if (select && select.value !== quizId) { select.value = quizId; }
    if (bulkPreview && (bulkPreview.quizId !== quizId ||
        JSON.stringify(bulkPreview.plan) !== JSON.stringify(core.previewBulk(state, quizId, bulkPreview.text)))) {
      resetBulkPreview();
    }
    var quiz = state.quizzes[quizId] || [];
    $('entry-count').textContent = quiz.length + (quiz.length === 1 ? ' saved word' : ' saved words');
    $('quick-next-id').textContent = core.wordIdFor(quizId, core.nextWordNumber(quiz));
    $('quick-quiz-name').textContent = displayQuizLabel(quizId);
    $('restore-qz1-starters').classList.toggle('hidden', quizId !== 'QZ1' || quiz.length > 0);
    $('vocab-count').textContent = quiz.length + (quiz.length === 1 ? ' word' : ' words');
    $('quiz-label').textContent = displayQuizLabel(quizId);
    $('quiz-prev').disabled = select.selectedIndex <= 0;
    $('quiz-next').disabled = select.selectedIndex === select.options.length - 1;
    var story = core.getStory(quizId);
    var notes = core.getUsageNotes(quizId);
    $('quiz-reading').hidden = !story;
    $('read-story').classList.toggle('first-story', quizId === 'QZ1');
    $('story-title').textContent = $('story-heading').textContent = story ? story.title : '';
    $('story-copy').innerHTML = story ? bookText(story.markdown) : '';
    $('read-usage').hidden = !notes.length;
    $('usage-notes').innerHTML = notes.length ? bookList(notes) : '';
    list.innerHTML = quiz.map(function (item) { return readerRow(item, quizId); }).join('') ||
      '<p class="empty-state">This quiz has no words.</p>';
    var picker = $('manage-word');
    var selected = picker.value;
    picker.innerHTML = quiz.map(function (item) {
      return '<option value="' + esc(item.id) + '">' + esc(item.word) + ' · ' + esc(item.id) + '</option>';
    }).join('');
    if (core.findWordIndexById(quiz, selected) >= 0) { picker.value = selected; }
    $('manage-edit').disabled = $('manage-delete').disabled = !quiz.length;
    renderSearchResults('vocab', 'vocab-list');
  }

  // Only the bundled book uses this limited inline Markdown syntax.
  function bookText(text) {
    return esc(text.replace(/^- /, '')).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function bookList(lines) {
    return '<ul>' + lines.map(function (line) { return '<li>' + bookText(line) + '</li>'; }).join('') + '</ul>';
  }

  function renderBookNotes() {
    var meta = core.getBookMeta();
    $('book-notes').innerHTML = '<h3>' + esc(meta.title) + '</h3><p>Source: ' + bookText(meta.source) +
      '</p>' + bookList(meta.sourceNotes) + '<h4>' + esc(meta.applicationHeading) + '</h4>' +
      bookList(meta.applicationNotes) + '<h4>' + esc(meta.practiceHeading) + '</h4>' + bookList(meta.practiceSources);
  }

  function sourceLink(url, label) {
    var title = label || (url.indexOf('oxford') >= 0 ? 'Oxford' : 'Cambridge');
    return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(title) + '</a>';
  }

  function relationText(entry, key) {
    if (!entry || !entry[key].length) { return 'Unverified'; }
    var value = esc(entry[key].join(', '));
    return entry[key + 'Source'] ? value + ' (' + sourceLink(entry[key + 'Source']) + ')' : value;
  }

  function readerRow(item, quizId) {
    var entry = core.dictionaryEntry(item.word);
    var isArchived = item.status === 'archived';
    var parts = state.settings.showPartsOfSpeech ? (entry ? entry.parts : item.partsOfSpeech || []).join(' · ').toLowerCase() : '';
    var number = item.bookNumber ? String(item.bookNumber).padStart(2, '0') : '';
    var meaning = item.meaning ? '<span class="reader-meaning">' + esc(item.meaning) + '</span>' : '';
    var badge = parts ? '<span class="reader-part" data-part="' + esc(parts) + '">' + esc(parts) + '</span>' : '';
    var detail = '';
    var row = core.getTypingRowForItem(item);
    if (row) { detail += '<p class="reader-typing"><span class="sentence-label">Typing sentence</span> ' + esc(row.sentence) + '</p>'; }
    if (item.example) { detail += '<p class="reader-example"><span class="sentence-label">Example</span> ' + esc(item.example) + '</p>'; }
    if (item.usage) { detail += '<p class="reader-usage"><span class="sentence-label">Usage</span> ' + esc(item.usage) + '</p>'; }
    if (entry && entry.sense && entry.parts.length > 1 && state.settings.showPartsOfSpeech) {
      detail += '<p class="reader-meta">Related words for the ' + esc(entry.sense) + ' sense</p>';
    }
    detail += '<dl class="reader-relations"><dt>Synonyms</dt><dd>' + relationText(entry, 'synonyms') +
      '</dd><dt>Antonyms</dt><dd>' + relationText(entry, 'antonyms') + '</dd></dl>';
    var personal = studyDetails(item);
    if (state.settings.showPartsOfSpeech && (item.partsOfSpeech || []).length) {
      personal = '<p>' + esc(item.partsOfSpeech.join(', ')) + '</p>' + personal;
    }
    if (personal) { detail += '<div class="reader-personal"><strong>Your saved details</strong>' + personal + '</div>'; }
    if (!entry && state.settings.showPartsOfSpeech) { detail += '<p>Part of speech unverified.</p>'; }
    var links = core.getLookupLinks(item).map(function (link) {
      return sourceLink(link.url, link.label);
    }).join(' · ') || sourceLink('https:' + '//en.wiktionary.org/wiki/' + encodeURIComponent(item.word.toLowerCase().replace(/\s+/g, '_')), 'Wiktionary');
    var actions = isArchived ? '<button class="btn small-btn" data-action="restore">Restore to practice</button>' :
      '<button class="btn small-btn" data-action="practise">Practise word</button>' +
      '<button class="btn small-btn" data-action="mastery">Mastery (' + (item.masteryPasses || 0) + '/3)</button>';
    return '<details class="reader-row vocab-row' + (isArchived ? ' archived' : '') + '" data-quiz="' + esc(quizId) + '" data-id="' + esc(item.id) +
      '"><summary><span class="reader-number">' + number + '</span><span class="reader-entry"><strong class="vocab-word">' +
      esc(item.word) + '</strong>' + badge + (isArchived ? '<span class="reader-part">Mastered</span>' : '') +
      meaning + '</span></summary><div class="reader-body">' + detail + '<p class="reader-lookups">Look up: ' + links + '</p><div class="row-actions">' +
      actions + '</div></div></details>';
  }

  function onVocabListClick(e) {
    var btn = closestEl(e.target, 'button[data-action]');
    if (!btn) { return; }
    var row = closestEl(btn, '.vocab-row');
    if (!row) { return; }
    var quizId = row.getAttribute('data-quiz');
    var wordId = row.getAttribute('data-id');
    var action = btn.getAttribute('data-action');
    if (action === 'practise') { startSinglePractice(quizId, wordId); }
    else if (action === 'mastery') { openMasteryModal(quizId, wordId); }
    else if (action === 'restore') { restoreWordByRef(quizId, wordId); }
  }

  function checkQuickWord() {
    var quizId = $('vocab-quiz-select').value;
    var quiz = state.quizzes[quizId] || [];
    var index = core.findWordIndexByWord(quiz, $('quick-word').value);
    var msg = $('quick-add-msg');
    msg.className = 'inline-msg' + (index >= 0 ? ' error' : '');
    var elsewhere = core.getQuizIds(state).filter(function(id){return id !== quizId && core.findWordIndexByWord(state.quizzes[id] || [], $('quick-word').value)>=0;});
    msg.textContent = index < 0 ? (elsewhere.length ? 'Also saved in ' + elsewhere.join(', ') : '') : 'Already saved as ' + quiz[index].id +
      (quiz[index].status === 'archived' ? ' in Mastered Archive.' : ' in this quiz.');
  }

  function quickAdd(andPractise) {
    var quizId = $('vocab-quiz-select').value;
    var res = core.addWord(state, quizId, $('quick-word').value, $('quick-meaning').value, $('quick-example').value, undefined,
      readParts('quick-parts'), readStudyFields('quick'));
    var msg = $('quick-add-msg');
    if (!res.ok) {
      msg.className = 'inline-msg error';
      msg.textContent = res.message;
      $('quick-word').focus();
      return;
    }
    saveState();
    msg.className = 'inline-msg success';
    msg.textContent = 'Added ' + res.item.id + ' — ' + res.item.word + ' to ' + displayQuizLabel(quizId) + '.';
    $('quick-word').value = '';
    $('quick-meaning').value = '';
    $('quick-example').value = '';
    ['synonyms', 'antonyms', 'notes', 'usage'].forEach(function (key) { $('quick-' + key).value = ''; });
    renderPartPicker('quick-parts');
    $('quick-word').focus();
    renderVocabulary();
    renderProgress();
    if (andPractise) {
      startSinglePractice(quizId, res.item.id);
    }
  }

  function resetBulkPreview() {
    bulkPreview = null;
    $('bulk-preview').classList.add('hidden');
    $('btn-bulk-preview').classList.remove('hidden');
    $('btn-bulk-preview').setAttribute('aria-expanded', 'false');
    $('btn-bulk-add').disabled = true;
    $('bulk-rows').innerHTML = '';
    setImportMsg('bulk-msg', '');
  }

  function showBulkPreview() {
    var quizId = $('vocab-quiz-select').value;
    var text = $('bulk-input').value;
    var plan = core.previewBulk(state, quizId, text);
    if (!plan.rows.length) {
      resetBulkPreview();
      setImportMsg('bulk-msg', 'Paste at least one word first.', 'error');
      $('bulk-input').focus();
      return;
    }
    bulkPreview = { quizId: quizId, text: text, plan: plan };
    var reasons = { saved: 'Already in this quiz', repeated: 'Repeated in paste', 'missing-word': 'Missing word' };
    $('bulk-rows').innerHTML = plan.rows.map(function (row) {
      var missing = [];
      if (!row.meaning) { missing.push('meaning'); }
      if (!row.example) { missing.push('example'); }
      var action = row.issue ? 'Skip — ' + reasons[row.issue] : 'Add';
      if (!row.issue && missing.length) { action += ' — no ' + missing.join(' or '); }
      var cls = row.issue ? 'skip' : (missing.length ? 'incomplete' : 'ready');
      return '<tr class="' + cls + '"><td>' + (esc(row.word) || '—') + '</td><td>' +
        (esc(row.meaning) || '—') + '</td><td>' + (esc(row.example) || '—') +
        '</td><td>' + action + '</td></tr>';
    }).join('');
    var summary = [displayQuizLabel(quizId), plan.ready + ' to add'];
    if (plan.duplicates.length) { summary.push(plan.duplicates.length + (plan.duplicates.length === 1 ? ' duplicate' : ' duplicates')); }
    if (plan.empty) { summary.push(plan.empty + ' missing a word'); }
    if (plan.incomplete) { summary.push(plan.incomplete + ' with optional fields blank'); }
    setImportMsg('bulk-msg', summary.join(' · '), plan.ready ? '' : 'error');
    $('btn-bulk-add').textContent = 'Add ' + plan.ready + (plan.ready === 1 ? ' word' : ' words');
    $('btn-bulk-add').disabled = !plan.ready;
    $('btn-bulk-preview').classList.add('hidden');
    $('btn-bulk-preview').setAttribute('aria-expanded', 'true');
    $('bulk-preview').classList.remove('hidden');
    $('bulk-preview').querySelector('.bulk-scroll').focus();
  }

  function bulkAddFromTextarea() {
    var quizId = $('vocab-quiz-select').value;
    var text = $('bulk-input').value;
    // Check the preview again in case another entry was added or edited.
    if (!bulkPreview || bulkPreview.quizId !== quizId || bulkPreview.text !== text ||
        JSON.stringify(bulkPreview.plan) !== JSON.stringify(core.previewBulk(state, quizId, text))) {
      showBulkPreview();
      return;
    }
    var res = core.bulkAdd(state, quizId, text);
    resetBulkPreview();
    saveState();
    var parts = ['Added ' + res.added.length + ' word' + (res.added.length === 1 ? '' : 's') + ' to ' + displayQuizLabel(quizId)];
    if (res.duplicates.length) {
      parts.push('skipped ' + res.duplicates.length + ' duplicate' + (res.duplicates.length === 1 ? '' : 's'));
    }
    if (res.empty) { parts.push('skipped ' + res.empty + ' with a missing word'); }
    setImportMsg('bulk-msg', parts.join(' · ') + '.', res.empty ? 'error' : 'success');
    if (res.added.length && !res.empty) { $('bulk-input').value = ''; }
    $('bulk-input').focus();
    renderVocabulary();
    renderProgress();
  }

  // ---------- Edit modal ----------
  function openManagedWord(quizId, wordId) {
    state.settings.currentQuiz = quizId;
    syncQuizSelects(quizId);
    saveState();
    renderVocabulary();
    showView('settings');
    $('manual-panel').open = true;
    $('manage-word').value = wordId;
    openEditModal(quizId, wordId);
  }

  function openEditModal(quizId, wordId) {
    var quiz = state.quizzes[quizId] || [];
    var idx = core.findWordIndexById(quiz, wordId);
    if (idx < 0) { return; }
    var item = quiz[idx];
    editModal = { quizId: quizId, wordId: wordId, item: item, initial: {} };
    masteryModal = null;
    var html = '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="edit-title">' +
      '<h2 id="edit-title">Edit word</h2>' +
      '<div class="modal-meta">' + esc(item.id) + ' · ' + esc(displayQuizLabel(quizId)) + ' — the ID and numbering never change.</div>' +
      '<label class="field"><span>Word</span><input id="edit-word" type="text" class="input" value="' + esc(item.word) + '" autocomplete="off"></label>' +
      '<fieldset id="edit-parts" class="speech-picker"></fieldset>' +
      '<label class="field"><span>Meaning (optional)</span><input id="edit-meaning" type="text" class="input" value="' + esc(item.meaning) + '" autocomplete="off"></label>' +
      '<label class="field"><span>Example sentence (optional)</span><textarea id="edit-example" class="input" rows="3">' + esc(item.example) + '</textarea></label>' +
      '<label class="field"><span>Usage sentence (optional)</span><textarea id="edit-usage" class="input" rows="2">' + esc(item.usage || '') + '</textarea></label>' +
      '<details class="study-fields"' + (item.synonyms || item.antonyms || item.notes ? ' open' : '') + '>' +
        '<summary>Synonyms, antonyms &amp; personal notes</summary>' +
        '<div class="study-grid">' + studyFields('edit', item) + '</div></details>' +
      '<label class="field"><span>Accepted spellings in Recall (optional — comma-separated)</span><input id="edit-variants" type="text" class="input" value="' + esc((item.variants || []).join(', ')) + '" placeholder="e.g. centre, center" autocomplete="off"></label>' +
      '<div class="modal-meta">Recall from clue accepts the main word or any accepted spelling, ignoring case and surrounding spaces. Exact-match typing modes and mastery checks are unchanged.</div>' +
      '<div id="edit-msg" class="inline-msg error"></div>' +
      '<div class="modal-actions"><button type="button" class="btn" id="edit-cancel">Cancel</button><button type="button" class="btn primary" id="edit-save">Save changes</button></div>' +
      '</div></div>';
    $('modal-root').innerHTML = html;
    renderPartPicker('edit-parts', item.partsOfSpeech);
    // Text controls can normalize line breaks, and a variant can contain a
    // comma. Preserve the stored values for fields the user hasn't changed.
    ['word', 'meaning', 'example', 'usage', 'variants', 'synonyms', 'antonyms', 'notes'].forEach(function (field) {
      editModal.initial[field] = $('edit-' + field).value;
    });
    $('edit-cancel').onclick = closeModal;
    $('edit-save').onclick = saveEditModal;
    $('edit-word').focus();
    $('edit-word').select();
  }

  function saveEditModal() {
    if (!editModal) { return; }
    function fieldValue(field) {
      var value = $('edit-' + field).value;
      return value === editModal.initial[field] ? editModal.item[field] : value;
    }
    var res = core.editWord(state, editModal.quizId, editModal.wordId, fieldValue('word'),
      fieldValue('meaning'), fieldValue('example'), fieldValue('variants'), readParts('edit-parts'), readStudyFields('edit', fieldValue));
    if (!res.ok) {
      $('edit-msg').textContent = res.message;
      return;
    }
    saveState();
    closeModal();
    toast('Saved changes to ' + res.item.id + ' — ' + res.item.word + '.', 'success');
    // Search/filter inputs stay untouched; render functions refresh their result lists.
    renderVocabulary();
    renderArchive();
    renderProgress();
  }

  // ---------- Mastery modal ----------
  function setMasteryStatus(msg, cls) {
    var el = $('mastery-status');
    if (!el) { return; }
    el.textContent = msg || '';
    el.className = 'mastery-status' + (cls ? ' ' + cls : '');
  }

  function openMasteryModal(quizId, wordId) {
    var quiz = state.quizzes[quizId] || [];
    var idx = core.findWordIndexById(quiz, wordId);
    if (idx < 0) { return; }
    var item = quiz[idx];
    if (item.status === 'archived') {
      toast('Already in Mastered Archive.', 'error');
      return;
    }
    masteryModal = { quizId: quizId, wordId: wordId, hadTypo: false };
    editModal = null;
    var target = core.getMasteryTarget(item);
    var html = '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="mastery-title">' +
      '<h2 id="mastery-title">Mastery check</h2>' +
      '<div class="modal-meta">' + esc(item.id) + ' — ' + esc(item.word) + ' · ' + esc(displayQuizLabel(quizId)) + '</div>' +
      '<div class="mastery-passes" id="mastery-passes">' + (item.masteryPasses || 0) + '/3 clean passes</div>' +
      '<div class="mastery-hint">Type the target below exactly. <strong>A pass needs zero typos during the attempt</strong> — even a typo you backspace and fix fails this attempt. Pasting and dropping text are blocked. Enter submits.</div>' +
      '<div class="mastery-target" id="mastery-target"></div>' +
      '<textarea id="mastery-input" class="typing-input" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" placeholder="Type the word and sentence exactly…"></textarea>' +
      '<div id="mastery-status" class="mastery-status"></div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn" id="mastery-reset">Reset attempt</button>' +
        '<button type="button" class="btn primary" id="mastery-submit">Submit check</button>' +
        '<button type="button" class="btn" id="mastery-close">Close</button>' +
      '</div></div></div>';
    $('modal-root').innerHTML = html;
    renderCharsInto($('mastery-target'), target, '');
    var input = $('mastery-input');
    input.addEventListener('input', handleMasteryInput);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitMasteryModal();
      }
    });
    input.addEventListener('paste', function (e) {
      e.preventDefault();
      setMasteryStatus('Pasting is blocked in the mastery check. Type the text instead.', 'error');
      input.focus();
    });
    input.addEventListener('drop', function (e) {
      e.preventDefault();
      setMasteryStatus('Dropping text is blocked in the mastery check.', 'error');
    });
    input.addEventListener('beforeinput', function (e) {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
        e.preventDefault();
        setMasteryStatus('Pasting is blocked in the mastery check. Type the text instead.', 'error');
      }
    });
    $('mastery-reset').onclick = resetMasteryAttempt;
    $('mastery-submit').onclick = submitMasteryModal;
    $('mastery-close').onclick = closeModal;
    input.focus();
  }

  function getMasteryItem() {
    if (!masteryModal) { return null; }
    var quiz = state.quizzes[masteryModal.quizId] || [];
    var idx = core.findWordIndexById(quiz, masteryModal.wordId);
    if (idx < 0) { return null; }
    return quiz[idx];
  }

  function handleMasteryInput() {
    if (!masteryModal) { return; }
    var item = getMasteryItem();
    if (!item) { return; }
    var target = core.getMasteryTarget(item);
    var input = $('mastery-input');
    var value = input.value;
    if (value !== target.slice(0, value.length)) { masteryModal.hadTypo = true; }
    if (value.length > target.length) { masteryModal.hadTypo = true; }
    renderCharsInto($('mastery-target'), target, value);
    if (masteryModal.hadTypo) {
      setMasteryStatus('Typo detected — this attempt can no longer pass. Backspace fixes the text, but the typo is already recorded for this attempt; use Reset attempt for a fresh try.', 'error');
    } else if (value === target) {
      setMasteryStatus('Exact match — press Enter or Submit check.', 'info');
    } else {
      setMasteryStatus('', '');
    }
  }

  function resetMasteryAttempt() {
    if (!masteryModal) { return; }
    masteryModal.hadTypo = false;
    var item = getMasteryItem();
    var input = $('mastery-input');
    if (input) { input.value = ''; input.focus(); }
    if (item) { renderCharsInto($('mastery-target'), core.getMasteryTarget(item), ''); }
    setMasteryStatus('Attempt reset. Type the target cleanly.', 'info');
  }

  function submitMasteryModal() {
    if (!masteryModal) { return; }
    var item = getMasteryItem();
    if (!item) { closeModal(); return; }
    var target = core.getMasteryTarget(item);
    var input = $('mastery-input');
    var value = input ? input.value : '';
    var res = core.masterySubmit(state, masteryModal.quizId, masteryModal.wordId, value, masteryModal.hadTypo);
    if (!res.ok) {
      setMasteryStatus(res.message, 'error');
      return;
    }
    if (!res.pass) {
      // Failed try: no pass change, earlier passes intact. Start a fresh attempt.
      masteryModal.hadTypo = false;
      if (input) { input.value = ''; input.focus(); }
      renderCharsInto($('mastery-target'), target, '');
      setMasteryStatus(res.message + ' Passes unchanged at ' + res.passes + '/3.', 'error');
      renderVocabulary();
      return;
    }
    saveState();
    if (res.archived) {
      var archivedId = item.id;
      var archivedWord = item.word;
      closeModal();
      toast(archivedId + ' — ' + archivedWord + ' passed 3/3 and moved to Mastered Archive.', 'success');
      renderVocabulary();
      renderArchive();
      renderProgress();
    } else {
      $('mastery-passes').textContent = res.passes + '/3 clean passes';
      masteryModal.hadTypo = false;
      if (input) { input.value = ''; input.focus(); }
      renderCharsInto($('mastery-target'), target, '');
      setMasteryStatus(res.message + ' Next pass ready when you are — no typos allowed. Saved.', 'success');
      renderVocabulary();
      renderArchive();
      renderProgress();
    }
  }

  function closeWordMenus() {
    var menus = document.querySelectorAll('details.word-menu[open]');
    var i;
    for (i = 0; i < menus.length; i++) { menus[i].removeAttribute('open'); }
  }

  function closeModal() {
    $('modal-root').innerHTML = '';
    masteryModal = null;
    editModal = null;
    closeWordMenus();
  }

  // ---------- Restore ----------
  function restoreWordByRef(quizId, wordId) {
    var res = core.restoreWord(state, quizId, wordId);
    if (!res.ok) {
      toast(res.message, 'error');
      return;
    }
    saveState();
    renderAll();
    toast('Restored ' + res.item.id + ' — ' + res.item.word + ' to ' + displayQuizLabel(res.quizId) + '. Mastery passes reset to 0/3.', 'success');
  }

  // ---------- Delete permanently / Clear all stats (confirmation modals) ----------
  function openDeleteModal(quizId, wordId) {
    var quiz = state.quizzes[quizId] || [];
    var idx = core.findWordIndexById(quiz, wordId);
    if (idx < 0) {
      toast('Word not found.', 'error');
      return;
    }
    var item = quiz[idx];
    masteryModal = null;
    editModal = null;
    closeWordMenus();
    var html = '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">' +
      '<h2 id="delete-title">Permanently delete this word?</h2>' +
      '<div class="modal-meta">' + esc(item.id) + ' · ' + esc(displayQuizLabel(quizId)) + '</div>' +
      '<div class="delete-target-word" id="delete-target-word">' + esc(item.word) + '</div>' +
      '<p class="confirm-warning" id="delete-warning">You are about to permanently delete <strong>' + esc(item.word) + '</strong> (' + esc(item.id) + '). Its meaning, example, mastery progress, archived status, and missed-word record will be removed from saved storage. <strong>This cannot be undone.</strong></p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn" id="delete-cancel">Cancel</button>' +
        '<button type="button" class="btn danger-solid" id="delete-confirm">Delete Permanently</button>' +
      '</div></div></div>';
    $('modal-root').innerHTML = html;
    $('delete-cancel').onclick = closeModal;
    $('delete-confirm').onclick = function () { confirmDeleteWord(quizId, wordId); };
    $('delete-cancel').focus();
  }

  function confirmDeleteWord(quizId, wordId) {
    var res = core.deleteWord(state, quizId, wordId);
    if (!res.ok) {
      closeModal();
      toast(res.message, 'error');
      return;
    }
    // Keep any theoretically active session consistent if its word was deleted.
    if (session && session.queue) {
      session.queue = session.queue.filter(function (entry) {
        return !(entry.quizId === res.quizId && entry.wordId === res.item.id);
      });
      if (session.index > session.queue.length) { session.index = session.queue.length; }
    }
    if (state.pausedSession) {
      state.pausedSession = core.normalizePausedSession(state.pausedSession, state);
    }
    saveState();
    closeModal();
    renderAll();
    toast('Permanently deleted ' + res.item.id + ' — ' + res.item.word + '.', 'success');
  }

  function openClearStatsModal() {
    if (!state) { return; }
    var sessions = Object.prototype.toString.call(state.history) === '[object Array]' ? state.history.length : 0;
    var missedWords = state.missed && typeof state.missed === 'object' ? Object.keys(state.missed).length : 0;
    var sessionWord = sessions === 1 ? 'session' : 'sessions';
    var missedWord = missedWords === 1 ? 'record' : 'records';
    masteryModal = null;
    editModal = null;
    var html = '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="clear-title">' +
      '<h2 id="clear-title">Clear All Stats?</h2>' +
      '<div class="confirm-warning" id="clear-stats-summary">' +
        '<p>This will permanently reset all tracked statistics:</p>' +
        '<ul class="confirm-list">' +
          '<li><strong>Practice history</strong> — all ' + sessions + ' saved ' + sessionWord + ' (dates, times, quizzes, modes, words, accuracy, WPM)</li>' +
          (state.pausedSession ? '<li>Your paused practice session and its unfinished statistics</li>' : '') +
          '<li><strong>Average accuracy, average WPM, words typed, today&rsquo;s words, and streak</strong> totals</li>' +
          '<li><strong>Activity calendar, 14-day graphs, and pace predictions</strong></li>' +
          '<li><strong>Missed-word counts</strong> — ' + missedWords + ' missed-word ' + missedWord + '; the Review missed queue will be empty</li>' +
        '</ul>' +
        '<p><strong>Saved words, mastery progress, Mastered Archive entries, and preferences (theme, default quiz, practice mode) will NOT be changed.</strong></p>' +
      '</div>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn" id="clear-cancel">Cancel</button>' +
        '<button type="button" class="btn danger-solid" id="clear-confirm">Clear All Stats</button>' +
      '</div></div></div>';
    $('modal-root').innerHTML = html;
    $('clear-cancel').onclick = closeModal;
    $('clear-confirm').onclick = confirmClearStats;
    $('clear-cancel').focus();
  }

  function confirmClearStats() {
    if (!state) { return; }
    session = null;
    releaseWakeLock();
    var res = core.clearStats(state);
    selectedDate = '';
    saveState();
    closeModal();
    renderAll();
    setSettingsMsg('Cleared all tracked statistics: ' + res.sessions + ' ' + (res.sessions === 1 ? 'session' : 'sessions') + ' and ' + res.missedWords + ' missed-word ' + (res.missedWords === 1 ? 'record' : 'records') + ' reset. Saved words, mastery progress, Mastered Archive entries, and preferences were kept.', 'success');
    toast('All tracked statistics cleared. Saved words and preferences kept.', 'success');
  }

  // ---------- Archive ----------
  function populateArchivePracticeSelect() {
    var sel = $('archive-practise-quiz-select');
    if (!sel) { return; }
    var groups = core.getArchivedByQuiz(state);
    var prev = sel.value || 'ALL';
    var total = 0;
    var html = '';
    var i, g;
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      total += g.items.length;
      html += '<option value="' + esc(g.quizId) + '">' + esc(g.label) + ' (' + g.items.length + ')</option>';
    }
    sel.innerHTML = '<option value="ALL">All mastered words (' + total + ')</option>' + html;
    sel.value = prev;
    if (sel.value !== prev) { sel.value = 'ALL'; }
    var info = $('archive-practise-info');
    if (info) {
      info.textContent = total
        ? total + ' archived word' + (total === 1 ? '' : 's') + ' available \u00b7 practising never restores them.'
        : 'No archived words yet.';
    }
  }

  function renderArchive() {
    var list = $('archive-list');
    var groups = core.getArchivedByQuiz(state);
    populateArchivePracticeSelect();
    $('archive-practice-card').hidden = !groups.length;
    if (!groups.length) {
      list.innerHTML = '<div class="empty-state">No mastered words yet. Open a word in Vocabulary, choose <strong>Mastery</strong> and complete 3 clean mastery passes to move a word here.</div>';
      renderSearchResults('archive', 'archive-list');
      return;
    }
    var html = '';
    var i, j, g, w;
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      html += '<div class="archive-group"><div class="archive-group-head"><h3>' + esc(g.label) + '<span class="quiz-tag">' + esc(g.quizId) + '</span></h3><span class="muted">' + g.items.length + ' word' + (g.items.length === 1 ? '' : 's') + '</span></div>';
      for (j = 0; j < g.items.length; j++) {
        w = g.items[j];
        html += '<div class="archive-row" data-quiz="' + esc(g.quizId) + '" data-id="' + esc(w.id) + '">' +
          '<div class="archive-main">' +
            '<div><span class="vocab-id">' + esc(w.id) + '</span>' + wordWithParts(w) + '</div>' +
            '<div class="vocab-meaning">' + (w.meaning ? esc(w.meaning) : '<span class="muted">No meaning saved.</span>') + '</div>' +
            '<div class="vocab-example">' + (w.example ? '<span class="sentence-label">Example</span> ' + esc(w.example) : '<span class="muted">No example sentence saved.</span>') + '</div>' +
            (w.usage ? '<div class="vocab-usage"><span class="sentence-label">Usage</span> ' + esc(w.usage) + '</div>' : '') +
            studyDetails(w) +
          '</div>' +
          '<div class="vocab-actions"><button type="button" class="btn small-btn" data-action="restore">Restore to practice</button>' +
          '<button type="button" class="btn small-btn" data-action="edit">Edit</button>' +
          '<details class="word-menu"><summary class="btn small-btn word-menu-toggle" title="More actions" aria-haspopup="menu">More &#9662;</summary><div class="word-menu-items" role="menu"><button type="button" class="word-menu-item danger" role="menuitem" data-action="delete-permanent">Delete Permanently</button></div></details></div>' +
        '</div>';
      }
      html += '</div>';
    }
    list.innerHTML = html;
    renderSearchResults('archive', 'archive-list');
  }

  function onArchiveListClick(e) {
    var btn = closestEl(e.target, 'button[data-action]');
    if (!btn) { return; }
    var row = closestEl(btn, '.archive-row');
    if (!row) { return; }
    var quizId = row.getAttribute('data-quiz');
    var wordId = row.getAttribute('data-id');
    var action = btn.getAttribute('data-action');
    if (action === 'restore') { restoreWordByRef(quizId, wordId); }
    else if (action === 'edit') { openManagedWord(quizId, wordId); }
    else if (action === 'delete-permanent') { openDeleteModal(quizId, wordId); }
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) { a.parentNode.removeChild(a); }
      URL.revokeObjectURL(url);
    }, 1200);
  }

  function exportArchiveDocx() {
    var groups = core.getArchivedByQuiz(state);
    var total = 0;
    var i;
    for (i = 0; i < groups.length; i++) { total += groups[i].items.length; }
    if (total === 0) {
      if (!window.confirm('The Mastered Archive is empty. Download an empty archive document anyway?')) { return; }
    }
    var bytes = core.buildArchiveDocxBytes(state);
    var blob = new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    downloadBlob(blob, 'VocaTech I_Mastered_Archive.docx');
    toast('Downloaded Mastered Archive (.docx) with ' + total + ' word' + (total === 1 ? '' : 's') + '. Archive unchanged.', 'success');
  }

  function exportJsonBackup() {
    var obj = core.exportBackupObject(state);
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'VocaTech I_Backup_' + core.formatDate(new Date()) + '.json');
    toast('Exported JSON backup.', 'success');
  }

  function validateBackupText(text, existing) {
    var raw;
    try {
      raw = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    } catch (e) {
      return { ok: false, error: 'The file is not valid JSON.' };
    }
    try {
      return core.validateAndNormalizeImport(raw, existing);
    } catch (err) {
      return { ok: false, error: 'The backup contains unreadable entries.' };
    }
  }

  function renderRecovery() {
    var info = $('recovery-info');
    var restore = $('btn-restore-point');
    var remove = $('btn-remove-point');
    var save = $('btn-save-point');
    var download = $('btn-export-original');
    save.disabled = protectStoredData;
    restore.disabled = remove.disabled = true;
    download.classList.add('hidden');
    try {
      var text = studyStorage().getItem(RECOVERY_KEY);
      if (protectStoredData) { download.classList.remove('hidden'); }
      if (text === null) {
        info.textContent = 'No restore point saved yet.';
        return;
      }
      remove.disabled = false;
      var point = validateBackupText(text, null);
      if (!point.ok) {
        info.textContent = 'The previous data could not be read. You can download it for recovery.';
        download.classList.remove('hidden');
        return;
      }
      var date = new Date(JSON.parse(text).exportedAt);
      var when = isNaN(date.getTime()) ? '' : date.toLocaleString('en') + ' · ';
      var counts = point.meta.counts;
      info.textContent = when + counts.total + ' words · ' + counts.archived + ' mastered · ' +
        counts.history + ' sessions' + (point.state.pausedSession ? ' · Includes paused practice' : '');
      restore.disabled = false;
    } catch (e) {
      save.disabled = true;
      info.textContent = 'Browser storage is unavailable. Export a JSON backup to keep a copy.';
    }
  }

  function saveRestorePoint() {
    if (protectStoredData) { return; }
    try {
      var store = studyStorage();
      if (store.getItem(RECOVERY_KEY) !== null &&
          !window.confirm('Replace the existing restore point with your current data?')) { return; }
      store.setItem(RECOVERY_KEY, JSON.stringify(core.exportBackupObject(state)));
      renderRecovery();
      setSettingsMsg('Restore point saved in this browser.', 'success');
    } catch (e) {
      setSettingsMsg('Could not save a restore point. Export a JSON backup instead.', 'error');
    }
  }

  function removeRestorePoint() {
    if (!window.confirm('Remove the local restore point? Your current vocabulary and progress will stay unchanged.')) { return; }
    try {
      studyStorage().removeItem(RECOVERY_KEY);
      renderRecovery();
      setSettingsMsg('Local restore point removed.', 'success');
    } catch (e) {
      setSettingsMsg('Could not remove the restore point.', 'error');
    }
  }

  function downloadOriginal() {
    try {
      var text = studyStorage().getItem(protectStoredData ? STORAGE_KEY : RECOVERY_KEY);
      if (text === null) { throw new Error('Missing data'); }
      downloadBlob(new Blob([text], { type: 'application/json' }), 'VocaTech I_Recovery_' + core.formatDate(new Date()) + '.json');
    } catch (e) {
      setSettingsMsg('Could not read the original data.', 'error');
    }
  }

  // Only switch the live app after both writes succeed. On quota failure,
  // return the previous restore point to its slot alongside the unchanged app.
  function replaceFromBackup(text, target, restoring) {
    var res = validateBackupText(text, state);
    var action = restoring ? 'Restore' : 'Import';
    if (!res.ok) {
      setImportMsg(target, action + ' failed: ' + res.error + ' Nothing was changed.', 'error');
      return;
    }
    if (core.installBook(res.state)) { res.meta.summary += ' Missing book entries will be included.'; }
    core.fillQuickQuiz1StarterFields(res.state);
    var note = protectStoredData ?
      'The unreadable original will be kept for download in place of the previous restore point.' :
      'Your current data will become the new local restore point, replacing any previous one.';
    var question = restoring ? 'Restore this local copy?' : 'Import this backup?';
    if (!window.confirm(res.meta.summary + '\n\n' + note + '\n\nThis will replace your current data in this browser. ' + question)) {
      setImportMsg(target, action + ' cancelled. Your current data was not changed.', '');
      return;
    }
    try {
      var store = studyStorage();
      var before = store.getItem(RECOVERY_KEY);
      var point = protectStoredData ? store.getItem(STORAGE_KEY) : JSON.stringify(core.exportBackupObject(state));
      var next = JSON.stringify(res.state);
      if (point !== null) { store.setItem(RECOVERY_KEY, point); }
      try {
        store.setItem(STORAGE_KEY, next);
        lastStoredRaw = next;
      } catch (err) {
        if (before === null) { store.removeItem(RECOVERY_KEY); }
        else { store.setItem(RECOVERY_KEY, before); }
        throw err;
      }
    } catch (e) {
      setImportMsg(target, action + ' failed. Browser storage is full or unavailable. Your current data was not replaced.', 'error');
      renderRecovery();
      return;
    }
    session = null;
    releaseWakeLock();
    closeModal();
    state = res.state;
    populateQuizSelects();
    ['vocab', 'archive'].forEach(populateSearchFilters);
    protectStoredData = false;
    unsaved = false;
    updateLocalStatus();
    showStorageWarning('');
    resetBulkPreview();
    applyTheme();
    renderAll();
    renderRecovery();
    var message = restoring ? 'Restored previous data.' : 'Imported backup.';
    setImportMsg(target, message + ' ' + res.meta.summary, 'success');
    toast(restoring ? message : 'Backup imported.', 'success');
  }

  function restorePreviousData() {
    var text;
    try {
      text = studyStorage().getItem(RECOVERY_KEY);
    } catch (e) {
      setSettingsMsg('Browser storage is unavailable.', 'error');
      return;
    }
    if (text === null) { renderRecovery(); return; }
    replaceFromBackup(text, 'settings-msg', true);
  }

  function handleImportFile(file, targetId) {
    if (!file) { return; }
    var msgTarget = targetId || 'archive-msg';
    var reader = new FileReader();
    reader.onload = function (ev) {
      replaceFromBackup(ev.target.result, msgTarget, false);
    };
    reader.onerror = function () {
      setImportMsg(msgTarget, 'Import failed: could not read the file. Nothing was changed.', 'error');
    };
    reader.readAsText(file);
  }

  // ---------- Progress / calendar / graphs ----------
  function ensureCalendar() {
    if (calendarYear === null || calendarMonth === null) {
      var now = new Date();
      calendarYear = now.getFullYear();
      calendarMonth = now.getMonth();
    }
  }

  function renderDayDetail(overall) {
    var el = $('day-detail');
    if (!selectedDate) {
      el.innerHTML = 'Showing <strong>all history</strong>. Click a calendar day or use the date picker to inspect a single day and filter past sessions.';
      return;
    }
    var day = overall.daily[selectedDate];
    if (!day) {
      el.innerHTML = '<strong>' + esc(selectedDate) + '</strong> — no practice recorded on this day.';
      return;
    }
    el.innerHTML = '<strong>' + esc(selectedDate) + '</strong> — ' + day.wordsTyped + ' word' + (day.wordsTyped === 1 ? '' : 's') + ' typed · ' + day.sessions + ' session' + (day.sessions === 1 ? '' : 's') + ' · Accuracy ' + (day.charsTyped > 0 ? day.accuracy + '%' : '—') + ' · Avg WPM ' + day.avgWpm;
  }

  function renderCalendar(overall) {
    ensureCalendar();
    $('cal-month-label').textContent = MONTHS[calendarMonth] + ' ' + calendarYear;
    var dateInput = $('calendar-native-date');
    if (dateInput) { dateInput.value = selectedDate || ''; }
    var cells = core.monthMatrix(calendarYear, calendarMonth);
    var todayStr = core.formatDate(new Date());
    var html = '';
    var w, i, c, day, words, lvl, cls, title;
    for (w = 0; w < 7; w++) {
      html += '<div class="cal-weekday">' + WEEKDAYS[w] + '</div>';
    }
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      day = overall.daily[c.dateStr];
      words = day ? day.wordsTyped : 0;
      lvl = 0;
      if (words > 0) {
        if (words < 10) { lvl = 1; }
        else if (words < 25) { lvl = 2; }
        else if (words < 50) { lvl = 3; }
        else { lvl = 4; }
      }
      cls = 'cal-cell';
      if (!c.inMonth) { cls += ' other-month'; }
      if (c.dateStr === todayStr) { cls += ' today'; }
      if (c.dateStr === selectedDate) { cls += ' selected'; }
      if (lvl > 0) { cls += ' lvl-' + lvl; }
      title = c.dateStr + (words > 0 ? ': ' + words + ' word(s), ' + day.sessions + ' session(s), accuracy ' + day.accuracy + '%' : ': no activity');
      html += '<button type="button" class="' + cls + '" data-date="' + c.dateStr + '" title="' + esc(title) + '">' +
        '<span class="cal-day">' + c.day + '</span>' +
        (words > 0 ? '<span class="cal-count">' + words + 'w</span>' : '') +
        '</button>';
    }
    $('calendar-grid').innerHTML = html;
    renderDayDetail(overall);
  }

  function onCalendarClick(e) {
    var btn = closestEl(e.target, 'button[data-date]');
    if (!btn) { return; }
    selectedDate = btn.getAttribute('data-date');
    var d = core.parseDate(selectedDate);
    if (d) {
      calendarYear = d.getFullYear();
      calendarMonth = d.getMonth();
    }
    renderProgress();
  }

  function changeCalendarMonth(delta) {
    ensureCalendar();
    var d = new Date(calendarYear, calendarMonth + delta, 1);
    calendarYear = d.getFullYear();
    calendarMonth = d.getMonth();
    renderProgress();
  }

  function goCalendarToday() {
    var now = new Date();
    calendarYear = now.getFullYear();
    calendarMonth = now.getMonth();
    selectedDate = core.formatDate(now);
    renderProgress();
  }

  function onNativeDateChange(val) {
    if (!val) {
      selectedDate = '';
      renderProgress();
      return;
    }
    var d = core.parseDate(val);
    if (!d) { return; }
    selectedDate = val;
    calendarYear = d.getFullYear();
    calendarMonth = d.getMonth();
    renderProgress();
  }

  function drawLineGraph(canvasId, labels, values, opts) {
    var canvas = $(canvasId);
    if (!canvas || !canvas.getContext) { return; }
    var ctx = canvas.getContext('2d');
    if (!ctx) { return; }
    var W = canvas.width, H = canvas.height;
    var themeName = document.documentElement.getAttribute('data-theme') || 'light';
    var pal;
    if (themeName === 'dark') {
      pal = { bg: '#1d2a25', grid: '#3b4e44', axis: '#617369', label: '#a9baaf', empty: '#a9baaf', pointFill: '#1d2a25' };
    } else if (themeName === 'sepia') {
      pal = { bg: '#fffdf7', grid: '#e6d8bd', axis: '#a08a6a', label: '#78654c', empty: '#78654c', pointFill: '#fffdf7' };
    } else {
      pal = { bg: '#ffffff', grid: '#e3e6df', axis: '#a4b5aa', label: '#68736c', empty: '#68736c', pointFill: '#ffffff' };
    }
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    var pad = { left: 46, right: 16, top: 18, bottom: 34 };
    var plotW = W - pad.left - pad.right;
    var plotH = H - pad.top - pad.bottom;
    var i, v, maxVal = 0, n = values.length;
    for (i = 0; i < n; i++) {
      v = values[i];
      if (v !== null && v !== undefined && v > maxVal) { maxVal = v; }
    }
    var yMax;
    if (opts.yMax) { yMax = opts.yMax; }
    else if (maxVal <= 4) { yMax = 4; }
    else if (maxVal <= 10) { yMax = 10; }
    else if (maxVal <= 20) { yMax = 20; }
    else if (maxVal <= 50) { yMax = 50; }
    else if (maxVal <= 100) { yMax = 100; }
    else {
      var mag = Math.pow(10, Math.floor(Math.log(maxVal) / Math.LN10));
      yMax = Math.ceil(maxVal / mag) * mag;
    }
    ctx.font = '11px "Segoe UI", Arial, sans-serif';
    for (i = 0; i <= 4; i++) {
      var gy = pad.top + plotH - (plotH * i / 4);
      var gv = Math.round(yMax * i / 4);
      ctx.strokeStyle = i === 0 ? pal.axis : pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(W - pad.right, gy);
      ctx.stroke();
      ctx.fillStyle = pal.label;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(gv) + (opts.suffix || ''), pad.left - 8, gy);
    }
    var stepX = n > 1 ? plotW / (n - 1) : 0;
    var every = n > 14 ? 3 : (n > 8 ? 2 : 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = pal.label;
    for (i = 0; i < n; i++) {
      if (i % every === 0 || i === n - 1) {
        ctx.fillText(labels[i], pad.left + stepX * i, H - pad.bottom + 10);
      }
    }
    if (maxVal <= 0) {
      ctx.fillStyle = pal.empty;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '13px "Segoe UI", Arial, sans-serif';
      ctx.fillText(opts.emptyText || 'No activity yet', pad.left + plotW / 2, pad.top + plotH / 2);
      return;
    }
    // Split into contiguous non-null segments.
    var segs = [];
    var cur = [];
    for (i = 0; i < n; i++) {
      v = values[i];
      if (v === null || v === undefined) {
        if (cur.length) { segs.push(cur); cur = []; }
      } else {
        cur.push({ i: i, v: v });
      }
    }
    if (cur.length) { segs.push(cur); }
    var s, seg, k, px, py;
    for (s = 0; s < segs.length; s++) {
      seg = segs[s];
      if (seg.length > 1) {
        ctx.beginPath();
        for (k = 0; k < seg.length; k++) {
          px = pad.left + stepX * seg[k].i;
          py = pad.top + plotH - (seg[k].v / yMax) * plotH;
          if (k === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
        }
        var lastX = pad.left + stepX * seg[seg.length - 1].i;
        var firstX = pad.left + stepX * seg[0].i;
        ctx.lineTo(lastX, pad.top + plotH);
        ctx.lineTo(firstX, pad.top + plotH);
        ctx.closePath();
        ctx.fillStyle = opts.fill || 'rgba(37,99,235,0.12)';
        ctx.fill();
        ctx.beginPath();
        for (k = 0; k < seg.length; k++) {
          px = pad.left + stepX * seg[k].i;
          py = pad.top + plotH - (seg[k].v / yMax) * plotH;
          if (k === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
        }
        ctx.strokeStyle = opts.color || '#17664e';
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      for (k = 0; k < seg.length; k++) {
        px = pad.left + stepX * seg[k].i;
        py = pad.top + plotH - (seg[k].v / yMax) * plotH;
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, Math.PI * 2);
        ctx.fillStyle = pal.pointFill;
        ctx.fill();
        ctx.strokeStyle = opts.color || '#17664e';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function renderGraphs(overall) {
    var days = core.getLastNDays(overall.daily, 14, new Date());
    var labels = [], words = [], acc = [];
    var i;
    for (i = 0; i < days.length; i++) {
      labels.push(days[i].label);
      words.push(days[i].wordsTyped);
      acc.push(days[i].accuracy);
    }
    var themeName = document.documentElement.getAttribute('data-theme') || 'light';
    var isDark = themeName === 'dark';
    var isSepia = themeName === 'sepia';
    drawLineGraph('graph-words', labels, words, {
      color: isDark ? '#88d5b1' : (isSepia ? '#8a4b1f' : '#17664e'),
      fill: isDark ? 'rgba(136,213,177,0.18)' : (isSepia ? 'rgba(138,75,31,0.16)' : 'rgba(23,102,78,0.12)'),
      suffix: '',
      emptyText: 'No practice history yet. Complete a session to see the graph.'
    });
    drawLineGraph('graph-accuracy', labels, acc, {
      color: isDark ? '#4ade80' : (isSepia ? '#3f6b35' : '#1b7f3a'),
      fill: isDark ? 'rgba(74,222,128,0.18)' : (isSepia ? 'rgba(63,107,53,0.16)' : 'rgba(27,127,58,0.12)'),
      suffix: '%',
      yMax: 100,
      emptyText: 'No accuracy history yet.'
    });
  }

  function renderPrediction() {
    var pred = core.getPrediction(state);
    var el = $('prediction-card');
    var html = '';
    html += '<div class="pred-line"><span class="pred-label">Recent pace (7-day average)</span><span class="pred-value">' + pred.avgPerDay7 + ' words/day</span></div>';
    html += '<div class="pred-line"><span class="pred-label">Active days in last 7</span><span class="pred-value">' + pred.activeDaysLast7 + '/7</span></div>';
    html += '<div class="pred-line"><span class="pred-label">14-day trend</span><span class="pred-value">' + (pred.trendSlope14 >= 0 ? '+' : '') + pred.trendSlope14 + ' words/day per day</span></div>';
    html += '<div class="pred-line"><span class="pred-label">Next 7 days forecast (trend)</span><span class="pred-value">~' + pred.forecastNext7 + ' words</span></div>';
    html += '<div class="pred-line"><span class="pred-label">Active words left</span><span class="pred-value">' + pred.activeWords + '</span></div>';
    html += '<div class="pred-line"><span class="pred-label">Clean mastery passes left</span><span class="pred-value">' + pred.remainingPasses + '</span></div>';
    if (pred.daysToMasterAll !== null) {
      html += '<div class="pred-line"><span class="pred-label">Type active words once in</span><span class="pred-value">~' + pred.daysToTypeActiveOnce + ' day' + (pred.daysToTypeActiveOnce === 1 ? '' : 's') + '</span></div>';
      html += '<div class="pred-line"><span class="pred-label">Mastery ETA (3 passes each)</span><span class="pred-value">~' + pred.daysToMasterAll + ' day' + (pred.daysToMasterAll === 1 ? '' : 's') + ' · ' + pred.etaMasteryDate + '</span></div>';
      html += '<div class="prediction-note">Assumes your 7-day word pace continues and each active word earns its remaining clean mastery passes.</div>';
    } else {
      html += '<div class="prediction-note">' + esc(pred.note) + '</div>';
    }
    el.innerHTML = html;
  }

  function renderHistory() {
    var rows = state.history.slice();
    if (selectedDate) {
      rows = rows.filter(function (r) { return r.date === selectedDate; });
    }
    rows.sort(function (a, b) { return (b.timestamp || 0) - (a.timestamp || 0); });
    $('history-filter-info').textContent = selectedDate ? ('Filtered: ' + selectedDate + ' (' + rows.length + ')') : ('All sessions (' + rows.length + ')');
    var body = $('history-body');
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="7" class="history-empty">' + (selectedDate ? 'No sessions on ' + esc(selectedDate) + '.' : 'No practice history yet. Complete a practice session to see stats here.') + '</td></tr>';
      return;
    }
    var html = '';
    var i, r;
    for (i = 0; i < rows.length && i < 200; i++) {
      r = rows[i];
      html += '<tr>' +
        '<td data-label="Date">' + esc(r.date) + '</td>' +
        '<td data-label="Time">' + esc(r.time) + '</td>' +
        '<td data-label="Quiz">' + esc(displayQuizLabel(r.quizId)) + '</td>' +
        '<td data-label="Mode">' + esc(modeLabel(r.mode)) + '</td>' +
        '<td data-label="Words">' + (r.wordsTyped || 0) + '</td>' +
        '<td data-label="Accuracy">' + (r.accuracy || 0) + '%</td>' +
        '<td data-label="WPM">' + (r.wpm || 0) + '</td>' +
        '</tr>';
    }
    body.innerHTML = html;
  }

  function renderProgress() {
    if (!state) { return; }
    var overall = core.getOverallStats(state);
    $('stat-total-words').textContent = overall.totalWords;
    $('stat-active-words').textContent = overall.activeWords;
    $('stat-mastered').textContent = overall.masteredWords;
    $('stat-avg-accuracy').textContent = overall.avgAccuracy + '%';
    $('stat-avg-wpm').textContent = overall.avgWpm;
    $('stat-total-typed').textContent = overall.totalWordsTyped;
    $('stat-today-words').textContent = overall.todayWords;
    $('stat-streak').textContent = overall.streakDays + (overall.streakDays === 1 ? ' day' : ' days');
    renderCalendar(overall);
    renderPrediction();
    renderGraphs(overall);
    renderHistory();
  }

  // ---------- Modern app enhancements: install / command palette / shortcuts ----------
  function isStandaloneDisplay() {
    try {
      if (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches ||
          window.matchMedia('(display-mode: minimal-ui)').matches ||
          window.matchMedia('(display-mode: fullscreen)').matches)) { return true; }
    } catch (e) { /* matchMedia unavailable */ }
    return !!(window.navigator && window.navigator.standalone === true);
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test((window.navigator && window.navigator.userAgent) || '');
  }

  function isOfflineReady() {
    try {
      return !!(navigator.serviceWorker && navigator.serviceWorker.controller);
    } catch (e) { return false; }
  }

  function updateInstallUi() {
    var standalone = isStandaloneDisplay();
    var canPrompt = !!installPrompt;
    var ios = isIosDevice();
    var settingsBtn = $('settings-install-app');
    if (settingsBtn) {
      var showSettingsBtn = !standalone && (canPrompt || ios);
      settingsBtn.classList.toggle('hidden', !showSettingsBtn);
      settingsBtn.textContent = canPrompt ? 'Install app' : 'How to install';
    }
    var status = $('app-status-text');
    if (status) {
      status.textContent = isOfflineReady() ? 'Practice is available offline on this device.' :
        'Offline access is not confirmed. Keep a JSON backup of your progress.';
    }
  }

  function promptInstall() {
    if (installPrompt) {
      var evt = installPrompt;
      installPrompt = null;
      try {
        evt.prompt();
        updateInstallUi();
        if (evt.userChoice && evt.userChoice.then) {
          evt.userChoice.then(function (choice) {
            if (choice && choice.outcome === 'accepted') {
              toast('VocaTech I installed. Open it from your app list or home screen.', 'success');
            }
            updateInstallUi();
          });
        } else {
          updateInstallUi();
        }
      } catch (e) { updateInstallUi(); }
      return;
    }
    if (isStandaloneDisplay()) {
      toast('VocaTech I is already running as an installed app.', 'success');
    } else if (isIosDevice()) {
      toast('To install on iPhone or iPad: tap Share, then Add to Home Screen.', '');
    } else {
      toast('Open your browser menu and choose "Install app" or "Add to Home screen".', '');
    }
  }

  function initServiceWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(window.location.protocol)) { return; }
    try {
      if (navigator.serviceWorker.addEventListener) {
        navigator.serviceWorker.addEventListener('controllerchange', updateInstallUi);
      }
      function register() {
        navigator.serviceWorker.register('sw.js').then(function () {
          updateInstallUi();
          return navigator.serviceWorker.ready;
        }).then(function () { updateInstallUi(); }).catch(function () { /* file:// or blocked */ });
      }
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    } catch (e) { /* service workers unavailable */ }
  }

  function bindPwaEvents() {
    window.addEventListener('beforeinstallprompt', function (e) {
      if (e && e.preventDefault) { e.preventDefault(); }
      installPrompt = e;
      updateInstallUi();
    });
    window.addEventListener('appinstalled', function () {
      installPrompt = null;
      updateInstallUi();
      toast('VocaTech I installed as an app.', 'success');
    });
    if (window.matchMedia) {
      try {
        var standaloneQuery = window.matchMedia('(display-mode: standalone)');
        var onChange = function () { updateInstallUi(); };
        if (standaloneQuery.addEventListener) { standaloneQuery.addEventListener('change', onChange); }
        else if (standaloneQuery.addListener) { standaloneQuery.addListener(onChange); }
      } catch (e) { /* ignore */ }
    }
    initServiceWorker();
  }

  function initialViewFromLocation() {
    var hash = '';
    var param = '';
    try { hash = String(window.location.hash || '').replace(/^#\/?/, '').toLowerCase(); } catch (e) { hash = ''; }
    try { param = String(new URLSearchParams(window.location.search).get('view') || '').toLowerCase(); } catch (e2) { param = ''; }
    var wanted = hash || param;
    if (wanted === 'search') { return 'vocabulary'; }
    return VIEWS.indexOf(wanted) >= 0 ? wanted : null;
  }

  function openQuickAdd() {
    showView('settings');
    $('manual-panel').open = true;
    $('quick-word').focus();
  }

  function practiceFromReader() {
    showView('practice');
    if (isPausedSession()) {
      $('btn-practice-resume').focus();
    } else if (!$('btn-practice-start').disabled) {
      startQuizPractice();
    }
  }

  function commandItems() {
    var items = [];
    function add(id, group, title, subtitle, icon, keywords, run, isDefault) {
      items.push({
        id: id, group: group, title: title, subtitle: subtitle || '',
        icon: icon, keywords: keywords || '', run: run, isDefault: !!isDefault
      });
    }
    var views = [
      ['practice', 'Practice', 'play', 'Type continuously with instant auto-advance'],
      ['vocabulary', 'Vocabulary', 'vocabulary', 'Browse the 899 Word Smart I entries'],
      ['progress', 'Progress', 'progress', 'Stats, calendar, graphs, and history'],
      ['archive', 'Mastered Archive', 'archive', 'Review and export mastered words'],
      ['settings', 'Settings', 'settings', 'Appearance, preferences, and data']
    ];
    var i;
    for (i = 0; i < views.length; i++) {
      (function (v) {
        add('view-' + v[0], 'Go to', v[1], v[3], v[2], v[0] + ' view open navigate', function () { showView(v[0]); }, true);
      }(views[i]));
    }
    var quizId = state && state.settings ? state.settings.currentQuiz : 'QZ1';
    add('start-quiz', 'Practice', 'Start quiz: ' + displayQuizLabel(quizId), 'Current quiz with the saved practice mode', 'play', 'start practice type session ' + quizId, practiceFromReader, true);
    add('review-missed', 'Practice', 'Review missed words', 'Practise words collected from typos', 'rotate', 'missed mistakes review retry', function () {
      showView('practice');
      startMissedPractice();
    }, true);
    add('quick-add', 'Practice', 'Quick add a word', 'Open the entry form in Settings', 'plus', 'new word add entry vocabulary', openQuickAdd, true);
    add('search', 'Vocabulary', 'Search all quizzes', 'Find a word in Vocabulary', 'search', 'find word global lookup', function () {
      showView('vocabulary');
      $('vocab-search-input').focus();
    }, false);
    add('export-json', 'Data', 'Export JSON backup', 'Download a complete local backup', 'download', 'save backup export json data', function () { exportJsonBackup(); }, true);
    add('export-docx', 'Data', 'Download Mastered Archive (.docx)', 'Editable Word document of archived words', 'doc', 'word docx export archive download', function () { exportArchiveDocx(); }, false);
    add('save-point', 'Data', 'Save local restore point', 'Keep a previous copy in this browser', 'save', 'restore point backup snapshot', function () {
      showView('settings');
      saveRestorePoint();
    }, false);
    add('import-backup', 'Data', 'Import JSON backup', 'Open Settings to choose a backup file', 'upload', 'restore import json data', function () {
      showView('settings');
      var input = $('settings-import-json-input');
      if (input) { input.click(); }
    }, false);
    var themes = [['light', 'Light'], ['dark', 'Dark'], ['sepia', 'Sepia'], ['system', 'System Default']];
    for (i = 0; i < themes.length; i++) {
      (function (t) {
        add('theme-' + t[0], 'Theme', 'Theme: ' + t[1], 'Apply ' + t[1] + ' across the app', 'sun', 'appearance color ' + t[0], function () {
          setThemePreference(t[0]);
        }, false);
      }(themes[i]));
    }
    add('shortcuts', 'Help', 'Keyboard shortcuts', 'See every shortcut at a glance', 'help', 'keys help cheat sheet', function () { openShortcutsModal(); }, true);
    if (installPrompt && !isStandaloneDisplay()) {
      add('install-app', 'App', 'Install VocaTech I', 'Add to your device as an offline app', 'install', 'pwa install download offline', function () { promptInstall(); }, true);
    }
    var ids = state ? core.getQuizIds(state) : [];
    for (i = 0; i < ids.length; i++) {
      (function (qid) {
        var qlabel = displayQuizLabel(qid);
        add('practice-' + qid, 'Practice a quiz', qlabel, 'Start ' + qid + ' with the saved mode', 'play', 'practice quiz start ' + qid + ' ' + qlabel, function () {
          var sel = $('practice-quiz-select');
          if (sel) { sel.value = qid; }
          state.settings.currentQuiz = qid;
          syncQuizSelects(qid);
          renderVocabulary();
          showView('practice');
          startQuizPractice();
        }, false);
        add('open-' + qid, 'Open in Vocabulary', qlabel, 'Read ' + qid + ' in the Vocabulary list', 'vocabulary', 'open quiz vocabulary read ' + qid + ' ' + qlabel, function () {
          state.settings.currentQuiz = qid;
          saveState();
          syncQuizSelects(qid);
          showView('vocabulary');
        }, false);
      }(ids[i]));
    }
    return items;
  }

  function filterCommandItems(query) {
    var all = commandItems();
    var q = trimInput(query).toLowerCase();
    var i, j;
    if (!q) {
      var defaults = [];
      for (i = 0; i < all.length && defaults.length < 14; i++) {
        if (all[i].isDefault) { defaults.push(all[i]); }
      }
      return defaults;
    }
    var parts = q.split(/\s+/);
    var scored = [];
    for (i = 0; i < all.length; i++) {
      var c = all[i];
      var title = c.title.toLowerCase();
      var hay = (c.title + ' ' + c.subtitle + ' ' + c.keywords + ' ' + c.group).toLowerCase();
      var ok = true;
      var score = 0;
      for (j = 0; j < parts.length; j++) {
        var pos = hay.indexOf(parts[j]);
        if (pos < 0) { ok = false; break; }
        score += (pos === 0 || (' ' + hay).indexOf(' ' + parts[j]) >= 0) ? 2 : 1;
      }
      if (!ok) { continue; }
      if (title.indexOf(q) === 0) { score += 10; }
      else if (title.indexOf(q) >= 0) { score += 4; }
      if (c.isDefault) { score += 1; }
      scored.push({ item: c, score: score, order: i });
    }
    scored.sort(function (a, b) { return b.score - a.score || a.order - b.order; });
    var out = [];
    for (i = 0; i < scored.length && i < 40; i++) { out.push(scored[i].item); }
    return out;
  }

  function renderCommandPalette() {
    var input = $('cmdk-input');
    var list = $('cmdk-list');
    if (!input || !list) { return; }
    var items = filterCommandItems(input.value);
    paletteState.items = items;
    if (paletteState.index >= items.length) { paletteState.index = items.length ? items.length - 1 : 0; }
    if (paletteState.index < 0) { paletteState.index = 0; }
    if (!items.length) {
      list.innerHTML = '<div class="cmdk-empty">No matching views, quizzes, or actions. Try "practice", "theme", or "backup".</div>';
      input.removeAttribute('aria-activedescendant');
      return;
    }
    var html = '';
    var lastGroup = '';
    var i, it;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.group !== lastGroup) {
        html += '<div class="cmdk-group-label" role="presentation">' + esc(it.group) + '</div>';
        lastGroup = it.group;
      }
      html += '<button type="button" class="cmdk-item' + (i === paletteState.index ? ' active' : '') + '" id="cmdk-item-' + i + '" role="option" aria-selected="' + (i === paletteState.index ? 'true' : 'false') + '" data-index="' + i + '">' +
        '<span class="cmdk-item-icon" data-icon="' + esc(it.icon) + '" aria-hidden="true"></span>' +
        '<span class="cmdk-item-text"><span class="cmdk-item-title">' + esc(it.title) + '</span>' +
        (it.subtitle ? '<span class="cmdk-item-sub">' + esc(it.subtitle) + '</span>' : '') + '</span>' +
        '<span class="cmdk-item-enter" aria-hidden="true">&#8629;</span></button>';
    }
    list.innerHTML = html;
    input.setAttribute('aria-activedescendant', 'cmdk-item-' + paletteState.index);
    var activeEl = list.querySelector('.cmdk-item.active');
    if (activeEl && activeEl.scrollIntoView) {
      try { activeEl.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
  }

  function setPaletteIndex(next) {
    var items = paletteState.items;
    if (!items.length) { return; }
    var n = items.length;
    paletteState.index = ((next % n) + n) % n;
    var list = $('cmdk-list');
    if (!list) { return; }
    var nodes = list.querySelectorAll('.cmdk-item');
    var i, on;
    for (i = 0; i < nodes.length; i++) {
      on = Number(nodes[i].getAttribute('data-index')) === paletteState.index;
      nodes[i].classList.toggle('active', on);
      nodes[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && nodes[i].scrollIntoView) {
        try { nodes[i].scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }
    var input = $('cmdk-input');
    if (input && items[paletteState.index]) {
      input.setAttribute('aria-activedescendant', 'cmdk-item-' + paletteState.index);
    }
  }

  function openCommandPalette() {
    var root = $('command-palette');
    if (!root) { return; }
    if (!paletteState.open) {
      var active = document.activeElement;
      paletteState.returnFocus = active && active !== document.body && !closestEl(active, '#command-palette') ? active : null;
    }
    paletteState.open = true;
    paletteState.index = 0;
    root.classList.remove('hidden');
    document.body.classList.add('cmdk-open');
    var input = $('cmdk-input');
    if (input) {
      input.value = '';
      input.setAttribute('aria-expanded', 'true');
    }
    renderCommandPalette();
    if (input) { input.focus(); }
    setTimeout(function () {
      var inp = $('cmdk-input');
      if (inp) {
        if (document.activeElement !== inp) { inp.focus(); }
        if (inp.select) { inp.select(); }
      }
    }, 20);
  }

  function closeCommandPalette() {
    var root = $('command-palette');
    if (!root) { return; }
    var wasOpen = paletteState.open;
    paletteState.open = false;
    root.classList.add('hidden');
    document.body.classList.remove('cmdk-open');
    var input = $('cmdk-input');
    if (input) { input.setAttribute('aria-expanded', 'false'); }
    if (wasOpen && paletteState.returnFocus) {
      var back = paletteState.returnFocus;
      try {
        if (document.documentElement.contains(back) && back.focus) { back.focus(); }
      } catch (e) { /* target no longer focusable */ }
    }
    paletteState.returnFocus = null;
  }

  function toggleCommandPalette() {
    if (paletteState.open) { closeCommandPalette(); }
    else if (!$('modal-root').innerHTML) { openCommandPalette(); }
  }

  function runCommandPaletteItem(index) {
    var item = paletteState.items[index];
    if (!item) { return; }
    closeCommandPalette();
    try { item.run(); } catch (e) { toast('Could not run that command.', 'error'); }
  }

  function openShortcutsModal() {
    masteryModal = null;
    editModal = null;
    var rows = [
      ['Ctrl / Cmd + K', 'Open or close the command palette'],
      ['/', 'Open the command palette when not typing'],
      ['Alt + N', 'Jump to Quick add word in Settings'],
      ['Enter', 'Add a word in Quick add; submit in Recall and Mastery check'],
      ['Ctrl / Cmd + Enter', 'Save & add next in Quick add; save changes in the Edit dialog'],
      ['Esc', 'Close the command palette, dialogs, and menus'],
      ['Tab / Shift + Tab', 'Move between controls']
    ];
    var html = '<div class="modal-backdrop"><div class="modal shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">' +
      '<h2 id="shortcuts-title">Keyboard shortcuts</h2>' +
      '<div class="modal-meta">Work faster on desktop and tablets with a hardware keyboard.</div>' +
      '<div class="shortcut-list">' + rows.map(function (r) {
        return '<div class="shortcut-row"><kbd>' + esc(r[0]) + '</kbd><span>' + esc(r[1]) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="modal-actions"><button type="button" class="btn primary" id="shortcuts-close">Got it</button></div>' +
      '</div></div>';
    $('modal-root').innerHTML = html;
    $('shortcuts-close').onclick = closeModal;
    $('shortcuts-close').focus();
  }

  // ---------- Install, appearance and keyboard shortcuts ----------
  function bindEnhancementEvents() {
    var i;
    var scaleDown = $('btn-text-smaller');
    var scaleReset = $('btn-text-reset');
    var scaleUp = $('btn-text-larger');
    if (scaleDown) { scaleDown.addEventListener('click', function () { changeTextScale(-1); }); }
    if (scaleReset) { scaleReset.addEventListener('click', function () { setTextScale(1); }); }
    if (scaleUp) { scaleUp.addEventListener('click', function () { changeTextScale(1); }); }

    $('settings-install-app').addEventListener('click', promptInstall);

    var trigger = $('btn-command-palette');
    if (trigger) { trigger.addEventListener('click', toggleCommandPalette); }
    var helpBtn = $('btn-shortcuts-help');
    if (helpBtn) {
      helpBtn.addEventListener('click', function () {
        if (!$('modal-root').innerHTML && !paletteState.open) { openShortcutsModal(); }
      });
    }
    var palette = $('command-palette');
    if (palette) {
      palette.addEventListener('click', function (e) {
        var item = closestEl(e.target, '.cmdk-item');
        if (item) {
          runCommandPaletteItem(Number(item.getAttribute('data-index')) || 0);
          return;
        }
        if (closestEl(e.target, '[data-cmdk-close]') || e.target === palette) { closeCommandPalette(); }
      });
      palette.addEventListener('mouseover', function (e) {
        var item = closestEl(e.target, '.cmdk-item');
        if (!item) { return; }
        var idx = Number(item.getAttribute('data-index'));
        if (!isNaN(idx) && idx !== paletteState.index) { setPaletteIndex(idx); }
      });
    }
    var cmdkInput = $('cmdk-input');
    if (cmdkInput) {
      cmdkInput.addEventListener('input', function () {
        paletteState.index = 0;
        renderCommandPalette();
      });
      cmdkInput.addEventListener('keydown', function (e) {
        if (e.isComposing) { return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); setPaletteIndex(paletteState.index + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setPaletteIndex(paletteState.index - 1); }
        else if (e.key === 'Enter') { e.preventDefault(); runCommandPaletteItem(paletteState.index); }
        else if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.isComposing || document.querySelector('dialog[open]')) { return; }
      var key = e.key || '';
      var mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && (key === 'k' || key === 'K')) {
        if ($('modal-root').innerHTML) { return; }
        e.preventDefault();
        toggleCommandPalette();
        return;
      }
      if (key === '/' && !mod && !e.altKey && !paletteState.open) {
        var t = e.target;
        var tag = t && t.tagName ? t.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) { return; }
        if ($('modal-root').innerHTML) { return; }
        e.preventDefault();
        openCommandPalette();
        return;
      }
      if (key === 'Escape' && paletteState.open) {
        e.preventDefault();
        closeCommandPalette();
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && session && !session.completed) {
        requestWakeLock();
      }
    });

    window.addEventListener('hashchange', function () {
      var v = initialViewFromLocation();
      if (v && v !== currentView) { showView(v); }
    });
    window.addEventListener('popstate', function () {
      var v = initialViewFromLocation();
      if (v && v !== currentView) { showView(v); }
    });
  }

  // Keep the address bar shareable (#view) so a view can be linked or restored.
  function syncViewLocation(view, replace) {
    try {
      var hash = String(window.location.hash || '').replace(/^#\/?/, '').toLowerCase();
      var param = '';
      try { param = String(new URLSearchParams(window.location.search).get('view') || '').toLowerCase(); } catch (e0) { param = ''; }
      if (hash === view && !param) { return; }
      var target = window.location.pathname + '#' + view;
      if (window.history && window.history.pushState && window.history.replaceState) {
        if (replace) { window.history.replaceState(null, '', target); }
        else { window.history.pushState(null, '', target); }
      } else if (!replace) {
        window.location.hash = view;
      }
    } catch (e) {
      if (!replace) {
        try { window.location.hash = view; } catch (e2) { /* sandboxed frame */ }
      }
    }
  }

  // ---------- Navigation / init ----------
  function showView(view) {
    var reading = document.querySelector('dialog[open]');
    if (reading) { reading.close(); }
    if (currentView !== view) { window.scrollTo({top:0, behavior:'instant'}); }
    if (paletteState.open) { closeCommandPalette(); }
    if (currentView === 'practice' && view !== 'practice' && session && !session.completed) {
      // Leaving Practice auto-saves the unfinished session instead of losing it.
      pauseCurrentSession(true);
    }
    currentView = view;
    syncViewLocation(view, !initialRouteSynced);
    initialRouteSynced = true;
    var i;
    for (i = 0; i < VIEWS.length; i++) {
      $('view-' + VIEWS[i]).classList.toggle('hidden', VIEWS[i] !== view);
    }
    var tabs = document.querySelectorAll('#main-nav .tab');
    for (i = 0; i < tabs.length; i++) {
      var active = tabs[i].getAttribute('data-view') === view;
      tabs[i].classList.toggle('active', active);
      if (active) { tabs[i].setAttribute('aria-current', 'page'); }
      else { tabs[i].removeAttribute('aria-current'); }
    }
    if (view === 'practice') {
      if (!session) {
        syncPracticeControls();
        renderPracticeIdleMessage();
      } else if (!session.completed) {
        $('practice-input').focus();
      }
    } else if (view === 'vocabulary') {
      renderVocabulary();
    } else if (view === 'archive') {
      renderArchive();
    } else if (view === 'progress') {
      renderProgress();
    } else if (view === 'settings') {
      renderSettings();
      renderRecovery();
    }
  }

  function renderAll() {
    syncQuizSelects(state.settings.currentQuiz);
    var modeSel = $('practice-mode-select');
    if (modeSel) { modeSel.value = state.settings.mode || 'word-sentence'; }
    renderVocabulary();
    renderArchive();
    renderProgress();
    renderSettings();
    if (!session) {
      renderPracticeIdleMessage();
    } else {
      syncPracticeControls();
    }
  }

  function bindEvents() {
    var tabs = document.querySelectorAll('#main-nav .tab');
    var i;
    for (i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        showView(this.getAttribute('data-view'));
      });
    }

    // Practice
    $('btn-practice-start').addEventListener('click', startQuizPractice);
    $('btn-practice-review').addEventListener('click', startMissedPractice);
    $('btn-practice-pause').addEventListener('click', function () { pauseCurrentSession(false); });
    $('btn-practice-resume').addEventListener('click', resumePausedSession);
    $('btn-practice-discard').addEventListener('click', discardPausedSession);
    $('btn-retry-session-mistakes').addEventListener('click', startRetryMistakes);
    var pInput = $('practice-input');
    pInput.addEventListener('input', handlePracticeInput);
    pInput.addEventListener('keydown', handlePracticeKeydown);
    $('practice-quiz-select').addEventListener('change', function () {
      state.settings.currentQuiz = $('practice-quiz-select').value;
      saveState();
      syncQuizSelects(state.settings.currentQuiz);
      renderVocabulary();
      renderPracticeIdleMessage();
    });
    $('practice-mode-select').addEventListener('change', function () {
      state.settings.mode = $('practice-mode-select').value;
      saveState();
      renderPracticeIdleMessage();
    });

    // Vocabulary
    bindSearchEvents('vocab', 'vocab-list');
    $('toggle-theme').addEventListener('click', function () {
      setThemePreference(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
    $('reader-add').addEventListener('click', openQuickAdd);
    $('reader-practice').addEventListener('click', practiceFromReader);
    ['story', 'usage', 'sources'].forEach(function (name) {
      var dialog = $(name + '-dialog');
      $('read-' + name).addEventListener('click', function () {
        dialog.showModal();
        dialog.scrollTop = 0;
      });
      dialog.addEventListener('click', function (event) {
        var rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) { dialog.close(); }
      });
    });
    function stepQuiz(direction) {
      var picker = $('vocab-quiz-select');
      picker.selectedIndex += direction;
      picker.dispatchEvent(new Event('change', {bubbles:true}));
    }
    $('quiz-prev').addEventListener('click', function () { stepQuiz(-1); });
    $('quiz-next').addEventListener('click', function () { stepQuiz(1); });
    $('vocab-quiz-select').addEventListener('change', function () {
      state.settings.currentQuiz = $('vocab-quiz-select').value;
      saveState();
      syncQuizSelects(state.settings.currentQuiz);
      checkQuickWord();
      clearSearchControls('vocab');
      $('vocab-search-results').classList.add('hidden');
      $('vocab-list').classList.remove('hidden');
      $('vocab-results-count').textContent = '';
      setImportMsg('bulk-msg', '');
      renderVocabulary();
      renderPracticeIdleMessage();
    });
    $('entry-category').addEventListener('change', function(){ $('vocab-quiz-select').value=this.value; $('vocab-quiz-select').dispatchEvent(new Event('change')); });
    function refreshCategories() {
      populateQuizSelects();
      ['vocab', 'archive'].forEach(populateSearchFilters);
      renderAll();
    }
    $('category-new').addEventListener('click', function(){
      var name=window.prompt('New category name (optional):',''); if(name===null)return;
      var max=core.getQuizIds(state).reduce(function(n,k){return Math.max(n, /^QZ\d+$/.test(k)?Number(k.slice(2)):0);},0);
      var next = max + 1;
      if (!Number.isSafeInteger(next)) {
        next = core.QUIZ_COUNT + 1;
        while (state.quizzes['QZ' + next]) { next++; }
      }
      var id='QZ'+next; state.quizzes[id]=[]; state.settings.quizNames=state.settings.quizNames||{}; if(name.trim())state.settings.quizNames[id]=name.trim().slice(0,80); state.settings.currentQuiz=id; saveState(); refreshCategories(); $('quick-word').focus();
    });
    $('category-rename').addEventListener('click', function(){ var id=$('entry-category').value; state.settings.quizNames=state.settings.quizNames||{}; var name=window.prompt('Category display name (blank restores default):',state.settings.quizNames[id]||''); if(name===null)return; state.settings.quizNames[id]=name.trim().slice(0,80); saveState(); refreshCategories(); });
    $('btn-quick-add').addEventListener('click', function () { quickAdd(false); });
    $('btn-add-practise').addEventListener('click', function () { quickAdd(true); });
    $('quick-word').addEventListener('input', checkQuickWord);
    $('quick-add-card').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing || e.repeat || e.altKey) { return; }
      var practise = false;
      if (!closestEl(e.target, 'input') && !((e.ctrlKey || e.metaKey) && e.target.id === 'quick-notes')) { return; }
      e.preventDefault();
      quickAdd(practise);
    });
    document.addEventListener('keydown', function (e) {
      if (e.isComposing || e.repeat) { return; }
      if (editModal && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        saveEditModal();
      } else if (!$('modal-root').innerHTML && !document.querySelector('dialog[open]') && !paletteState.open &&
          e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        openQuickAdd();
      }
    });
    $('bulk-input').addEventListener('input', resetBulkPreview);
    $('btn-bulk-preview').addEventListener('click', showBulkPreview);
    $('btn-bulk-cancel').addEventListener('click', function () {
      resetBulkPreview();
      $('bulk-input').focus();
    });
    $('btn-bulk-add').addEventListener('click', bulkAddFromTextarea);
    $('restore-qz1-starters').addEventListener('click', function () {
      if ($('vocab-quiz-select').value !== 'QZ1' || state.quizzes.QZ1.length) { return; }
      state.quizzes.QZ1 = core.createDefaultState().quizzes.QZ1;
      saveState();
      renderAll();
      toast('Quick Quiz 1 starter words restored.', 'success');
    });
    $('vocab-list').addEventListener('click', onVocabListClick);
    $('manage-edit').addEventListener('click', function () {
      openEditModal($('entry-category').value, $('manage-word').value);
    });
    $('manage-delete').addEventListener('click', function () {
      openDeleteModal($('entry-category').value, $('manage-word').value);
    });

    // Archive
    $('btn-export-docx').addEventListener('click', exportArchiveDocx);
    $('btn-export-json').addEventListener('click', exportJsonBackup);
    $('btn-import-json').addEventListener('click', function () { $('import-json-input').click(); });
    $('import-json-input').addEventListener('change', function () {
      var file = this.files && this.files[0];
      handleImportFile(file);
      this.value = '';
    });
    $('archive-list').addEventListener('click', onArchiveListClick);
    $('btn-practise-mastered').addEventListener('click', function () {
      startMasteredPractice($('archive-practise-quiz-select').value || 'ALL');
    });
    bindSearchEvents('archive', 'archive-list');


    // Progress / calendar
    $('btn-cal-prev').addEventListener('click', function () { changeCalendarMonth(-1); });
    $('btn-cal-next').addEventListener('click', function () { changeCalendarMonth(1); });
    $('btn-cal-today').addEventListener('click', goCalendarToday);
    $('calendar-grid').addEventListener('click', onCalendarClick);
    $('calendar-native-date').addEventListener('change', function () { onNativeDateChange(this.value); });
    $('btn-clear-date').addEventListener('click', function () {
      selectedDate = '';
      renderProgress();
    });
    $('btn-recalc-progress').addEventListener('click', function () {
      renderProgress();
      toast('Progress refreshed.');
    });

    // Settings: Appearance, Practice Preferences, Data Management
    var themeRadios = document.querySelectorAll('input[name="theme-preference"]');
    for (i = 0; i < themeRadios.length; i++) {
      themeRadios[i].addEventListener('change', function () {
        if (this.checked) { setThemePreference(this.value); }
      });
    }
    $('settings-show-parts').addEventListener('change', function () {
      state.settings.showPartsOfSpeech = this.checked;
      saveState();
      renderVocabulary();
      renderArchive();
    });
    $('settings-quiz-select').addEventListener('change', function () {
      var quizId = core.normalizeQuizKey(this.value);
      state.settings.currentQuiz = quizId;
      saveState();
      syncQuizSelects(quizId);
      renderVocabulary();
      renderPracticeIdleMessage();
      renderSettings();
      setSettingsPracticeMsg('Default quiz saved: ' + displayQuizLabel(quizId) + '.', 'success');
    });
    $('settings-mode-select').addEventListener('change', function () {
      var mode = this.value;
      if (core.MODES.indexOf(mode) < 0) { mode = 'word-sentence'; }
      state.settings.mode = mode;
      saveState();
      var pm = $('practice-mode-select');
      if (pm) { pm.value = mode; }
      renderPracticeIdleMessage();
      renderSettings();
      setSettingsPracticeMsg('Default practice mode saved: ' + modeLabel(mode) + '.', 'success');
    });
    $('settings-export-json').addEventListener('click', exportJsonBackup);
    $('settings-import-json').addEventListener('click', function () { $('settings-import-json-input').click(); });
    $('settings-import-json-input').addEventListener('change', function () {
      var file = this.files && this.files[0];
      handleImportFile(file, 'settings-msg');
      this.value = '';
    });
    $('btn-save-point').addEventListener('click', saveRestorePoint);
    $('btn-restore-point').addEventListener('click', restorePreviousData);
    $('btn-remove-point').addEventListener('click', removeRestorePoint);
    $('btn-export-original').addEventListener('click', downloadOriginal);
    $('btn-clear-stats').addEventListener('click', openClearStatsModal);

    // Close open per-word menus when clicking elsewhere.
    document.addEventListener('click', function (e) {
      var menus = document.querySelectorAll('details.word-menu[open]');
      for (var m = 0; m < menus.length; m++) {
        if (!menus[m].contains(e.target)) { menus[m].removeAttribute('open'); }
      }
    });

    // Closing or reloading auto-pauses and saves any unfinished session.
    function autoPauseBeforeUnload() {
      try {
        if (state && session && !session.completed) { pauseCurrentSession(true); }
      } catch (err) { /* storage unavailable; nothing else we can do here */ }
      releaseWakeLock();
    }
    window.addEventListener('beforeunload', autoPauseBeforeUnload);
    window.addEventListener('pagehide', autoPauseBeforeUnload);

    // Escape closes modals.
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('modal-root').innerHTML) {
        closeModal();
      }
    });
  }

  function initApp() {
    loadUiPrefs();
    applyTextScale();
    state = loadInitialState();
    var fresh = !state;
    if (!state) { state = core.createDefaultState(); }
    var initialChanged = core.installBook(state);
    if (core.fillQuickQuiz1StarterFields(state)) { initialChanged = true; }
    if (initialChanged && !fresh && !protectStoredData) {
      try {
        var original = studyStorage().getItem(STORAGE_KEY);
        var previous = studyStorage().getItem('vocatech_before_upgrade_v2');
        if (original && previous !== original) {
          if (previous !== null) { throw new Error('Previous upgrade copy already exists.'); }
          studyStorage().setItem('vocatech_before_upgrade_v2', original);
        }
      } catch (err) {
        protectStoredData = true;
        showStorageWarning('Could not save a separate upgrade copy. Changes are in memory only. Export JSON in Settings and confirm an import to replace the saved data.');
      }
    }
    if (initialChanged) { saveState(); }
    window.addEventListener('online', updateLocalStatus);
    window.addEventListener('offline', updateLocalStatus);
    window.addEventListener('storage', onStorageSync);
    window.addEventListener('beforeunload', function (event) {
      if (unsaved) { event.preventDefault(); event.returnValue = ''; }
    });
    $('retry-save').onclick = function () {
      if (unsaved) saveState();
      if (uiUnsaved) saveUiPrefs();
    };
    updateLocalStatus();
    populateQuizSelects();
    renderBookNotes();
    $('quick-study-fields').innerHTML = studyFields('quick');
    renderPartPicker('quick-parts');
    syncQuizSelects(state.settings.currentQuiz);
    applyTheme();
    bindSystemThemeWatcher();
    bindEvents();
    bindEnhancementEvents();
    bindPwaEvents();
    updateClock();
    setInterval(updateClock, 1000);
    var deepView = initialViewFromLocation();
    showView(deepView === 'settings' ? 'settings' : (state.pausedSession ? 'practice' : (deepView || 'vocabulary')));
    // showView already rendered the selected tab. Populate summary counters
    // and controls now; archive and search lists render when opened.
    if (currentView !== 'vocabulary') renderVocabulary(); // Also initializes Settings word controls.
    if (currentView !== 'progress') renderProgress();
    if (currentView !== 'settings') renderSettings();
    if (currentView !== 'practice') renderPracticeIdleMessage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}());
