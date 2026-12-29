// ===== N&J Budget — GitHub Sync Module =====

let saveTimer = null;
function loadCfgUI() {
  document.getElementById('cfg-user').value = cfg.user||'';
  document.getElementById('cfg-repo').value = cfg.repo||DATA_REPO;
  document.getElementById('cfg-token').value = cfg.token||'';
}
function saveCfg() {
  cfg.user = document.getElementById('cfg-user').value.trim();
  cfg.repo = document.getElementById('cfg-repo').value.trim() || DATA_REPO;
  cfg.token = document.getElementById('cfg-token').value.trim();
  localStorage.setItem('finance_cfg', JSON.stringify(cfg));
}

function setSyncStatus(msg, cls) {
  const el = document.getElementById('sync-status');
  el.innerHTML = `<span class="sync-dot"></span>${msg}`;
  el.className = 'sync-pill ' + (cls||'');

  // Mobile badge in overview header
  const badge = document.getElementById('mobile-sync-badge');
  if (!badge) return;
  badge.hidden = cls === 'saved';   // so aparece quando ha algo a saber
  const states = {
    saved:   { emoji: '🟢', label: 'Sincronizado',   bg: '#f0fdf4', color: '#16a34a', border: '#bbf7d0' },
    saving:  { emoji: '🔄', label: 'Salvando…',       bg: '#fffbeb', color: '#d97706', border: '#fde68a' },
    error:   { emoji: '🔴', label: 'Erro no sync',    bg: '#fef2f2', color: '#dc2626', border: '#fecaca' },
    default: { emoji: '⚪', label: 'Sem conexão',      bg: '#f8fafc', color: '#94a3b8', border: '#e2e8f0' },
  };
  const s = states[cls] || states.default;
  badge.innerHTML = `<span style="
    display:inline-flex;align-items:center;gap:5px;
    background:${s.bg};border:1px solid ${s.border};
    border-radius:20px;padding:4px 10px;
    font-size:12px;font-weight:500;color:${s.color};
    font-family:'Figtree',sans-serif;
  ">${s.emoji} <span class="badge-label">${s.label}</span></span>`;
}

function friendlyError(e) {
  if (e.status === 401) return 'Chave inválida, apagada ou vencida. Cole uma chave nova.';
  if (e.status === 403) return 'A chave não tem permissão. Ela precisa de Contents: Read and write.';
  if (e.status === 404) return 'Dados não encontrados. Confira se a chave tem acesso ao repositório ' + cfg.repo + '.';
  return e.message;
}
async function githubRequest(method, path, body) {
  if (!cfg.user || !cfg.token) throw new Error('Configure usuário e token');
  const url = `https://api.github.com/repos/${cfg.user}/${cfg.repo}/contents/${path}`;
  const headers = { 'Authorization': 'token '+cfg.token, 'Content-Type': 'application/json', 'Accept': 'application/vnd.github.v3+json' };
  const opts = { method, headers, cache: 'no-store' };  // nunca usar copia antiga do navegador
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(url, opts);
  if (!res.ok) { const e = await res.json().catch(()=>({message:res.statusText})); const err = new Error(e.message||res.statusText); err.status = res.status; throw err; }
  return res.json();
}

// ── Codificacao: le UTF-8 corretamente e grava so ASCII (acentos viram \\uXXXX) ──
function decodeB64(b64) {
  const bin = atob(b64.replace(/\n/g,''));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}
function toAsciiJson(obj) {
  return JSON.stringify(obj,null,2).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4,'0'));
}

