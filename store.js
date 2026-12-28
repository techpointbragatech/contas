// Guarda os registos num ficheiro de um repositório privado do GitHub. Cada alteração é um commit, por isso há sempre histórico.
const LOJA = { repo: 'techpointbragatech/contas-da-loja', path: 'dados/registos.json' };

function createStore({ repo, path, fetch, token, onAuth = () => {} }) {
  const base = `https://api.github.com/repos/${repo}`;
  const fail = (code, texto) => Object.assign(new Error(texto), { code, texto });
  const bytes64 = b => { let r = ''; for (let i = 0; i < b.length; i += 8192) r += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(r); };
  const b64 = s => bytes64(new TextEncoder().encode(s)), unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
  const text = s => new TextDecoder().decode(unb64(s));

  async function api(url, options = {}) {
    let r;
    try {
      r = await fetch(base + url, { ...options, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token(), 'X-GitHub-Api-Version': '2022-11-28' } });
    } catch { throw fail('unavailable', 'Sem ligação à internet. Nada foi guardado, tenta outra vez.'); }
    if (r.status === 401) { onAuth(); throw fail('auth', 'A chave não é válida ou expirou.'); }
    if (r.status === 409 || r.status === 422) throw fail('conflict', 'Os registos mudaram noutro aparelho. Tenta outra vez.');
    if (r.status === 403 || r.status === 429) throw r.headers.get('x-ratelimit-remaining') === '0' || r.status === 429
      ? fail('unavailable', 'Demasiados pedidos ao GitHub. Espera uns minutos.')
      : fail('denied', 'A chave não pode alterar os registos. Precisa da permissão Contents em “Read and write”.');
    if (r.status === 404) throw fail('missing', 'A chave não dá acesso aos registos. Confirma que escolheste o repositório contas-da-loja.');
    if (!r.ok) throw fail('unavailable', 'O GitHub não respondeu bem. Tenta outra vez.');
    return r.json();
  }
  // Só funciona com o repositório privado, para os registos nunca ficarem à vista.
  async function check() {
    if ((await api('')).private !== true) throw fail('public', 'O repositório dos registos não está privado. Por segurança, a app não abre.');
  }
  async function load() {
    const f = await api(`/contents/${path}?ref=main`);
    const raw = f.content || !f.size ? f.content : (await api('/git/blobs/' + f.sha)).content;
    const list = JSON.parse(text(raw));
    if (!Array.isArray(list)) throw fail('unavailable', 'O ficheiro dos registos está danificado.');
    return { sha: f.sha, map: new Map(list.map(r => [r.id, r])) };
  }
  let line = Promise.resolve();
  const queue = run => line = line.then(run, run);
  const retry = async run => { for (let i = 0; ; i++) try { return await run(); } catch (e) { if (e.code !== 'conflict' || i >= 3) throw e; } };
  // Lê sempre a versão mais recente antes de gravar. Se outro aparelho gravou entretanto, repete.
  function change(edit, message) {
    return queue(async () => {
      await check();
      return retry(async () => {
        const { sha, map } = await load();
        edit(map);
        const body = '[\n' + [...map.values()].map(r => JSON.stringify(r)).join(',\n') + '\n]\n';
        await api('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message, sha, branch: 'main', content: b64(body) }) });
        return map;
      });
    });
  }
  // Fotos: um ficheiro por foto, com nome novo de cada vez, por isso nunca muda depois de criado.
  const putFile = (p, bytes) => queue(async () => { await check(); await retry(() => api('/contents/' + p, { method: 'PUT', body: JSON.stringify({ message: 'Guardar foto', branch: 'main', content: bytes64(bytes) }) })); });
  const getFile = async p => unb64((await api(`/contents/${p}?ref=main`)).content);
  const deleteFile = p => queue(() => retry(async () => { const { sha } = await api(`/contents/${p}?ref=main`); await api('/contents/' + p, { method: 'DELETE', body: JSON.stringify({ message: 'Apagar foto', sha, branch: 'main' }) }); }));
  return { check, load, change, putFile, getFile, deleteFile };
}

// A chave fica cifrada no aparelho com o código escolhido. O código nunca é guardado nem enviado.
const cipher = async (code, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
  await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const seal = async (text, code) => {
  const s = crypto.getRandomValues(new Uint8Array(16)), i = crypto.getRandomValues(new Uint8Array(12));
  return { s: [...s], i: [...i], c: [...new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: i }, await cipher(code, s), new TextEncoder().encode(text)))] };
};
const unseal = async (o, code) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(o.i) }, await cipher(code, Uint8Array.from(o.s)), Uint8Array.from(o.c)));

