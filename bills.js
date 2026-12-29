// ===== N&J Budget — Contas do mes =====
// Nada e cadastrado aqui: as contas sao as categorias "fixed" e "debt" do orcamento, as transferencias sao as "savings",
// e o que esta pago vem dos gastos lancados. O valor de um toque em "Paguei" e aprendido com os ultimos pagamentos.

const BILL_TYPES = ['fixed','debt'];
const BILL_TOLERANCE = 0.10;   // ate 10% de diferenca entre dois meses ainda conta como "mesmo valor"

function billPayments(id, mk) { return (data[mk]?.transactions||[]).filter(t => t.cat === id && +t.amount > 0); }
function sumAmounts(list) { return Math.round(list.reduce((s,t) => s + (+t.amount||0), 0) * 100) / 100; }
function near(a, b, tol) { return Math.abs(a-b) <= Math.max(a,b) * tol; }

// Cobrancas do ultimo mes pago (ex: seguro do carro = 2). Só sao "stable" se o mes anterior a ele foi igual e batem com o orcamento
function billPattern(b, mk) {
  const past = Object.keys(data).map(Number).filter(k => k < mk && billPayments(b.id, k).length).sort((x,y) => y-x);
  if (!past.length) return { parts: [], stable: false, day: null };
  const asParts = k => billPayments(b.id, k).map(t => ({ desc: t.desc||'', amount: +t.amount })).sort((x,y) => x.amount - y.amount);
  const last = asParts(past[0]), prev = past[1] !== undefined ? asParts(past[1]) : null;
  const same = l => l.length === last.length && last.every((p,i) => near(p.amount, l[i].amount, BILL_TOLERANCE));
  const repeats = !prev || same(prev);
  // Valor mais comum dos ultimos 3 meses, para um mes atipico (desconto, taxa) nao virar referencia
  const recent = past.slice(0,3).map(asParts).filter(same);
  if (recent.length === 3) last.forEach((p,i) => { p.amount = recent.map(l => l[i].amount).sort((x,y) => x-y)[1]; });
  const stable = repeats && near(sumAmounts(last), +b.budget||0, 0.15);
  // Dia em que costuma cair: mediana dos ultimos 3 meses pagos
  const days = past.map(k => billPayments(b.id, k).filter(t => monthKeyOf(new Date(t.date+'T12:00:00')) === k).map(t => +t.date.slice(8)))
    .filter(d => d.length).slice(0,3).map(d => Math.min(...d)).sort((x,y) => x-y);
  return { parts: last, stable, day: days.length ? days[Math.floor(days.length/2)] : null };
}

// Cobrancas que ainda faltam: tira da lista a de valor mais parecido com cada pagamento ja feito
function missingParts(parts, paid) {
  const left = [...parts];
  paid.forEach(t => {
    let best = -1;
    left.forEach((p,i) => { if (near(p.amount, +t.amount, 0.15) && (best < 0 || Math.abs(p.amount - t.amount) < Math.abs(left[best].amount - t.amount))) best = i; });
    if (best >= 0) left.splice(best, 1);
  });
  return left;
}

// {b, paid, due, parts, stable, day, done}: due = quanto falta neste mes
function billStatus(b, mk) {
  const payments = billPayments(b.id, mk), paid = sumAmounts(payments), budget = +b.budget||0;
  if (b.type === 'savings') {   // o plano e o proprio orcamento
    const due = Math.max(0, Math.round((budget - paid) * 100) / 100);
    return { b, paid, due, parts: due ? [{ desc:'', amount: due }] : [], stable: true, day: null, done: due < 0.01 };
  }
  const { parts, stable, day } = billPattern(b, mk);
  const left = missingParts(parts, payments);
  const done = paid > 0 && (paid >= budget * 0.9 || (parts.length && (left.length === 0 || payments.length >= parts.length)));
  const due = done ? 0 : stable ? sumAmounts(left) : Math.max(0, Math.round((budget - paid) * 100) / 100);
  return { b, paid, due, parts: left, stable, day, done };
}
function monthBills(mk) {
  return data[mk].budget.filter(b => BILL_TYPES.includes(b.type) && (+b.budget > 0 || billPayments(b.id, mk).length))
    .map(b => billStatus(b, mk)).sort((x,y) => (x.day||99) - (y.day||99));
}
function monthTransfers(mk) {
  return data[mk].budget.filter(b => b.type === 'savings' && +b.budget > 0).map(b => billStatus(b, mk));
}

// ── Acoes ──
// Um toque so vale quando o valor se repete e o mes aberto e o atual ou o proximo; senao abre a janela para conferir
function billOneTap(s) { const real = monthKeyOf(new Date()); return s.stable && s.parts.length > 0 && (currentMonth === real || currentMonth === real + 1); }

function postBills(list, label) {
  const ids = [];
  list.forEach(s => s.parts.forEach(p => {
    const tx = { id: newUid(), date: localToday(), cat: s.b.id, desc: p.desc, amount: p.amount };
    ids.push(tx.id); md().transactions.unshift(tx);
  }));
  if (!ids.length) return;
  txChanged();
  showToast(`${label} · ${qaMoney(list.reduce((t,s) => t + sumAmounts(s.parts), 0))}`, () => ids.forEach(id => txReplace(id, null, null)));
}
function payBill(id) {
  const b = getBudget(id); if (!b) return;
  const s = billStatus(b, currentMonth);
  if (s.done) return;            // toque duplo nao lanca duas vezes
  if (billOneTap(s)) postBills([s], b.name);
  else openQuickAdd({ cat: id, amount: s.parts.length === 1 ? s.parts[0].amount : s.due });
}
function payAllTransfers() { postBills(monthTransfers(currentMonth).filter(s => !s.done), 'Savings do mês guardado'); }