// ── Merge de 3 vias: junta edicoes de dois aparelhos em vez de um apagar o outro ──
// b = ultima versao em comum, l = este aparelho, r = nuvem. No mesmo campo, vale o deste aparelho.
function merge3(b, l, r) {
  const eq = (x,y) => JSON.stringify(x) === JSON.stringify(y);
  if (eq(l,r) || eq(r,b)) return l;
  if (eq(l,b)) return r;
  if (l === undefined) return r;   // apagado aqui mas editado la: preserva
  if (r === undefined) return l;
  const isIdArr = x => Array.isArray(x) && x.every(e => e && typeof e === 'object' && e.id != null);
  if (isIdArr(l) && isIdArr(r)) {
    const find = (arr,id) => (Array.isArray(arr)?arr:[]).find(e => e.id === id);
    const ids = [...new Set([...l,...r].map(e => e.id))];
    return ids.map(id => merge3(find(b,id), find(l,id), find(r,id))).filter(e => e !== undefined);
  }
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  if (isObj(l) && isObj(r)) {
    const out = {};
    new Set([...Object.keys(l),...Object.keys(r)]).forEach(k => {
      const v = merge3(isObj(b)?b[k]:undefined, l[k], r[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  return l;
}
const clone = x => JSON.parse(JSON.stringify(x));
function snapshot() { return clone({data:dataToSave(), savings}); }
let syncBase = null;   // ultima versao igual a da nuvem
let lastSyncAt = 0;

function persistLocal() {
  localStorage.setItem('finance_data',JSON.stringify(dataToSave()));
  localStorage.setItem('finance_savings',JSON.stringify(savings));
}
function applyState(state) {
  data = state.data; savings = state.savings; autoMonths = {};
  ensureMonth(currentMonth);
  persistLocal();
}
function setBase(state) {
  syncBase = clone(state); lastSyncAt = Date.now();
  localStorage.setItem('finance_base', JSON.stringify(syncBase));
}
function setDirty(v) {
  window._unsavedChanges = v;
  if (v) localStorage.setItem('finance_dirty','1'); else localStorage.removeItem('finance_dirty');
}
async function fetchCloud() {
  const file = await githubRequest('GET','data.json');
  const json = JSON.parse(decodeB64(file.content));
  if (!json.data || !json.savings || !Object.keys(json.data).length) throw new Error('data.json da nuvem está vazio ou inválido');
  return { state:{data:json.data, savings:json.savings}, file };
}

async function loadFromGithub(quiet) {
  if (!cfg.user||!cfg.token) {
    const s = document.getElementById('cfg-status');
    if (s) s.textContent='Configure o GitHub primeiro';
    return;
  }
  if (saving) return;
  if (!quiet) setSyncStatus('carregando…','saving');
  try {
    const { state } = await fetchCloud();
    if (saving) return;
    let pending = localStorage.getItem('finance_dirty') === '1';
    if (pending && !syncBase) { try { syncBase = JSON.parse(localStorage.getItem('finance_base')); } catch(e){} }
    pending = pending && !!syncBase;
    // Edicoes que ainda nao subiram sao juntadas com a nuvem, nao descartadas
    const next = pending ? merge3(syncBase, snapshot(), state) : state;
    const changed = JSON.stringify(next) !== JSON.stringify(snapshot());
    applyState(clone(next));
    setBase(state);
    window._loadComplete = true;
    syncMonthSelectors();
    if (changed || !quiet) { render(); if (document.getElementById('section-provisions').classList.contains('active')) renderProvisions(); }
    setSyncStatus('sincronizado ✓','saved');
    const cfgStatusEl = document.getElementById('cfg-status');
    if (cfgStatusEl) cfgStatusEl.textContent='✓ Dados carregados do GitHub';
    if (!quiet) showAutoConnectToast();
    if (pending) autoSave(); else setDirty(false);
  } catch(e) {
    console.error('[LOAD]', e);
    setSyncStatus([401,403,404].includes(e.status) ? 'problema na chave — veja Configurações' : 'sem conexão — edições ficam neste aparelho','error');
    document.getElementById('cfg-status').textContent='✗ '+friendlyError(e);
  }
}

let saving = false, saveAgain = false;
async function saveToGithub() {
  if (!cfg.user||!cfg.token) { showTab('settings'); return; }
  if (saving) { saveAgain = true; return; }
  if (!window._loadComplete) { await loadFromGithub(); if (!window._loadComplete) { updateSaveButton('error'); return; } }
  if (!data || Object.keys(dataToSave()).length === 0) {
    setSyncStatus('⚠ dados vazios, save bloqueado','error');
    return;
  }
  clearTimeout(saveTimer);
  saving = true;
  setSyncStatus('salvando…','saving');
  try {
    for (let attempt = 1; ; attempt++) {
      const { state: remote, file } = await fetchCloud();
      const sent = snapshot();
      const merged = clone(merge3(syncBase || remote, sent, remote));
      if (JSON.stringify(merged) !== JSON.stringify(remote)) {
        await dailyBackup(file.content);
        try {
          await githubRequest('PUT','data.json',{ message:'update '+new Date().toISOString(), content: btoa(toAsciiJson(merged)), sha: file.sha });
        } catch(e) {
          if ((e.status === 409 || e.status === 422) && attempt < 4) continue;  // outro aparelho salvou no meio: refaz o merge
          throw e;
        }
      }
      const now = snapshot();
      const editedMeanwhile = JSON.stringify(now) !== JSON.stringify(sent);
      const next = editedMeanwhile ? merge3(sent, now, merged) : merged;
      const changedHere = JSON.stringify(next) !== JSON.stringify(now);
      setBase(merged);
      if (changedHere) { applyState(clone(next)); syncMonthSelectors(); render(); } else persistLocal();
      setDirty(editedMeanwhile);
      if (editedMeanwhile) saveAgain = true;
      break;
    }
    const t = new Date();
    localStorage.setItem('last_save_time', t.toISOString());
    setSyncStatus('salvo ✓', 'saved');
    updateSaveButton('saved', t);
  } catch(e) {
    console.error('[SAVE]', e);
    setDirty(true);
    setSyncStatus('⚠ não salvo na nuvem','error');
    document.getElementById('cfg-status').textContent='✗ '+friendlyError(e);
    updateSaveButton('error');
    saveAgain = false;
  } finally {
    saving = false;
    if (saveAgain) { saveAgain = false; clearTimeout(saveTimer); saveTimer = setTimeout(saveToGithub, 800); }
  }
}

// Uma copia por dia em data.json.bak (cada save ja fica no historico do GitHub)
async function dailyBackup(content) {
  if (localStorage.getItem('last_backup_day') === localToday()) return;
  try {
    let sha; try { sha = (await githubRequest('GET','data.json.bak')).sha; } catch(e){}
    const body = { message:'backup '+localToday(), content: content.replace(/\n/g,'') };
    if (sha) body.sha = sha;
    await githubRequest('PUT','data.json.bak',body);
    localStorage.setItem('last_backup_day', localToday());
  } catch(e) { /* backup nunca bloqueia o save */ }
}

function updateSaveButton(state, time) {
  const btn = document.getElementById('floating-save-btn');
  if (!btn) return;
  if (state === 'saving') {
    btn.innerHTML = '<span class="save-spinner"></span> Salvando…';
    btn.style.background = '#f59e0b'; btn.style.borderColor = '#f59e0b';
  } else if (state === 'saved') {
    const t = time ? time.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : '';
    btn.innerHTML = '✓ Salvo ' + t;
    btn.style.background = '#16a34a'; btn.style.borderColor = '#16a34a';
    setTimeout(() => {
      btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8 1v10M4 7l4 4 4-4M2 14h12"/></svg> Salvar agora';
      btn.style.background = 'var(--accent)'; btn.style.borderColor = 'var(--accent)';
    }, 2500);
  } else if (state === 'error') {
    btn.innerHTML = '⚠ Erro — toque p/ tentar';
    btn.style.background = '#dc2626'; btn.style.borderColor = '#dc2626';
  }
}

function autoSave() {
  if (!data || Object.keys(data).length === 0) return;
  // Sempre guarda neste aparelho primeiro
  persistLocal();
  setDirty(true);
  if (!cfg.user || !cfg.token) { setSyncStatus('só local — configure GitHub','error'); return; }
  if (!window._loadComplete) { setSyncStatus('aguardando conexão…','error'); return; }
  setSyncStatus('salvando…','saving');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveToGithub,1500);
}

// Ao voltar para o app ou recuperar a internet: busca o que o outro aparelho salvou
function refreshFromCloud() {
  if (document.hidden || saving || !cfg.token) return;
  if (window._loadComplete && window._unsavedChanges) { saveToGithub(); return; }
  if (!window._loadComplete || Date.now() - lastSyncAt > 60000) loadFromGithub(true);
}
document.addEventListener('visibilitychange', refreshFromCloud);
window.addEventListener('online', refreshFromCloud);

function generateWeeklyReport() {
  const reportObj = { html: buildWeeklyReport(), week: getWeekLabel() + ' · ' + monthShort(currentMonth), generatedAt: new Date().toISOString(), local: true, v: 2 };
  localStorage.setItem('finance_weekly_report', JSON.stringify(reportObj));
  renderWeeklyReport(reportObj);
}

function loadWeeklyReport() {
  try {
    const r = JSON.parse(localStorage.getItem('finance_weekly_report'));
    if (r && r.v === 2) renderWeeklyReport(r);
  } catch(e) {}
}

// ── Local push notification scheduling ─────────────────────────────────────
async function tryAutoLoad() {
  if (!cfg.user || !cfg.token) {
    setSyncStatus('aparelho não conectado','error');
    showTab('settings');
    document.getElementById('cfg-status').textContent = 'Cole a chave deste aparelho e clique em Conectar.';
    return;
  }
  await loadFromGithub();   // so libera saves se der certo
}

// ===== UI helpers (FAB) =====

// Show FAB only on mobile and only on transactions tab


// Warn before leaving if there are unsaved cloud changes
window.addEventListener('beforeunload', (e) => {
  if (window._unsavedChanges) {
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
});