if (typeof module !== 'undefined') module.exports = { createStore, seal, unseal };
else if (!window.claude?.use) {
  const KEY = 'contas-da-loja:chave', PHOTOS = 'contas-da-loja:fotos', SEAL = 'contas-da-loja:cofre', TRIES = 'contas-da-loja:tentativas', LOCK = 5 * 60000, $ = id => document.getElementById(id);
  let key = null; try { key = localStorage.getItem(KEY); } catch {}
  const store = createStore({ ...LOJA, fetch: (...a) => fetch(...a), token: () => key, onAuth: () => { if (entered) { forget(); go(); } } });
  const forget = () => { try { [KEY, SEAL, TRIES].forEach(k => localStorage.removeItem(k)); } catch {} try { caches.delete(PHOTOS).catch(() => {}); } catch {} };
  const go = () => { document.body.dataset.leave = 1; location.reload(); }; // recarrega sem o aviso de formulário aberto
  let entered = false, regs = new Map(), listeners = [], last = '';
  const emit = map => {
    const now = JSON.stringify([...map]); regs = map;
    if (now === last) return; last = now;
    const s = { docs: [...map].map(([id, r]) => ({ id, data: () => { const { id: _, ...d } = r; return d; } })), metadata: { fromCache: false } };
    listeners.forEach(f => f(s));
  };
  let busy = 0;
  const pull = async () => { if (busy || document.hidden || !entered) return; busy++; try { const { map } = await store.load(); if (busy === 1) emit(map); } catch {} finally { busy--; } };
  const save = async (edit, m) => { busy++; try { emit(await store.change(edit, m)); } finally { busy--; } };
  const doc = (id = crypto.randomUUID()) => ({ id,
    set: d => save(m => m.set(id, { ...d, id }), 'Guardar registo'),
    delete: () => save(m => m.delete(id), 'Apagar registo') });
  const db = { collection: () => ({ doc, onSnapshot: f => { listeners.push(f); last = ''; emit(regs); } }) };
  // As fotos vistas ficam guardadas no aparelho até se sair. No máximo quatro pedidos de cada vez.
  const urls = new Map(), waiting = []; let active = 0;
  const slot = async run => { if (active >= 4) await new Promise(r => waiting.push(r)); active++; try { return await run(); } finally { active--; waiting.shift()?.(); } };
  const photos = {
    get(p) {
      if (!/^fotos\/[\w-]+\.jpg$/.test(p)) return Promise.reject(new Error('foto inválida'));
      if (!urls.has(p)) urls.set(p, slot(async () => {
        const box = await self.caches?.open(PHOTOS).catch(() => null), hit = await box?.match('./' + p).catch(() => null);
        const blob = hit ? await hit.blob() : new Blob([await store.getFile(p)], { type: 'image/jpeg' });
        if (!hit) box?.put('./' + p, new Response(blob)).catch(() => {});
        return URL.createObjectURL(blob);
      }).catch(e => { urls.delete(p); throw e; }));
      return urls.get(p);
    },
    async add(blob) { busy++; try { const p = `fotos/${crypto.randomUUID()}.jpg`; await store.putFile(p, new Uint8Array(await blob.arrayBuffer())); urls.set(p, Promise.resolve(URL.createObjectURL(blob))); return p; } finally { busy--; } },
    remove: p => store.deleteFile(p).catch(() => {}),
  };
  const downloads = { save: async ({ filename, data }) => {
    const file = new File([data], filename, { type: 'text/csv' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(e => { throw { code: e.name === 'AbortError' ? 'declined' : 'unavailable' }; });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } };

  async function enter(value) {
    key = value; await store.check(); const { map } = await store.load(); regs = map; entered = true;
    addEventListener('focus', pull); document.addEventListener('visibilitychange', pull); setInterval(pull, 60000);
  }
  // Ecrã de entrada. new: chave e código; first: já há chave, falta criar o código; locked: só o código; auto: aparelho memorizado, abre sozinho.
  const ready = () => new Promise(done => {
    let mode;
    const say = m => { $('gErr').textContent = m || ''; $('gErr').hidden = !m; };
    const show = (m, msg) => {
      mode = m; document.body.classList.add('locked'); $('gate').hidden = false;
      $('gNew').hidden = m !== 'new'; $('gForgot').hidden = m !== 'locked'; $('gCodeRow').hidden = $('gKeepRow').hidden = m === 'auto';
      $('gText').textContent = m === 'auto' ? 'A abrir os registos…' : m === 'new' ? 'Os registos estão no teu GitHub privado. Só tens de fazer isto uma vez neste aparelho.' : m === 'first' ? 'Escolhe um código para abrir a app neste aparelho.' : 'Escreve o teu código para abrir.';
      $('gCodeL').textContent = m === 'locked' ? 'Código' : 'Escolhe um código (4 ou mais caracteres)';
      $('gCode').autocomplete = m === 'locked' ? 'current-password' : 'new-password';
      $('gGo').textContent = m === 'auto' ? 'Tentar outra vez' : m === 'locked' ? 'Abrir' : 'Guardar e abrir'; say(msg);
    };
    const tries = () => { try { return JSON.parse(localStorage.getItem(TRIES)) || { n: 0, t: 0 }; } catch { return { n: 0, t: 0 }; } };
    $('gForm').onsubmit = async e => {
      e.preventDefault(); if ($('gGo').disabled) return;
      const code = $('gCode').value, typed = $('gKey').value.trim();
      if (mode === 'new') {
        if (!typed) return say('Cola aqui a tua chave.');
        if (!typed.startsWith('github_pat_')) return say('Usa uma chave “fine-grained”, que começa por github_pat_. As outras dão acesso a tudo.');
      }
      if (mode !== 'auto' && code.length < 4) return say(mode === 'locked' ? 'Escreve o teu código.' : 'O código precisa de 4 ou mais caracteres.');
      const old = tries(), left = old.n >= 5 ? Math.ceil((old.t + 30000 - Date.now()) / 1000) : 0;
      if (mode === 'locked' && left > 0) return say(`Demasiadas tentativas. Espera ${left} segundos.`);
      $('gGo').disabled = true; say();
      try {
        let k = mode === 'new' ? typed : key;
        if (mode === 'locked') {
          k = await unseal(JSON.parse(localStorage.getItem(SEAL)), code).catch(() => null);
          if (!k) { localStorage.setItem(TRIES, JSON.stringify({ n: old.n + 1, t: Date.now() })); $('gCode').value = ''; return say('Código errado.'); }
          localStorage.removeItem(TRIES);
        }
        await enter(k);
        if (mode === 'new' || mode === 'first') localStorage.setItem(SEAL, JSON.stringify(await seal(k, code)));
        // Memorizar: a chave fica neste aparelho e a app abre sem pedir o código, até se tocar em Bloquear.
        if (mode !== 'auto') { if ($('gKeep').checked) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); }
        $('gCode').value = $('gKey').value = ''; document.activeElement?.blur();
        document.body.classList.remove('locked'); $('gate').hidden = true; $('exit').hidden = $('lock').hidden = false; done();
      } catch (e) {
        if (e.code === 'auth' && mode !== 'new') { forget(); show('new', e.texto + ' Cria outra e cola-a aqui.'); }
        else { if (mode === 'auto') $('gText').textContent = 'Este aparelho está memorizado.'; say(e.texto || 'Não foi possível abrir os registos.'); }
      } finally { $('gGo').disabled = false; }
    };
    $('lock').onclick = async () => { if (!await window.perguntar('Bloquear a app?', 'Para voltares a entrar, vais precisar do teu código.', 'Bloquear', 'Cancelar')) return; try { localStorage.removeItem(KEY); } catch {} location.reload(); };
    $('exit').onclick = $('gForgot').onclick = async () => { if (await window.perguntar('Queres mesmo sair?', 'Vais precisar da chave do GitHub para voltar a entrar neste aparelho. Os registos não se perdem.', 'Sair', 'Cancelar')) { forget(); go(); } };
    let sealed = null; try { sealed = localStorage.getItem(SEAL); } catch {}
    show(sealed ? key ? 'auto' : 'locked' : key ? 'first' : 'new');
    if (mode === 'auto') return $('gForm').requestSubmit();
    // No iPhone, a app do ecrã principal guarda os dados à parte do Safari: convém instalar antes de pôr a chave.
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && !navigator.standalone && !sealed) { $('gForm').hidden = true; $('ios').hidden = false; $('iosGo').onclick = () => { $('ios').hidden = true; $('gForm').hidden = false; }; }
  });
  // Num aparelho não memorizado, volta a pedir o código depois de 5 minutos em segundo plano.
  let away = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (entered && away && Date.now() - away > LOCK && !localStorage.getItem(KEY)) go(); });

  // Ao abrir ou voltar à app, vê se há uma versão nova e recarrega. Nunca a meio de um formulário, e só uma vez por versão.
  const version = t => +(/app\.js\?v=(\d+)/.exec(t) || [])[1] || 0, mine = +(/\?v=(\d+)/.exec(document.currentScript.src) || [])[1] || 0;
  let checked = 0;
  const update = async () => {
    if (document.hidden || Date.now() - checked < 30000) return; checked = Date.now();
    try {
      const r = await fetch('index.html', { cache: 'reload' }); if (!r.ok) return;
      const v = version(await r.text());
      if (v <= mine || busy || document.querySelector('dialog[open]') || $('gKey').value || $('gCode').value || sessionStorage.getItem('versao') === String(v)) return;
      sessionStorage.setItem('versao', v); location.reload();
    } catch {}
  };
  $('ver').textContent = 'Versão ' + mine;
  update(); addEventListener('focus', update); addEventListener('pageshow', update); document.addEventListener('visibilitychange', update); setInterval(update, 300000);
  window.Loja = { ready, photos, change: save, use: async n => n === 'db' ? db : n === 'downloads' ? downloads : null };
}
