/* One encrypted pending study snapshot per learner. The synchronous account
   record includes its pending marker, so a reload can repair a missed IDB write. */
(function () {
  'use strict';
  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('vocatech-offline', 1);
      const timeout = setTimeout(() => reject(Error('Storage unavailable')), 3000);
      request.onupgradeneeded = () => request.result.createObjectStore('pending');
      request.onerror = request.onblocked = () => { clearTimeout(timeout); reject(Error('Storage unavailable')); };
      request.onsuccess = () => {
        clearTimeout(timeout);
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  function transaction(db, mode, operation) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('pending', mode);
      const request = operation(tx.objectStore('pending'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function attach(owner, store, decrypt, check) {
    const name = 'vocatech_account_v1:' + owner;
    let db, timer, pending, degraded = false, recovered = false;
    let current = localStorage.getItem(name);
    const notify = () => window.dispatchEvent(new Event('vocatech-storage'));
    let copy;
    try {
      db = await openDatabase();
      copy = await transaction(db, 'readonly', records => records.get(owner));
    } catch (_) { degraded = true; }
    if (!check()) throw Error('Session changed');
    current = localStorage.getItem(name);
    if (current === null && copy) {
      // Authenticate both the account and the exact storage slot before recovery.
      const data = JSON.parse(decrypt(name, copy.snapshot));
      if ((data.pendingChange?.id || data.sync?.confirmed) !== copy.id) throw Error('Invalid recovery record');
      localStorage.setItem(name, copy.snapshot);
      current = copy.snapshot;
      recovered = true;
    }
    if (current) pending = JSON.parse(decrypt(name, current)).pendingChange;
    let confirmed = current && JSON.parse(decrypt(name,current)).sync?.confirmed;

    async function flush() {
      clearTimeout(timer);
      if (!pending && !confirmed) return;
      const snapshot = current, change = pending, revision=confirmed;
      try {
        if (!db) db = await openDatabase();
        if (snapshot !== localStorage.getItem(name)) return;
        await transaction(db, 'readwrite', records => records.put({
          id: change?.id || revision, kind: change ? 'study-snapshot' : 'confirmed', snapshot
        }, owner));
        degraded = false;
      } catch (_) {
        db = null;
        degraded = true;
      }
      notify();
    }
    if ((pending || confirmed) && copy?.snapshot !== current) flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    return {
      ...store,
      status() { return { pending: !!pending, degraded, recovered }; },
      retry: flush,
      setItem(slot, value) {
        if (slot !== name) return store.setItem(slot, value);
        if (localStorage.getItem(name) !== current) throw Error('Study data changed in another tab');
        const next = JSON.parse(value);
        current = store.setItem(name, value);
        pending = next.pendingChange;
        confirmed = next.sync?.confirmed;
        clearTimeout(timer);
        // Typing checkpoints are synchronous. Coalesce only the secondary copy.
        if (pending || confirmed) timer = setTimeout(flush, 180);
      }
    };
  }
  window.VocaOffline = { attach };
}());
