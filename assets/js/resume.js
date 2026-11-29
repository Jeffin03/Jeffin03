(function () {
  'use strict';

  var form = document.getElementById('gateForm');
  var input = document.getElementById('passphrase');
  var error = document.getElementById('gateError');
  var gate = document.getElementById('gate');
  var frame = document.getElementById('resumeFrame');

  var toolbar = document.getElementById('resumeToolbar');
  var statusEl = document.getElementById('resumeStatus');
  var historyPanel = document.getElementById('historyPanel');
  var historyList = document.getElementById('historyList');
  var copyManager = document.getElementById('copyManager');
  var sigInput = document.getElementById('sigInput');

  var MAIN_KEY = 'jeffin.resume.main';
  var COPY_PREFIX = 'jeffin.resume.copy:';
  var COPY_CURRENT = 'jeffin.resume.copy.current';
  var COPY_VER_PREFIX = 'jeffin.resume.copy.versions:';
  var SESSION_KEY = 'jeffin.resume.session';
  var SESSION_TTL = 24 * 60 * 60 * 1000; // 24 hours
  var MAX_VERSIONS = 25;

  function copyKey(name) { return COPY_PREFIX + name; }
  function copyVerKey(name) { return COPY_VER_PREFIX + name; }

  function listCopyNames() {
    var names = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(COPY_PREFIX) === 0) names.push(k.slice(COPY_PREFIX.length));
      }
    } catch (e) {}
    return names;
  }

  function getMain() {
    try { return localStorage.getItem(MAIN_KEY); } catch (e) { return null; }
  }
  function setMain(html) {
    try { localStorage.setItem(MAIN_KEY, html); return true; } catch (e) { return false; }
  }

  function getCopy(name) {
    try { return JSON.parse(localStorage.getItem(copyKey(name)) || 'null'); } catch (e) { return null; }
  }
  function saveCopy(name, data) {
    try {
      localStorage.setItem(copyKey(name), JSON.stringify(data));
      return true;
    } catch (e) {
      setStatus('Storage full — export to keep your edits');
      return false;
    }
  }
  function deleteCopy(name) {
    try { localStorage.removeItem(copyKey(name)); } catch (e) {}
    try { localStorage.removeItem(copyVerKey(name)); } catch (e) {}
  }

  function getCurrentCopy() {
    try { return localStorage.getItem(COPY_CURRENT); } catch (e) { return null; }
  }
  function setCurrentCopy(name) {
    try { localStorage.setItem(COPY_CURRENT, name); return true; } catch (e) { return false; }
  }

  function getCopyVersions(name) {
    try { return JSON.parse(localStorage.getItem(copyVerKey(name)) || '[]'); } catch (e) { return []; }
  }
  function setCopyVersions(name, list) {
    try { localStorage.setItem(copyVerKey(name), JSON.stringify(list)); return true; } catch (e) { return false; }
  }

  function snapshotCopy(name, note) {
    var copy = getCopy(name);
    if (!copy) return;
    var list = getCopyVersions(name);
    list.unshift({ ts: Date.now(), note: note || 'Manual save', html: copy.html });
    if (list.length > MAX_VERSIONS) list = list.slice(0, MAX_VERSIONS);
    setCopyVersions(name, list);
  }

  /* ---------- session ---------- */

  function loadSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var session = JSON.parse(raw);
      if (!session || !session.html || !session.ts) return null;
      if (Date.now() - session.ts > SESSION_TTL) {
        clearSession();
        return null;
      }
      return session;
    } catch (e) {
      return null;
    }
  }

  function saveSession(html) {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ html: html, ts: Date.now() }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
  }

  /* ---------- copy manager ---------- */

  function renderCopyManager() {
    var listEl = document.getElementById('copyList');
    var countEl = document.getElementById('copyCount');
    var current = getCurrentCopy();
    var names = listCopyNames();
    countEl.textContent = names.length + ' saved';
    listEl.innerHTML = '';
    if (!names.length) {
      listEl.innerHTML = '<div class="copy-empty">No JD-tailored copies yet. Create one from the current resume.</div>';
      return;
    }
    names.forEach(function (name) {
      var copy = getCopy(name) || {};
      var isCurrent = name === current;

      var row = document.createElement('div');
      row.className = 'copy-row';

      var main = document.createElement('div');
      main.className = 'copy-main';
      var title = document.createElement('b');
      title.textContent = name;
      if (isCurrent) title.classList.add('copy-active');
      var meta = document.createElement('span');
      var parts = [];
      if (copy.jdTitle) parts.push(copy.jdTitle);
      if (copy.jdCompany) parts.push(copy.jdCompany);
      var updated = document.createElement('span');
      updated.textContent = 'updated ' + timeLabel(copy.updatedAt || copy.createdAt || 0);
      meta.textContent = (parts.length ? parts.join(' · ') : 'no JD info') + ' — ' + updated.textContent;
      main.appendChild(title);
      main.appendChild(meta);
      row.appendChild(main);

      var actions = document.createElement('div');
      actions.className = 'copy-actions';

      var use = document.createElement('button');
      use.textContent = isCurrent ? 'Active' : 'Use';
      use.disabled = isCurrent;
      use.addEventListener('click', function () { switchCopy(name); });
      actions.appendChild(use);

      var rename = document.createElement('button');
      rename.textContent = 'Rename';
      rename.addEventListener('click', function () {
        var n = prompt('Rename copy "' + name + '" to:', name);
        if (n && n.trim() && n.trim() !== name) renameCopy(name, n.trim());
      });
      actions.appendChild(rename);

      var del = document.createElement('button');
      del.className = 'danger';
      del.textContent = 'Delete';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete copy "' + name + '"? This cannot be undone.')) return;
        deleteCopy(name);
        if (current === name) setCurrentCopy(null);
        renderCopyManager();
        renderHistory();
        setStatus('Copy deleted');
      });
      actions.appendChild(del);

      var expHtml = document.createElement('button');
      expHtml.textContent = 'Export HTML';
      expHtml.addEventListener('click', function () { exportHtmlForCopy(name); });
      actions.appendChild(expHtml);

      var expPdf = document.createElement('button');
      expPdf.textContent = 'Export PDF';
      expPdf.addEventListener('click', function () { exportPdfForCopy(name); });
      actions.appendChild(expPdf);

      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  function switchCopy(name) {
    if (!name) {
      setCurrentCopy(null);
      render(originalHtml);
      showView('editor');
      document.getElementById('editorTitle').textContent = 'Main Template';
      setStatus('Editing main template');
    } else {
      var copy = getCopy(name);
      if (!copy) return;
      setCurrentCopy(name);
      render(copy.html);
      showView('editor');
      document.getElementById('editorTitle').textContent = name;
      setStatus('Using copy · ' + name);
    }
    renderCopyManager();
    renderHistory();
  }

  function createCopy(name) {
    if (!name || !name.trim()) return;
    name = name.trim();
    if (getCopy(name)) { setStatus('A copy named "' + name + '" already exists.'); return; }
    var html = cleanHtml();
    var copy = {
      name: name,
      jdTitle: (document.getElementById('copyJdTitle') && document.getElementById('copyJdTitle').value.trim()) || null,
      jdCompany: (document.getElementById('copyJdCompany') && document.getElementById('copyJdCompany').value.trim()) || null,
      html: html,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    saveCopy(name, copy);
    setCurrentCopy(name);
    var nameInput = document.getElementById('copyNewName');
    var jdTitleInput = document.getElementById('copyJdTitle');
    var jdCompanyInput = document.getElementById('copyJdCompany');
    if (nameInput) nameInput.value = '';
    if (jdTitleInput) jdTitleInput.value = '';
    if (jdCompanyInput) jdCompanyInput.value = '';
    renderCopyManager();
    renderHistory();
    setStatus('Created copy · ' + name);
  }

  function renameCopy(oldName, newName) {
    var copy = getCopy(oldName);
    if (!copy) return;
    copy.name = newName;
    saveCopy(newName, copy);
    deleteCopy(oldName);
    if (getCurrentCopy() === oldName) setCurrentCopy(newName);
    renderCopyManager();
    renderHistory();
    setStatus('Renamed copy');
  }

  /* ---------- studio views ---------- */

  var currentView = null;

  function showView(name) {
    if (currentView === name) return;
    var views = document.querySelectorAll('#app > .view');
    views.forEach(function (v) { v.classList.remove('active'); v.classList.add('hidden'); });
    var target = document.getElementById('view-' + name);
    if (target) {
      target.classList.remove('hidden');
      target.classList.add('active');
      currentView = name;
    }
    if (name === 'dashboard') renderDashboard();
    if (name === 'editor') renderSectionNavigator();
    if (name === 'assets') renderAssets();
  }

  function renderDashboard() {
    var grid = document.getElementById('dashboardGrid');
    var empty = document.getElementById('dashboardEmpty');
    var names = listCopyNames();
    grid.innerHTML = '';
    if (!names.length) {
      empty.style.display = 'block';
      return;
    }
    empty.style.display = 'none';
    names.forEach(function (name) {
      var copy = getCopy(name) || {};
      var card = document.createElement('div');
      card.className = 'copy-card';

      var title = document.createElement('h3');
      title.textContent = name;
      card.appendChild(title);

      var metaParts = [];
      if (copy.jdTitle) metaParts.push(copy.jdTitle);
      if (copy.jdCompany) metaParts.push(copy.jdCompany);
      if (metaParts.length) {
        var meta = document.createElement('p');
        meta.className = 'copy-meta';
        meta.textContent = metaParts.join(' · ');
        card.appendChild(meta);
      }

      var updated = document.createElement('p');
      updated.className = 'copy-meta';
      updated.textContent = 'Updated ' + timeLabel(copy.updatedAt || copy.createdAt || 0);
      card.appendChild(updated);

      var actions = document.createElement('div');
      actions.className = 'copy-actions';

      var open = document.createElement('button');
      open.className = 'primary';
      open.textContent = 'Open';
      open.addEventListener('click', function () {
        switchCopy(name);
        showView('editor');
        document.getElementById('editorTitle').textContent = name;
      });
      actions.appendChild(open);

      var del = document.createElement('button');
      del.className = 'danger';
      del.textContent = 'Delete';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete copy "' + name + '"? This cannot be undone.')) return;
        deleteCopy(name);
        if (getCurrentCopy() === name) setCurrentCopy(null);
        renderDashboard();
      });
      actions.appendChild(del);

      card.appendChild(actions);
      grid.appendChild(card);
    });
  }

  function renderSectionNavigator() {
    var list = document.getElementById('sectionList');
    if (!list) return;
    list.innerHTML = '';
    var doc = document.getElementById('resumeFrame').contentDocument;
    if (!doc) return;
    var heads = doc.querySelectorAll('td.sec-head');
    heads.forEach(function (head) {
      var item = document.createElement('li');
      item.textContent = head.textContent.trim();
      item.addEventListener('click', function () {
        var id = head.textContent.trim().toLowerCase().replace(/\s+/g, '-');
        var el = doc.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        list.querySelectorAll('li').forEach(function (l) { l.classList.remove('active'); });
        item.classList.add('active');
      });
      list.appendChild(item);
    });
  }

  /* ---------- assets (IndexedDB) ---------- */

  var ASSET_DB_NAME = 'ResumeStudio';
  var ASSET_STORE = 'assets';
  var assetDb = null;

  function openAssetDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(ASSET_DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(ASSET_STORE)) {
          db.createObjectStore(ASSET_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function (e) { assetDb = e.target.result; resolve(assetDb); };
      req.onerror = function (e) { reject(e.target.error); };
    });
  }

  function assetGet(id) {
    return new Promise(function (resolve, reject) {
      if (!assetDb) return resolve(null);
      var tx = assetDb.transaction([ASSET_STORE], 'readonly');
      var store = tx.objectStore(ASSET_STORE);
      var req = store.get(id);
      req.onsuccess = function () { resolve(req.result ? req.result.data : null); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function assetPut(id, dataUrl) {
    return new Promise(function (resolve, reject) {
      if (!assetDb) return resolve(false);
      var tx = assetDb.transaction([ASSET_STORE], 'readwrite');
      var store = tx.objectStore(ASSET_STORE);
      var req = store.put({ id: id, data: dataUrl });
      req.onsuccess = function () { resolve(true); };
      req.onerror = function () { reject(req.error); };
    });
  }

  async function renderAssets() {
    await openAssetDb();
    ['photo', 'signature'].forEach(function (kind) {
      var preview = document.getElementById(kind + 'Preview');
      var img = document.getElementById(kind + 'PreviewImg');
      var empty = preview.querySelector('.empty');
      assetGet(kind).then(function (dataUrl) {
        if (dataUrl) {
          img.src = dataUrl;
          preview.classList.add('has-img');
          preview.classList.remove('empty');
        } else {
          preview.classList.remove('has-img');
          preview.classList.add('empty');
        }
      });
    });
  }

  /* ---------- export ---------- */

  function sanitizeFilename(name) {
    return String(name || 'resume').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'resume';
  }

  function copyFilename(name, ext) {
    var copy = getCopy(name);
    var base = 'Jeffin_Issac_Resume';
    var parts = [];
    if (copy && copy.jdCompany) parts.push(sanitizeFilename(copy.jdCompany));
    if (copy && copy.jdTitle) parts.push(sanitizeFilename(copy.jdTitle));
    if (!parts.length) parts.push(sanitizeFilename(name));
    return base + (parts.length ? '_' + parts.join('_') : '') + '.' + ext;
  }

  function exportHtmlForCopy(name) {
    var copy = getCopy(name);
    if (!copy) return;
    var blob = new Blob([copy.html], { type: 'text/html' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = copyFilename(name, 'html');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus('Exported ' + copyFilename(name, 'html'), true);
  }

  function exportPdfForCopy(name) {
    var copy = getCopy(name);
    if (!copy) return;
    var ef = document.getElementById('exportFrame');
    ef.onload = function () {
      try {
        ef.contentWindow.focus();
        ef.contentWindow.print();
      } catch (e) { /* ignore */ }
    };
    ef.srcdoc = copy.html;
    setStatus('Print dialog opened · save as PDF', true);
  }

  var passphrase = '';
  var originalHtml = '';
  var saveTimer = null;
  var resizeTimer = null;

  /* ---------- crypto ---------- */

  function b64toBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function decrypt(payload, pass) {
    var enc = new TextEncoder();
    var material = await crypto.subtle.importKey(
      'raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']
    );
    var key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64toBytes(payload.salt), iterations: payload.iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    var data = b64toBytes(payload.data);
    var tag = b64toBytes(payload.tag);
    var ciphertext = new Uint8Array(data.length + tag.length);
    ciphertext.set(data);
    ciphertext.set(tag, data.length);
    var plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64toBytes(payload.iv), tagLength: 128 },
      key,
      ciphertext
    );
    return new TextDecoder().decode(plain);
  }

  /* ---------- helpers ---------- */

  function setStatus(text, saved) {
    statusEl.textContent = text;
    statusEl.className = 'tb-status' + (saved ? ' saved' : '');
  }

  function timeLabel(ts) {
    return new Date(ts).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      setStatus('Storage full — export to keep your edits');
      return false;
    }
  }

  /* Serialize the live resume, stripping editor-only markup. */
  function cleanHtml() {
    var doc = frame.contentDocument;
    if (!doc || !doc.documentElement) return originalHtml;
    var clone = doc.documentElement.cloneNode(true);
    clone.querySelectorAll('[contenteditable]').forEach(function (el) {
      el.removeAttribute('contenteditable');
    });
    clone.querySelectorAll('.empty').forEach(function (el) {
      el.classList.remove('empty');
    });
    var body = clone.querySelector('body');
    if (body) body.classList.remove('editing');
    var slot = clone.querySelector('#signature-slot');
    if (slot) slot.classList.remove('empty');
    return '<!DOCTYPE html>\n' + clone.outerHTML;
  }

  function resizeFrame() {
    try {
      var doc = frame.contentDocument;
      if (!doc || !doc.documentElement) return;
      frame.style.height = Math.max(doc.documentElement.scrollHeight, 600) + 'px';
    } catch (e) { /* ignore */ }
  }

  /* ---------- persistence ---------- */

  function saveCurrent() {
    var name = getCurrentCopy();
    var html = cleanHtml();
    if (name) {
      var copy = getCopy(name) || {};
      copy.html = html;
      copy.updatedAt = Date.now();
      if (!copy.createdAt) copy.createdAt = Date.now();
      if (!saveCopy(name, copy)) return;
    } else {
      if (!setMain(html)) return;
    }
    setStatus('All changes saved · ' + new Date().toLocaleTimeString(), true);
  }

  function debounceSave() {
    clearTimeout(saveTimer);
    setStatus('Editing…');
    saveTimer = setTimeout(saveCurrent, 700);
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeFrame, 120);
  }

  function getVersions() {
    var name = getCurrentCopy() || '__main__';
    return getCopyVersions(name);
  }

  function setVersions(list) {
    var name = getCurrentCopy() || '__main__';
    setCopyVersions(name, list);
  }

  function snapshot(note) {
    var name = getCurrentCopy();
    var html = cleanHtml();
    if (name) {
      var copy = getCopy(name) || {};
      copy.html = html;
      copy.updatedAt = Date.now();
      if (!copy.createdAt) copy.createdAt = Date.now();
      saveCopy(name, copy);
      snapshotCopy(name, note || 'Manual save');
    } else {
      if (!setMain(html)) return;
      var list = getCopyVersions('__main__');
      list.unshift({ ts: Date.now(), note: note || 'Manual save', html: html });
      if (list.length > MAX_VERSIONS) list = list.slice(0, MAX_VERSIONS);
      setCopyVersions('__main__', list);
    }
    renderHistory();
    setStatus('Version saved · ' + new Date().toLocaleTimeString(), true);
  }

  function renderHistory() {
    var list = getVersions();
    historyList.innerHTML = '';
    if (!list.length) {
      historyList.innerHTML = '<div class="hist-empty">No saved versions yet.</div>';
      return;
    }
    list.forEach(function (item, i) {
      var row = document.createElement('div');
      row.className = 'hist-row';

      var meta = document.createElement('div');
      meta.className = 'hist-meta';
      var title = document.createElement('b');
      title.textContent = item.note || 'Version';
      var when = document.createElement('span');
      when.textContent = timeLabel(item.ts);
      meta.appendChild(title);
      meta.appendChild(when);

      var restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = 'Restore';
      restore.addEventListener('click', function () { restoreVersion(i); });

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'ghost';
      del.textContent = 'Delete';
      del.addEventListener('click', function () {
        var v = getVersions();
        v.splice(i, 1);
        setVersions(v);
        renderHistory();
      });

      row.appendChild(meta);
      row.appendChild(restore);
      row.appendChild(del);
      historyList.appendChild(row);
    });
  }

  function restoreVersion(index) {
    var list = getVersions();
    var item = list[index];
    if (!item) return;
    if (!window.confirm('Restore version from ' + timeLabel(item.ts) + '?\nYour current edits will be replaced.')) return;
    var name = getCurrentCopy();
    var html = item.html;
    if (name) {
      var copy = getCopy(name) || {};
      copy.html = html;
      copy.updatedAt = Date.now();
      if (!copy.createdAt) copy.createdAt = Date.now();
      if (!saveCopy(name, copy)) return;
    } else {
      if (!setMain(html)) return;
    }
    render(html);
    setStatus('Restored · ' + timeLabel(item.ts));
    historyPanel.classList.remove('open');
  }

  /* ---------- rendering / editing ---------- */

  function enableEditing() {
    var doc = frame.contentDocument;
    if (!doc || !doc.body) return;

    doc.body.classList.add('editing');
    doc.body.contentEditable = 'true';
    doc.body.spellcheck = false;

    var slot = doc.getElementById('signature-slot');
    if (slot && !slot.querySelector('img')) {
      slot.classList.add('empty');
      if (!slot.textContent.trim()) slot.textContent = 'Name & Signature';
    }

    doc.body.addEventListener('input', debounceSave);
    resizeFrame();
  }

  function render(html) {
    frame.onload = function () { enableEditing(); };
    frame.srcdoc = html;
  }

  /* ---------- signature ---------- */

  function addSignature(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var doc = frame.contentDocument;
      var slot = doc && doc.getElementById('signature-slot');
      if (!slot) return;
      slot.classList.remove('empty');
      slot.innerHTML = '';
      var img = doc.createElement('img');
      img.src = reader.result;
      img.alt = 'Signature';
      slot.appendChild(img);
      saveCurrent();
      setStatus('Signature added', true);
    };
    reader.readAsDataURL(file);
  }

  /* ---------- export ---------- */

  function exportHtml() {
    var name = getCurrentCopy();
    var html = cleanHtml();
    var blob = new Blob([html], { type: 'text/html' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name ? copyFilename(name, 'html') : 'Jeffin-Issac-Resume.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus('Exported ' + a.download, true);
  }

  function revertOriginal() {
    if (!window.confirm('Discard all edits and reload the original resume?')) return;
    snapshot('Before revert');
    render(originalHtml);
    saveCurrent();
    setStatus('Reverted to original');
  }

  /* ---------- toolbar wiring ---------- */

  document.getElementById('btnSave').addEventListener('click', function () { snapshot('Manual save'); });
  document.getElementById('btnHistory').addEventListener('click', function () {
    renderHistory();
    historyPanel.classList.toggle('open');
  });
  document.getElementById('btnSig').addEventListener('click', function () { sigInput.click(); });
  document.getElementById('btnExport').addEventListener('click', exportHtml);
  document.getElementById('btnRevert').addEventListener('click', revertOriginal);
  document.getElementById('btnPrint').addEventListener('click', printResume);
  document.getElementById('btnCopies').addEventListener('click', function () {
    renderCopyManager();
    copyManager.classList.toggle('open');
    historyPanel.classList.remove('open');
  });
  document.getElementById('btnCopyCreate').addEventListener('click', function () {
    createCopy(document.getElementById('copyNewName').value);
  });
  document.getElementById('btnCopyToMain').addEventListener('click', function () {
    switchCopy(null);
  });

  function endSession() {
    if (!window.confirm('End this resume session? You will need the passphrase again to re-enter.')) return;
    clearSession();
    render(originalHtml);
    gate.style.display = 'block';
    toolbar.classList.remove('open');
    historyPanel.classList.remove('open');
    copyManager.classList.remove('open');
    showView('gate');
    setStatus('Session ended');
  }

  [document.getElementById('btnDashboardLock'), document.getElementById('btnEditorLock'), document.getElementById('btnEditorLockSmall')].forEach(function (btn) {
    if (btn) btn.addEventListener('click', endSession);
  });

  document.getElementById('btnNewCopy').addEventListener('click', function () {
    showView('editor');
    document.getElementById('editorTitle').textContent = 'New Copy';
    document.getElementById('copyManager').classList.add('open');
    document.getElementById('copyNewName').focus();
  });

  document.getElementById('btnDashboardAssets').addEventListener('click', function () { showView('assets'); });
  document.getElementById('btnEditorAssets').addEventListener('click', function () { showView('assets'); });
  document.getElementById('btnEditorBack').addEventListener('click', function () { showView('dashboard'); });
  document.getElementById('btnAssetsBack').addEventListener('click', function () { showView('dashboard'); });

  // Asset uploads
  document.getElementById('photoUpload').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var preview = document.getElementById('photoPreview');
      var img = document.getElementById('photoPreviewImg');
      img.src = e.target.result;
      preview.classList.add('has-img');
      preview.classList.remove('empty');
      assetPut('photo', e.target.result);
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('signatureUpload').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      var preview = document.getElementById('signaturePreview');
      var img = document.getElementById('signaturePreviewImg');
      img.src = e.target.result;
      preview.classList.add('has-img');
      preview.classList.remove('empty');
      assetPut('signature', e.target.result);
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btnSetPhoto').addEventListener('click', function () {
    assetGet('photo').then(function (dataUrl) {
      if (!dataUrl) return;
      var doc = document.getElementById('resumeFrame').contentDocument;
      var box = doc && doc.getElementById('photoBox');
      var img = doc && doc.getElementById('photoImg');
      if (box && img) {
        img.src = dataUrl;
        box.classList.add('has-photo');
        saveCurrent();
        setStatus('Passport photo set on current copy');
      }
    });
  });

  document.getElementById('btnSetSignature').addEventListener('click', function () {
    assetGet('signature').then(function (dataUrl) {
      if (!dataUrl) return;
      var doc = document.getElementById('resumeFrame').contentDocument;
      var slot = doc && doc.getElementById('signature-slot');
      if (slot) {
        slot.classList.remove('empty');
        slot.innerHTML = '';
        var simg = doc.createElement('img');
        simg.src = dataUrl;
        simg.alt = 'Signature';
        slot.appendChild(simg);
        saveCurrent();
        setStatus('Signature set on current copy');
      }
    });
  });

  sigInput.addEventListener('change', function () {
    if (this.files && this.files[0]) addSignature(this.files[0]);
    this.value = '';
  });

  document.addEventListener('click', function (e) {
    if (historyPanel.classList.contains('open')) {
      if (historyPanel.contains(e.target)) return;
      if (document.getElementById('btnHistory').contains(e.target)) return;
      historyPanel.classList.remove('open');
    }
    if (copyManager.classList.contains('open')) {
      if (copyManager.contains(e.target)) return;
      if (document.getElementById('btnCopies').contains(e.target)) return;
      copyManager.classList.remove('open');
    }
  });

  function printResume() {
    try {
      saveCurrent();
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (e) { /* ignore */ }
  }

  /* ---------- unlock ---------- */

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var entered = input.value;
    if (!entered) return;
    error.style.display = 'none';

    var payload = window.RESUME_SECRET;
    if (!payload) {
      error.textContent = 'Resume data not loaded.';
      error.style.display = 'block';
      return;
    }

    try {
      passphrase = entered;
      originalHtml = await decrypt(payload, passphrase);

      // Persist decrypted resume in this session so returning to /resume
      // doesn't require re-entering the passphrase.
      saveSession(originalHtml);

      // Seed the main template store on first unlock.
      if (!getMain()) setMain(originalHtml);

      var name = getCurrentCopy();
      var html = null;
      if (name) {
        var copy = getCopy(name);
        if (copy) html = copy.html;
      }
      if (!html) html = originalHtml;

      render(html);

      gate.style.display = 'none';
      toolbar.classList.add('open');
      showView('dashboard');

      if (!getVersions().length) {
        var base = (name && getCopy(name)) ? getCopy(name).html : originalHtml;
        setVersions([{ ts: Date.now(), note: 'Original (decrypted)', html: base }]);
      }
      renderHistory();
      setStatus(html === originalHtml ? 'Showing original resume' : 'Loaded your saved edits');
    } catch (err) {
      error.textContent = 'Incorrect passphrase. Try again.';
      error.style.display = 'block';
      input.select();
    }
  });

  window.printResume = printResume;

  /* ---------- init ---------- */

  var session = loadSession();
  if (session) {
    originalHtml = session.html;
    render(originalHtml);
    gate.style.display = 'none';
    toolbar.classList.add('open');
    showView('dashboard');
    if (!getMain()) setMain(originalHtml);
    if (!getVersions().length) {
      setVersions([{ ts: Date.now(), note: 'Original (decrypted)', html: originalHtml }]);
    }
    renderHistory();
    setStatus('Session restored');
  } else {
    gate.style.display = 'block';
    input.focus();
  }

  input.focus();
})();
