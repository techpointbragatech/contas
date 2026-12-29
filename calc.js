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
  function summary(regs, period) {
    const items = new Map(), short = [];
    let purchases = 0, expenses = 0, sold = 0, cogs = 0;
    for (const r of order(regs)) {
      const p = String(r.date).slice(0, period.length);
      if (p > period) break;
      const now = p === period, total = +r.total || 0;
      if (r.type === 'despesa') { if (now) expenses += total; continue; }
      const k = key(r.product);
      if (!items.has(k)) items.set(k, { key: k, units: 0, value: 0, soldM: 0, revenue: 0, cost: 0, active: false });
      const i = items.get(k), q = mil(r.qty);
      i.name = i.name || String(r.product).trim();
      if (now) i.active = true;
      if (r.type === 'compra') { i.units += q; i.value += total; if (now) purchases += total; continue; }
      const used = Math.min(q, i.units);
      const c = used === i.units ? i.value : Math.round(i.value * used / i.units);
      if (q > used) short.push({ product: i.name, date: r.date, qty: (q - used) / 1000 });
      i.units -= used; i.value -= c;
      if (now) { sold += total; cogs += c; i.soldM += q; i.revenue += total; i.cost += c; }
    }
    const products = [...items.values()].filter(i => i.active || i.units > 0).map(i => {
      const unitCost = i.soldM ? i.cost * 1000 / i.soldM : i.units ? i.value * 1000 / i.units : null;
      const unitSale = i.soldM ? i.revenue * 1000 / i.soldM : null;
      return { key: i.key, name: i.name, unitCost, unitSale, unitProfit: unitSale === null ? null : unitSale - unitCost,
        soldQty: i.soldM / 1000, profit: i.revenue - i.cost, stock: i.units / 1000, stockValue: i.value };
    }).sort((a, b) => b.profit - a.profit || a.name.localeCompare(b.name, 'pt'));
    return { purchases, expenses, spent: purchases + expenses, sold, cogs, profit: sold - cogs - expenses,
      stockValue: products.reduce((s, p) => s + p.stockValue, 0), products, short };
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

  // Situação da loja desde o início até hoje. cash = dinheiro que sobra: início + vendas - compras - despesas.
  function health(regs, start, today) {
    const s = summary(regs.filter(r => r.date <= today), '');
    return { profit: s.profit, sold: s.sold, spent: s.spent, stock: s.stockValue, cash: (start || 0) + s.sold - s.spent };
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

  function toCSV(regs) {
    const txt = s => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const num = n => String(n).replace('.', ',');
    const rows = order(regs).map(r => [r.date, txt(r.type), txt(r.product), r.type === 'despesa' ? '' : num(r.qty),
      r.type === 'despesa' ? '' : num((r.total / 100 / r.qty).toFixed(2)), num((r.total / 100).toFixed(2))].join(';'));
    return '\ufeff' + ['Data;Tipo;Produto ou despesa;Quantidade;Valor por unidade;Total', ...rows].join('\r\n') + '\r\n';
  }
  return { key, parseNum, order, summary, missing, forecast, health, series, toCSV };
})();
if (typeof module !== 'undefined') module.exports = Calc;
