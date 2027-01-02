// Contas da loja: cálculos. Dinheiro em cêntimos inteiros, quantidades em milésimos inteiros.
const Calc = (() => {
  const key = s => String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt');
  const mil = q => Math.round((+q || 0) * 1000);

  // Aceita 6,50 / 6.50 / 1.234,56 / 1.234 (mil). Devolve NaN se não for um número positivo ou zero.
  function parseNum(text) {
    let s = String(text).replace(/[\s€]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    return /^(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  }

  // Por data; no mesmo dia, as compras entram antes das vendas.
  const order = regs => [...regs].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 :
    (a.type === 'compra' ? 0 : 1) - (b.type === 'compra' ? 0 : 1) || (a.created || 0) - (b.created || 0));

  // Percorre os registos até ao fim do período ('2026-12' ou '2026').
  // Só compras, vendas, despesas e perdas mexem nas contas. Encomendas, fichas de produto e caixa ficam de fora.
  const COUNT = { compra: 1, venda: 1, despesa: 1, perda: 1 };
  function summary(regs, period) {
    const items = new Map(), short = [], costs = new Map();
    let purchases = 0, expenses = 0, sold = 0, cogs = 0, lost = 0;
    for (const r of order(regs.filter(r => COUNT[r.type]))) {
      const p = String(r.date).slice(0, period.length);
      if (p > period) break;
      const now = p === period, total = +r.total || 0;
      if (r.type === 'despesa') { if (now) expenses += total; continue; }
      const k = key(r.product);
      if (!items.has(k)) items.set(k, { key: k, units: 0, value: 0, soldM: 0, revenue: 0, cost: 0, lost: 0, active: false });
      const i = items.get(k), q = mil(r.qty);
      i.name = i.name || String(r.product).trim();
      if (now) i.active = true;
      if (r.type === 'compra') { i.units += q; i.value += total; if (now) purchases += total; continue; }
      const used = Math.min(q, i.units);
      const c = used === i.units ? i.value : Math.round(i.value * used / i.units);
      if (q > used) short.push({ product: i.name, date: r.date, qty: (q - used) / 1000 });
      i.units -= used; i.value -= c;
      costs.set(r.id, c);
      if (r.type === 'perda') { if (now) { lost += c; i.lost += c; } continue; }
      if (now) { sold += total; cogs += c; i.soldM += q; i.revenue += total; i.cost += c; }
    }
    const products = [...items.values()].filter(i => i.active || i.units > 0).map(i => {
      const unitCost = i.soldM ? i.cost * 1000 / i.soldM : i.units ? i.value * 1000 / i.units : null;
      const unitSale = i.soldM ? i.revenue * 1000 / i.soldM : null;
      return { key: i.key, name: i.name, unitCost, unitSale, unitProfit: unitSale === null ? null : unitSale - unitCost,
        soldQty: i.soldM / 1000, profit: i.revenue - i.cost - i.lost, stock: i.units / 1000, stockValue: i.value };
    }).sort((a, b) => b.profit - a.profit || a.name.localeCompare(b.name, 'pt'));
    return { purchases, expenses, spent: purchases + expenses, sold, cogs, lost, profit: sold - cogs - lost - expenses,
      stockValue: products.reduce((s, p) => s + p.stockValue, 0), products, short, costs };
  }

  // Unidades vendidas sem stock que as cubra, em todo o histórico.
  function missing(regs) {
    const list = summary(regs, '9999').short;
    return { total: list.reduce((s, x) => s + mil(x.qty), 0) / 1000, list };
  }

  // Lucro previsto de um produto (de summary) a um preço de venda, com o custo do stock atual.
  function forecast(p, price) {
    const cost = p.stock > 0 ? p.stockValue / p.stock : p.unitCost;
    if (cost === null || cost === undefined || !Number.isFinite(price)) return null;
    return { cost, profit: price - cost, margin: price > 0 ? (price - cost) / price * 100 : null, all: Math.round(price * p.stock) - p.stockValue };
  }

  // Uma venda só conta como dinheiro na mão depois de finalizada à mão. done = dia em que foi finalizada.
  const isPending = r => r.type === 'venda' && !r.done;

  // Situação da loja desde o início até hoje. waiting = vendas por receber; cash = dinheiro disponível: início + vendas - compras - despesas - por receber.
  function health(regs, start, today) {
    const past = regs.filter(r => r.date <= today), s = summary(past, ''), wait = past.filter(isPending), waiting = wait.reduce((n, r) => n + r.total, 0);
    return { waiting, pending: wait.length, profit: s.profit, sold: s.sold, spent: s.spent, stock: s.stockValue, cash: (start || 0) + s.sold - s.spent - waiting };
  }

  // Vendas, gastos e lucro por semana (período '2026-12') ou por mês (período '2026').
  function series(regs, period) {
    const two = n => String(n).padStart(2, '0'), pick = ({ sold, spent, profit }) => ({ sold, spent, profit });
    if (period.length === 4) return Array.from({ length: 12 }, (_, i) => ({ from: i + 1, to: i + 1, ...pick(summary(regs, period + '-' + two(i + 1))) }));
    const last = new Date(+period.slice(0, 4), +period.slice(5), 0).getDate(), out = [];
    for (let a = 1; a <= last; a += 7) {
      const w = { from: a, to: Math.min(a + 6, last), sold: 0, spent: 0, profit: 0 };
      for (let d = w.from; d <= w.to; d++) { const s = summary(regs, period + '-' + two(d)); w.sold += s.sold; w.spent += s.spent; w.profit += s.profit; }
      out.push(w);
    }
    return out;
  }

  // Encomendas e cancelamentos. Alteram um Map de registos (id -> registo), para se poderem gravar numa só alteração.
  const stop = texto => { throw Object.assign(new Error(texto), { texto }); };
  const isOpen = r => r?.type === 'encomenda' && r.state !== 'cancelada';
  function deliver(m, id, date, now) {
    const r = m.get(id); if (!isOpen(r)) stop('Esta encomenda já mudou noutro aparelho.');
    const { state, ...x } = r; m.set(id, { ...x, type: 'venda', date, ordered: r.date, created: now });
  }
  // Uma venda que afinal ainda não foi entregue volta às encomendas por entregar.
  function undeliver(m, id) {
    const r = m.get(id); if (r?.type !== 'venda') stop('Esta venda já mudou noutro aparelho.');
    const { ordered, done, ...x } = r; m.set(id, { ...x, type: 'encomenda', state: 'aberta', date: ordered || r.date });
  }
  // Finalizar: o cliente recebeu e o dinheiro já está disponível. Se houver envio, deixa de estar em trânsito.
  function finish(m, id, date) {
    const r = m.get(id); if (!r || !isPending(r)) stop('Esta venda já mudou noutro aparelho.');
    m.set(id, { ...r, done: date, ...(r.track && { ship: 'recebida', shipAt: date }) });
  }
  function unfinish(m, id) {
    const r = m.get(id); if (r?.type !== 'venda' || !r.done) stop('Esta venda já mudou noutro aparelho.');
    const { done, ...x } = r; m.set(id, x);
  }
  // o: qty (null = tudo), reason, why, date, now, back (voltou ao stock), cost, refund (null, 'falta' ou 'feito'), ids (três ids novos).
  function cancel(m, id, o) {
    const r = m.get(id); if (!isOpen(r) && r?.type !== 'venda') stop('Este registo já mudou noutro aparelho.');
    const all = mil(r.qty), q = o.qty === null ? all : mil(o.qty);
    if (!(q > 0 && q <= all)) stop('A quantidade a cancelar não está certa.');
    let cut = r;
    if (q < all) {
      const part = Math.round(r.total * q / all); cut = { ...r, id: o.ids[0], qty: q / 1000, total: part };
      m.set(id, { ...r, qty: (all - q) / 1000, total: r.total - part });
    }
    const x = { ...cut, type: 'encomenda', state: 'cancelada', was: r.type, cancelled: o.date, reason: o.reason };
    if (o.why) x.why = o.why; if (o.refund) x.refund = o.refund;
    m.set(cut.id, x);
    const date = o.date > r.date ? o.date : r.date;
    if (r.type === 'venda' && !o.back) m.set(o.ids[1], { id: o.ids[1], type: 'perda', product: r.product, qty: q / 1000, total: 0, date, created: o.now, ref: cut.id });
    if (o.cost > 0) m.set(o.ids[2], { id: o.ids[2], type: 'despesa', product: 'Cancelamento: ' + r.product, qty: 0, total: o.cost, date: o.date, created: o.now, ref: cut.id });
  }
  const unlink = (m, id) => { for (const r of [...m.values()]) if (r.ref === id) m.delete(r.id); };
  function reopen(m, id) {
    const r = m.get(id); if (r?.type !== 'encomenda' || r.state !== 'cancelada') stop('Esta encomenda já mudou noutro aparelho.');
    const { state, was, cancelled, reason, why, refund, ...x } = r;
    unlink(m, id); m.set(id, was === 'venda' ? { ...x, type: 'venda' } : { ...x, state: 'aberta', ...(refund === 'feito' && { paid: false }) });
  }
  function wipe(m, id) { unlink(m, id); m.delete(id); }
  // Unidades que saem sem venda (oferta, uso próprio, estragado): contam como prejuízo ao preço de custo.
  function takeOut(m, name, o) {
    const p = summary([...m.values()], '').products.find(p => p.key === key(name)), q = mil(o.qty);
    if (!(q > 0)) stop('A quantidade tem de ser maior que zero.');
    if (!p || q > mil(p.stock)) stop('Não há stock suficiente deste produto.');
    m.set(o.id, { id: o.id, type: 'perda', product: p.name, qty: q / 1000, total: 0, date: o.date, created: o.now, reason: o.reason, ...(o.note && { note: o.note }) });
  }
  function putBack(m, id) {
    const r = m.get(id); if (r?.type !== 'perda' || r.ref) stop('Esta saída já mudou noutro aparelho.');
    m.delete(id);
  }
  // Primeiro endereço http(s) dentro de um texto colado. null se não houver nenhum válido.
  function linkOf(text) {
    const s = /https?:\/\/[^\s<>"']+/i.exec(String(text ?? ''))?.[0].replace(/[.,;)\]]+$/, '');
    try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username ? u.href : null; } catch { return null; }
  }
  // Envio de uma encomenda ou venda. link null = tirar o envio. shipAt = último dia em que o estado foi visto.
  // sent = dia em que foi enviada.
  function ship(m, id, link, state, date, sent) {
    const r = m.get(id); if (!isOpen(r) && r?.type !== 'venda') stop('Este registo já mudou noutro aparelho.');
    const { track, ship, shipAt, sent: old, ...x } = r, s = sent || old; m.set(id, link ? { ...x, track: link, ship: state, shipAt: date, ...(s && { sent: s }) } : x);
  }
  // Dia do envio: o escrito, ou o dia em que a venda foi marcada como entregue, ou o dia em que se juntou o link.
  const sentOn = r => r.sent || (r.type === 'venda' ? r.date : r.shipAt);
  const moving = r => !!r.track && !r.done && r.ship !== 'recebida' && (isOpen(r) || r.type === 'venda');
  // Dias desde o envio. null se não há envio ou se já chegou.
  const transit = (r, today) => moving(r) ? Math.max(0, Math.round((Date.parse(today) - Date.parse(sentOn(r))) / 864e5) || 0) : null;
  // Envios a seguir: problemas e levantamentos primeiro, depois os que estão há 2 dias ou mais sem ser vistos.
  function shipments(regs, today) {
    const rank = { problema: 0, levantar: 1 };
    return regs.filter(moving).map(r => ({ ...r, days: Math.round((Date.parse(today) - Date.parse(r.shipAt)) / 864e5) || 0 }))
      .filter(r => r.ship in rank || r.days >= 2).sort((a, b) => (rank[a.ship] ?? 2) - (rank[b.ship] ?? 2) || b.days - a.days);
  }
  // Custo por unidade para prever o lucro: o do stock atual; sem stock, o que está na ficha; senão, o último conhecido.
  const unitCost = (p, fixed) => p && p.stock > 0 ? p.stockValue / p.stock : Number.isFinite(fixed) ? fixed : p?.unitCost ?? null;
  // Encomendas por entregar, da mais urgente para a menos. lack = unidades sem stock depois de servir as anteriores.
  function open(regs, today) {
    const left = new Map(summary(regs, '').products.map(p => [p.key, mil(p.stock)])), reserved = new Map();
    const list = regs.filter(isOpen).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.date.localeCompare(b.date) || (a.created || 0) - (b.created || 0)).map(r => {
      const k = key(r.product), q = mil(r.qty), have = Math.max(0, left.get(k) || 0);
      left.set(k, have - q); reserved.set(k, (mil(reserved.get(k)) + q) / 1000);
      return { ...r, late: !!r.due && r.due < today, lack: Math.max(0, q - have) / 1000 };
    });
    return { list, reserved, count: list.length, value: list.reduce((s, r) => s + r.total, 0) };
  }

  // O que comprar, produto a produto. free = stock sem o que está reservado; sold = vendido nos últimos 14 dias.
  // Repor quando o stock livre não chega para uma semana ao ritmo atual. Sugestão: metade do que se vendeu nesses 14 dias.
  function advice(regs, orders, today, cash) {
    const from = new Date(Date.parse(today) - 13 * 864e5).toISOString().slice(0, 10), held = open([...regs, ...orders], today).reserved, past = regs.filter(r => r.date <= today);
    const rank = { repor: 0, novo: 1, parado: 1, ok: 2, fim: 3 };
    return summary(past, '').products.map(p => {
      const mine = past.filter(r => key(r.product) === p.key), sales = mine.filter(r => r.type === 'venda' && r.date >= from);
      const sold = sales.reduce((n, r) => n + mil(r.qty), 0) / 1000, income = sales.reduce((n, r) => n + r.total, 0), free = (mil(p.stock) - mil(held.get(p.key))) / 1000;
      const first = mine.reduce((d, r) => r.date < d ? r.date : d, today), state = sold ? free < sold / 2 ? 'repor' : 'ok' : free > 0 ? first >= from ? 'novo' : 'parado' : 'fim';
      const qty = state === 'repor' ? Math.max(1, Math.ceil(sold / 2 - Math.max(0, free))) : 0, unit = p.unitCost;
      return { key: p.key, name: p.name, free, sold, state, qty, cost: Math.round(qty * (unit || 0)), can: unit > 0 ? Math.min(qty, Math.floor(Math.max(0, cash) / unit)) : qty, sale: sold ? income / sold : null, unit };
    }).sort((a, b) => rank[a.state] - rank[b.state] || b.sold - a.sold);
  }

  function toCSV(regs) {
    const txt = s => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const num = n => String(n).replace('.', ',');
    const rows = order(regs).map(r => [r.date, txt(r.type), txt(r.product), r.type === 'despesa' ? '' : num(r.qty),
      r.type === 'despesa' ? '' : num((r.total / 100 / r.qty).toFixed(2)), num((r.total / 100).toFixed(2)), txt(r.client), r.type === 'encomenda' ? r.state === 'cancelada' ? txt('cancelada: ' + (r.reason || '')) : 'por entregar' : r.type === 'perda' ? txt(r.reason || r.note || '') : r.type === 'compra' && r.note ? txt(r.note) : ''].join(';'));
    return '\ufeff' + ['Data;Tipo;Produto ou despesa;Quantidade;Valor por unidade;Total;Cliente;Estado', ...rows].join('\r\n') + '\r\n';
  }
  return { key, parseNum, order, summary, missing, forecast, health, series, deliver, undeliver, finish, unfinish, cancel, reopen, wipe, takeOut, putBack, linkOf, isPending, ship, sentOn, transit, shipments, open, unitCost, advice, toCSV };
})();
if (typeof module !== 'undefined') module.exports = Calc;
