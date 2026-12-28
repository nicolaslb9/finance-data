// ===== N&J Budget — Caixinha (Sinking Funds) =====
// Fonte unica: categoria do tipo "provision" no orcamento + gastos lancados nela na aba Gastos.

function provItemOf(mk) { return (data[mk]?.budget||[]).find(b => b.type === 'provision'); }

// O que entrou, saiu e acumulou ate o mes mk. Estouro e coberto pela renda do mes, entao a caixinha nunca fica negativa.
function caixinhaUntil(mk) {
  let saldo = +(savings.sinkingPool?.carryover) || 0, out = {entrou:0, saiu:0, anterior:saldo, saldo};
  Object.keys(data).map(Number).sort((a,b)=>a-b).filter(k => k <= mk).forEach(k => {
    const p = provItemOf(k), txs = data[k].transactions||[];
    const usado = k === mk || txs.length > 0;   // mes sem nenhum uso nao acumula
    const entrou = p && usado ? (+p.budget||0) : 0;
    const saiu = p ? txs.filter(t => t.cat === p.id).reduce((s,t)=>s+(+t.amount||0),0) : 0;
    const anterior = saldo;
    saldo = Math.max(0, saldo + entrou - saiu);
    out = {entrou, saiu, anterior, saldo};
  });
  return out;
}

function ensureProvItem() {
  let p = provItemOf(currentMonth);
  if (!p) { p = {id:60, name:'Sinking Funds', type:'provision', budget:0}; md().budget.push(p); }
  return p;
}
function sfSetMonthly(val) {
  ensureProvItem().budget = Math.max(0, +val||0);
  render(); renderProvisions(); autoSave();
}
function sfAddExpense() {
  const p = ensureProvItem();
  md().transactions.unshift({id:newUid(), date:localToday(), cat:p.id, desc:'', amount:0});
  render(); renderProvisions(); autoSave();
}
function sfEditExpense(id, field, value) {
  const t = getTx(id); if (!t) return;
  t[field] = value;
  render(); renderProvisions(); autoSave();
}
function sfRemoveExpense(id) { removeTx(id); renderProvisions(); }
