/* Account UI. Supabase Auth owns credentials and sessions; study storage
   is selected once per page load, never reassigned under a live practice. */
(function () {
  'use strict';
  const config = window.VocaAuthConfig || {};
  const el = id => document.getElementById('account-' + id);
  let client, user, url, storageKey, mode, busy = false, leaving = false;
  let verified = false, pendingVerification;
  const screens = {
    login: ['Sign in', 'Use your verified email and password.', ['email', 'password']],
    invite: ['Accept invitation', 'Registration is private. Enter the code sent to your invited email and choose a password.', ['email', 'code', 'new', 'confirm']],
    forgot: ['Send reset code', 'Request a one-time email code to reset your password.', ['email']],
    recovery: ['Enter reset code', 'Use the code from your password reset email.', ['email', 'code', 'new', 'confirm']],
    profile: ['Edit display name', 'This name is saved to your Supabase account.', ['name']],
    password: ['Change password', 'Confirm your current password before changing it.', ['password', 'new', 'confirm']],
    delete: ['Delete account', 'This permanently deletes your online account and cloud data. Export your study JSON first. Local copies stay on this device but will no longer be available through sign-in. Type DELETE to confirm.', ['password', 'delete']]
  };
  const fields = {
    email: ['Email', 'email', 'username'],
    password: ['Password', 'password', 'current-password'],
    code: ['Email verification code', 'text', 'one-time-code'],
    new: ['New password (12+ characters)', 'password', 'new-password'],
    confirm: ['Confirm new password', 'password', 'new-password'],
    name: ['Display name', 'text', 'nickname'],
    delete: ['Type DELETE', 'text', 'off']
  };
  function message(text, error) {
    el('message').textContent = text;
    el('message').className = 'inline-msg' + (text ? error ? ' error' : ' success' : '');
  }
  function button(action, label) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = action === 'delete' ? 'btn danger' : action === 'login' ? 'btn primary' : 'btn';
    b.id = 'account-' + action;
    b.textContent = label || screens[action][0];
    b.onclick = () => action === 'logout' ? run(logout) : show(action);
    el('actions').appendChild(b);
  }
  function status() {
    const name = user?.user_metadata?.display_name;
    const identity = user ? (typeof name === 'string' && name ? name + ' · ' : '') + user.email : 'Guest';
    el('state').textContent = identity +
      (!navigator.onLine ? ' · Offline' : user && !verified ? ' · Session verification pending' : '') +
      ' · Guest and account study data are separate.';
  }
  function show(next, email) {
    mode = next;
    pendingVerification = null;
    el('actions').replaceChildren();
    el('fields').replaceChildren();
    el('form').classList.toggle('hidden', !mode);
    message('');
    status();
    if (!mode) {
      if (user) {
        button('profile'); button('password'); button('logout', 'Sign out'); button('delete');
      } else {
        button('login'); button('invite'); button('forgot', 'Forgot password?'); button('recovery');
      }
      return;
    }
    const [title, help, names] = screens[mode];
    el('heading').textContent = title;
    el('help').textContent = help;
    el('submit').textContent = mode === 'invite' ? 'Verify and register' : mode === 'recovery' ? 'Reset password' : title;
    el('submit').className = mode === 'delete' ? 'btn danger-solid' : 'btn primary';
    for (const key of names) {
      const [label, type, autocomplete] = fields[key];
      const wrap = document.createElement('label');
      wrap.className = 'field';
      wrap.textContent = label;
      const input = document.createElement('input');
      input.id = 'account-input-' + key;
      input.className = 'input';
      input.type = type;
      input.autocomplete = autocomplete;
      input.required = true;
      if (key === 'email') input.value = email || '';
      if (key === 'code') { input.inputMode = 'numeric'; input.pattern = '[0-9]{6,10}'; }
      if (key === 'new') input.minLength = 12;
      if (key === 'name') { input.value = user.user_metadata?.display_name || ''; input.maxLength = 80; }
      if (key === 'delete') input.pattern = 'DELETE';
      wrap.appendChild(input);
      el('fields').appendChild(wrap);
    }
    el('fields').querySelector('input').focus();
  }
  function errorText(error) {
    if (error.safe) return error.safe;
    if (!navigator.onLine || error.name === 'AuthRetryableFetchError' || error instanceof TypeError) {
      return 'Unable to reach Supabase. Check your connection and try again. Local progress is unchanged.';
    }
    if (error.status === 429) return 'Too many attempts. Wait before trying again.';
    if (error.code === 'email_not_confirmed') return 'Verify your invited email before signing in.';
    if (error.code === 'weak_password' || error.code === 'same_password') return 'Choose a different, stronger password with at least 12 characters.';
    if (error.code === 'otp_expired' || error.code === 'otp_disabled') return 'Invalid or expired code. Request a new code or invitation.';
    if (mode === 'login' || error.code === 'invalid_credentials') return 'Incorrect email or password.';
    return 'Account request failed. Check your details and try again. Local progress is unchanged.';
  }
  function fail(text) { throw { safe: text }; }
  function unwrap(result) {
    if (result.error) throw result.error;
    return result.data;
  }
  function reload() {
    if (leaving) return;
    leaving = true;
    document.documentElement.style.display = 'none';
    document.body.inert = true;
    document.querySelectorAll('textarea,input:not([type=radio]):not([type=checkbox])').forEach(field => field.value = '');
    location.reload();
  }
  // Keep the unlock key in the same atomic storage record as the SDK session.
  // It never enters the SDK, JWT, profile, backups or another login session.
  function sessionId(session) {
    try {
      const raw = session.access_token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
      const claims = JSON.parse(atob(raw));
      if (claims.sub === session.user.id && claims.session_id) return claims.session_id;
    } catch (_) { /* missing or malformed session */ }
    return null;
  }
  function storedSession() {
    try { return JSON.parse(localStorage.getItem(storageKey)); } catch (_) { return null; }
  }
  const sessionStorageAdapter = {
    getItem(key) {
      if (key !== storageKey) return localStorage.getItem(key);
      const data = storedSession();
      if (!data) return null;
      delete data.studyKey;
      return JSON.stringify(data);
    },
    setItem(key, value) {
      if (key === storageKey) {
        const previous = storedSession(), next = JSON.parse(value);
        delete next.studyKey;
        if (previous?.studyKey && sessionId(next) && sessionId(next) === sessionId(previous)) {
          next.studyKey = previous.studyKey;
        }
        value = JSON.stringify(next);
      }
      localStorage.setItem(key, value);
    },
    removeItem(key) { localStorage.removeItem(key); }
  };
  function watchSession(id) {
    function check() {
      if (id !== sessionId(storedSession())) reload();
      return !leaving;
    }
    window.addEventListener('storage', event => {
      if (!event.key || event.key === storageKey) check();
    });
    window.addEventListener('focus', check);
    window.addEventListener('pagehide', () => { document.documentElement.style.visibility = 'hidden'; });
    window.addEventListener('pageshow', () => {
      if (check()) document.documentElement.style.visibility = '';
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) document.documentElement.style.visibility = 'hidden';
      else if (check()) document.documentElement.style.visibility = '';
    });
    return check;
  }
  const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  function encode(bytes) {
    let raw = '';
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(raw);
  }
  async function accountStore(session, check) {
    const saved = storedSession();
    if (!sessionId(session) || !check()) throw Error();
    let key = saved.studyKey;
    if (!key) {
      const response = await window.fetch(url + '/functions/v1/study-key', {
        method: 'POST', cache: 'no-store', redirect: 'error',
        headers: { apikey: config.publishableKey, Authorization: 'Bearer ' + session.access_token }
      });
      if (!response.ok) throw Error();
      const issued = await response.json();
      if (issued.id !== session.user.id || decode(issued.key).length !== 32 || !check()) throw Error();
      key = issued.key;
      localStorage.setItem(storageKey, JSON.stringify({ ...storedSession(), studyKey: key }));
    }
    const secret = decode(key), encoder = new TextEncoder();
    const cipher = (name, nonce) => window.VocaAuthSDK.xchacha20poly1305(secret, nonce, encoder.encode(name));
    function decrypt(name, value) {
      if (!value.startsWith('vt1:')) throw Error();
      const nonce = decode(value.slice(4, 36));
      return new TextDecoder().decode(cipher(name, nonce).decrypt(decode(value.slice(36))));
    }
    const store = {
      setItem(name, value) {
        if (!check()) throw Error();
        const nonce = crypto.getRandomValues(new Uint8Array(24));
        const sealed = cipher(name, nonce).encrypt(encoder.encode(value));
        const valueToSave = 'vt1:' + encode(nonce) + encode(sealed);
        localStorage.setItem(name, valueToSave);
        return valueToSave;
      },
      getItem(name) {
        if (!check()) throw Error();
        const value = localStorage.getItem(name);
        if (value === null) return null;
        return decrypt(name, value);
      },
      removeItem(name) {
        if (!check()) throw Error();
        localStorage.removeItem(name);
      }
    };
    // Upgrade only the signed-in owner's Phase 5 records. Never inspect guest data.
    for (const prefix of ['vocatech_account_v1:', 'vocatech_restore_v2:', 'vocatech_ui_v1:']) {
      const name = prefix + session.user.id;
      const raw = localStorage.getItem(name);
      if (raw === null) continue;
      if (raw.startsWith('vt1:')) store.getItem(name); // Refuse a wrong key before any app writes.
      else {
        if (!confirm('Encrypt this account’s existing local study or restore data for ' + session.user.email + '? Guest data will stay separate.')) throw Error();
        store.setItem(name, raw);
      }
    }
    store.rpc = async function (name, args) {
      if (!check()) throw Error('Session changed');
      const active = unwrap(await client.getSession()).session;
      if (!check() || sessionId(active)!==sessionId(session)) throw Error('Session changed');
      const controller = new AbortController();
      const timeout = setTimeout(()=>controller.abort(),10000);
      try {
        const response = await window.fetch(url + '/rest/v1/rpc/' + name, {
          method:'POST', cache:'no-store', redirect:'error', signal:controller.signal,
          headers:{apikey:config.publishableKey,Authorization:'Bearer '+active.access_token,'Content-Type':'application/json'},
          body:JSON.stringify(args)
        });
        const result=await response.json();
        if (!check()) throw Error('Session changed');
        if (!response.ok) throw Object.assign(Error('Request rejected'),{code:result?.code});
        return result;
      } finally { clearTimeout(timeout); }
    };
    return window.VocaOffline.attach(session.user.id, store, decrypt, check);
  }
  function newClient(persist) {
    return new window.VocaAuthSDK.AuthClient({
      url: url + '/auth/v1', headers: { apikey: config.publishableKey },
      ...(persist ? { storage: sessionStorageAdapter } : {}),
      storageKey: persist ? storageKey : storageKey + '-verification-' + crypto.randomUUID(),
      persistSession: persist, autoRefreshToken: persist, detectSessionInUrl: false
    });
  }
  async function logout() {
    // Local scope removes the SDK session even if remote revocation is offline.
    document.documentElement.style.visibility = 'hidden';
    const { error } = await client.signOut({ scope: 'local' });
    if (error && localStorage.getItem(storageKey)) {
      document.documentElement.style.visibility = '';
      throw error;
    }
    reload();
  }
  async function run(operation) {
    if (busy || leaving) return;
    busy = true;
    el('panel').querySelectorAll('button').forEach(b => b.disabled = true);
    message('Please wait…');
    try {
      if (!navigator.onLine && operation !== logout) fail('You are offline. Reconnect to manage your account. Study progress is unchanged.');
      await operation();
    } catch (err) {
      message(errorText(err), true);
    } finally {
      busy = false;
      el('panel').querySelectorAll('button').forEach(b => b.disabled = false);
      el('fields').querySelectorAll('input[type=password]').forEach(input => input.value = '');
    }
  }
  async function submit() {
    const input = key => el('input-' + key)?.value || '';
    const email = input('email').trim();
    const password = input('password');
    const replacement = input('new');
    if (replacement !== input('confirm')) fail('New passwords do not match.');
    if (mode === 'login') {
      // Do not switch namespaces if the current browser cannot persist a session.
      try { localStorage.setItem(storageKey + '-probe', '1'); localStorage.removeItem(storageKey + '-probe'); }
      catch (_) { fail('Browser storage is unavailable. Export your local progress before signing in.'); }
      const data = unwrap(await client.signInWithPassword({ email, password }));
      if (!data.user?.email_confirmed_at || !data.session) {
        await client.signOut({ scope: 'local' });
        fail('Verify your email before signing in.');
      }
      reload();
    } else if (mode === 'forgot') {
      unwrap(await client.resetPasswordForEmail(email));
      show('recovery', email);
      message('If the account exists, check your email for the reset code.');
    } else if (mode === 'invite' || mode === 'recovery') {
      // Keep the temporary verification session out of the persistent login.
      if (!pendingVerification) {
        const temp = newClient(false);
        const data = unwrap(await temp.verifyOtp({ email, type: mode, token: input('code').trim() }));
        if (!data.session || !data.user?.email_confirmed_at) fail('Email verification failed.');
        pendingVerification = temp;
        el('input-email').readOnly = el('input-code').readOnly = true;
      }
      unwrap(await pendingVerification.updateUser({ password: replacement }));
      await pendingVerification.signOut({ scope: 'local' });
      show('login', email);
      message('Email verified and password saved. Sign in to continue.');
    } else {
      const current = unwrap(await client.getUser()).user;
      if (!current || current.id !== user.id) fail('Session changed. Reload and sign in again.');
      if (mode === 'profile') {
        const name = input('name').trim();
        if (!name) fail('Enter a display name.');
        user = unwrap(await client.updateUser({ data: { display_name: name } })).user;
        show();
        message('Display name saved.');
        return;
      }
      const temp = newClient(false);
      const login = await temp.signInWithPassword({ email: current.email, password });
      if ([400, 401, 422].includes(login.error?.status)) fail('Incorrect email or password.');
      const fresh = unwrap(login);
      if (fresh.user?.id !== current.id || !fresh.session) fail('Reauthentication failed.');
      try {
        if (mode === 'password') {
          unwrap(await client.updateUser({ password: replacement, current_password: password }));
          show();
          message('Password updated.');
        } else if (mode === 'delete' && input('delete') === 'DELETE') {
          const response = await window.fetch(url + '/functions/v1/delete-account', {
            method: 'POST', redirect: 'error', headers: { apikey: config.publishableKey,
              Authorization: 'Bearer ' + fresh.session.access_token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ confirmation: 'DELETE' }), cache: 'no-store'
          });
          if (response.status !== 204) fail('Account deletion was not confirmed. Check your connection or contact the administrator.');
          await logout();
        }
      } finally {
        await temp.signOut({ scope: 'local' });
      }
    }
  }
  async function verify() {
    status();
    if (leaving || !user || !navigator.onLine) return;
    const expected=sessionId(storedSession());
    try {
      const result = await client.getUser();
      if (leaving || sessionId(storedSession())!==expected) return reload();
      if ([401,403].includes(result.error?.status) ||
          ['session_not_found','user_not_found','user_banned'].includes(result.error?.code)) return logout();
      const identity = unwrap(result).user;
      if (!identity?.email_confirmed_at || identity.is_anonymous ||
          identity.role!=='authenticated' || identity.id !== user.id) return logout();
      user = identity;
      verified = true;
    } catch (_) {
      verified = false;
    }
    status();
  }
  async function connect(init) {
    client = newClient(true);
    // Do not wait for the SDK's token-refresh retries to open offline study.
    // Online account operations still use the SDK and require verification.
    const offline = !navigator.onLine && storedSession();
    const { data, error } = offline?.studyKey && sessionId(offline)
      ? { data: { session: offline } } : await client.getSession();
    // A retryable refresh failure can leave the offline session intact.
    // Only its existing encrypted workspace may be opened without the network.
    const cached = storedSession();
    const session = data.session || (error && cached?.studyKey && sessionId(cached) ? cached : null);
    user = session?.user;
    if (user && (!user.email_confirmed_at || user.is_anonymous)) {
      await client.signOut({ scope: 'local' });
      user = null;
    }
    el('cancel').onclick = () => show();
    el('form').onsubmit = event => { event.preventDefault(); run(submit); };
    const check = watchSession(sessionId(session || cached));
    client.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' || leaving) return;
      if (busy || !check()) return;
      if ((session?.user.id || null) !== (user?.id || null)) reload();
      else if (session) { user = session.user; status(); }
    });
    window.addEventListener('online', verify);
    window.addEventListener('offline', status);
    function openWorkspace(store) {
      if (!check()) return;
      show();
      if (error) message(errorText(error), true);
      init(user?.id, store, user?.email);
    }
    if (user) {
      try {
        // Check for explicit revocation before displaying decrypted data.
        // A transport failure still permits the existing offline workspace.
        await verify();
        if (!check()) return;
        // Two tabs can observe the same first login. Serialize the snapshot
        // read through the first synchronous save, which uses a fresh nonce.
        const open = async () => openWorkspace(await accountStore(session, check));
        if (navigator.locks) {
          await navigator.locks.request('vocatech-init:' + session.user.id, open);
        } else {
          await open();
        }
        return;
      } catch (_) {
        if (leaving) return;
        const panel = el('panel');
        document.body.replaceChildren(panel);
        el('state').textContent = 'Study data locked. Check your connection and account configuration. Your saved progress is unchanged.';
        button('logout', 'Sign out');
        const retry = document.createElement('button');
        retry.className = 'btn primary';
        retry.textContent = 'Retry';
        retry.onclick = reload;
        el('actions').appendChild(retry);
        return;
      }
    }
    openWorkspace();
  }
  function start(init) {
    let started = false;
    function ready(id, store, email) {
      if (started) return;
      started = true;
      init(id, store, email);
    }
    function guest() {
      if (started) return;
      el('state').textContent = 'Guest · Study data stays in this browser. Invitation-only accounts are unavailable on this installation.';
      ready();
    }
    if (!config.url || !config.publishableKey || !window.isSecureContext || location.protocol === 'file:') return guest();
    try {
      const project = new URL(config.url);
      if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey) ||
          (project.protocol !== 'https:' && !(project.protocol === 'http:' && ['127.0.0.1','localhost'].includes(project.hostname)))) return guest();
      url = project.origin;
      storageKey = 'vocatech_auth_v1:' + project.host;
      const script = document.createElement('script');
      script.src = 'auth-sdk.js';
      script.onerror = guest;
      script.onload = () => connect(ready).catch(guest);
      document.head.appendChild(script);
    } catch (_) { guest(); }
  }
  window.VocaAuth = { start };
}());
