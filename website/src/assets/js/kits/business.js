// Business tools: paperwork and the everyday figures.
import { tool, area, line, num, sel, need, positive, whole, fmt, money, lines } from './f.js';
import { editor } from './documents.js';

const biz = (id, icon, name, desc, more) => tool(id, 'business', icon, name, desc, more);
const zeroUp = (v, name) => { if (need(v, name) < 0) throw new Error(`${name[0].toUpperCase()}${name.slice(1)} cannot be below zero.`); return v; };
const percent = (top, bottom) => bottom ? `${fmt(top / bottom * 100, 2)}%` : '—';

const GOODS = [{ description: 'Design work', qty: '8', price: '60' }, { description: 'Printed cards, box of 250', qty: '2', price: '35' }];
const paperwork = (id, icon, name, desc, spec) => biz(id, icon, name, desc, { spec: { file: id.replace(/-generator$/, ''), items: GOODS, ...spec }, mount: root => editor(root, { file: id.replace(/-generator$/, ''), items: GOODS, ...spec }) });

export default [
  paperwork('invoice-generator', 'receipt-text', 'Invoice generator', 'Fill in the lines and save a clean invoice as a PDF.', { title: 'Invoice', noun: 'Invoice', sample: 'INV-001', second: 'Due date', secondDate: true, notes: 'Thank you for your business.' }),
  paperwork('receipt-generator', 'receipt', 'Receipt generator', 'Record a payment you have received.', { title: 'Receipt', noun: 'Receipt', sample: 'R-001', second: 'Payment method', toLabel: 'Received from', totalLabel: 'Total paid', noPaid: true, notes: 'Payment received with thanks.' }),
  paperwork('quote-generator', 'file-pen-line', 'Quote and estimate generator', 'Send a price for work before it starts.', { title: 'Quote', noun: 'Quote', sample: 'Q-001', second: 'Valid until', secondDate: true, toLabel: 'Prepared for', totalLabel: 'Estimated total', noPaid: true, notes: 'This is an estimate. The final amount may change if the work changes.' }),
  paperwork('bill-generator', 'scroll-text', 'Simple bill generator', 'A short bill for a counter sale or a small job.', { title: 'Bill', noun: 'Bill', sample: 'B-001', toLabel: 'Customer' }),
  paperwork('expense-report', 'wallet', 'Expense report', 'List what you spent and ask to be paid back.', { title: 'Expense report', noun: 'Report', sample: 'EXP-001', second: 'Period', toLabel: 'Submitted to', dated: true, qtyColumn: false, priceLabel: 'Cost', extraLabel: 'Other costs', totalLabel: 'Total claimed', noPaid: true, items: [{ date: '2026-03-02', description: 'Train to client office', price: '24.50' }, { date: '2026-03-02', description: 'Team lunch', price: '61' }] }),
  paperwork('packing-slip', 'package-check', 'Packing slip', 'A list of what is inside a parcel, without prices.', { title: 'Packing slip', noun: 'Order', sample: 'ORD-1001', second: 'Carrier', third: 'Tracking number', toLabel: 'Ship to', noPrices: true, items: [{ description: 'Ceramic mug, sage', qty: '4' }, { description: 'Linen tea towel', qty: '2' }] }),
  paperwork('invoice-hours', 'clock-4', 'Timesheet to invoice', 'Bill your hours, day by day, at your rate.', { title: 'Invoice', noun: 'Invoice', sample: 'INV-H-001', second: 'Due date', secondDate: true, dated: true, qtyLabel: 'Hours', priceLabel: 'Rate', extraLabel: 'Expenses', items: [{ date: '2026-03-02', description: 'Research and planning', qty: '3.5', price: '45' }, { date: '2026-03-03', description: 'Build and review', qty: '6', price: '45' }] }),
  paperwork('purchase-order', 'clipboard-list', 'Purchase order generator', 'Order goods or services from a supplier in writing.', { title: 'Purchase order', noun: 'Order', sample: 'PO-001', second: 'Deliver by', secondDate: true, third: 'Payment terms', toLabel: 'Supplier', totalLabel: 'Order total', noPaid: true }),
  paperwork('proforma-invoice', 'file-clock', 'Proforma invoice', 'A preview of an invoice, sent before the goods.', { title: 'Proforma invoice', noun: 'Proforma', sample: 'PF-001', second: 'Valid until', secondDate: true, noPaid: true, notice: 'This is a proforma invoice. It is not a demand for payment and not a tax invoice.' }),
  paperwork('credit-note', 'file-minus-2', 'Credit note', 'Give money back against an earlier invoice.', { title: 'Credit note', noun: 'Credit note', sample: 'CN-001', second: 'Original invoice', third: 'Reason', toLabel: 'Credit to', totalLabel: 'Total credit', noPaid: true, items: [{ description: 'Returned item', qty: '1', price: '35' }] }),

  biz('profit-margin', 'chart-pie', 'Profit margin calculator', 'Margin and markup from a cost and a selling price.', {
    fields: [num('cost', 'Cost', 60), num('price', 'Selling price', 100), num('units', 'Units sold', 1)],
    run: v => { zeroUp(v.cost, 'the cost'); positive(v.price, 'the price'); zeroUp(v.units, 'the units'); const gain = v.price - v.cost; return { headline: [percent(gain, v.price), 'margin'], rows: [['Markup', percent(gain, v.cost)], ['Profit per unit', money(gain)], ['Revenue', money(v.price * v.units)], ['Total profit', money(gain * v.units)]] }; },
  }),
  biz('markup-calculator', 'arrow-up-from-line', 'Markup calculator', 'Set a selling price from your cost.', {
    fields: [num('cost', 'Cost', 60), sel('by', 'Work from', [['markup', 'Markup on cost, %'], ['margin', 'Margin on price, %']]), num('rate', 'Percentage', 40)],
    run: v => { positive(v.cost, 'the cost'); need(v.rate, 'the percentage'); if (v.by === 'margin' && v.rate >= 100) throw new Error('A margin has to be below 100%.'); if (v.rate <= -100) throw new Error('That would make the price nothing or less.'); const price = v.by === 'markup' ? v.cost * (1 + v.rate / 100) : v.cost / (1 - v.rate / 100); return { headline: [money(price), 'selling price'], rows: [['Profit', money(price - v.cost)], ['Markup', percent(price - v.cost, v.cost)], ['Margin', percent(price - v.cost, price)]] }; },
  }),
  biz('break-even-calculator', 'scale', 'Break-even calculator', 'How much you must sell to cover your costs.', {
    fields: [num('fixed', 'Fixed costs', 50000), num('price', 'Price per unit', 250), num('variable', 'Cost per unit', 100), num('target', 'Profit you want (optional)', 25000)],
    run: v => { zeroUp(v.fixed, 'fixed costs'); positive(v.price, 'the price'); zeroUp(v.variable, 'the unit cost'); const each = v.price - v.variable; if (each <= 0) throw new Error('Each sale loses money, so there is no break-even point.'); const units = Math.ceil(v.fixed / each - 1e-9); return { headline: [`${fmt(units)} units`, 'to break even'], rows: [['Sales value then', money(units * v.price)], ['Contribution per unit', money(each)], ['Contribution margin', percent(each, v.price)], ...(v.target > 0 ? [[`Units for a profit of ${money(v.target)}`, fmt(Math.ceil((v.fixed + v.target) / each - 1e-9))]] : [])] }; },
  }),
  biz('revenue-calculator', 'banknote', 'Revenue calculator', 'Total sales across products, with growth over months.', {
    fields: [area('text', 'One product per line: name, price, units a month', 'Starter plan, 12, 140\nTeam plan, 49, 35\nSetup fee, 199, 4', { rows: 6 }), num('growth', 'Growth a month, %', 5), num('months', 'Months ahead', 12)],
    run: v => {
      const list = lines(v.text).filter(l => l.trim()).map((l, i) => { const p = l.split(/[,\t;|]/).map(s => s.trim()), [price, units] = p.slice(-2).map(Number); if (p.length < 3 || !(price >= 0) || !(units >= 0)) throw new Error(`Line ${i + 1} needs a name, a price and units.`); return { name: p.slice(0, -2).join(', '), price, units, total: price * units }; });
      if (!list.length) throw new Error('Add at least one product.');
      need(v.growth, 'the growth'); whole(v.months, 'the months', 1, 120);
      const month = list.reduce((a, r) => a + r.total, 0);
      let sum = 0; const ahead = Array.from({ length: v.months }, (_, i) => { const m = month * (1 + v.growth / 100) ** i; sum += m; return [i + 1, money(m), money(sum)]; });
      return { headline: [money(month), 'revenue a month now'], rows: [...list.map(r => [r.name, `${money(r.total)} (${percent(r.total, month)})`]), [`Total over ${v.months} months`, money(sum)]], table: { head: ['Month', 'Revenue', 'Running total'], rows: ahead, name: 'revenue.csv' } };
    },
  }),
  biz('commission-calculator', 'handshake', 'Commission calculator', 'Commission on a sale, flat or in two tiers.', {
    fields: [num('sales', 'Sales', 120000), num('rate', 'Commission, %', 5), num('threshold', 'Higher rate applies above (optional)', 100000), num('higher', 'Higher rate, %', 8), num('base', 'Base pay', 0)],
    run: v => { zeroUp(v.sales, 'sales'); zeroUp(v.rate, 'the rate'); zeroUp(v.base, 'base pay'); const tiered = v.threshold > 0 && v.higher >= 0 && v.sales > v.threshold; const earned = tiered ? v.threshold * v.rate / 100 + (v.sales - v.threshold) * v.higher / 100 : v.sales * v.rate / 100; return { headline: [money(earned), 'commission'], rows: [['Effective rate', percent(earned, v.sales)], ['With base pay', money(earned + v.base)], ...(tiered ? [['At the first rate', money(v.threshold * v.rate / 100)], ['At the higher rate', money((v.sales - v.threshold) * v.higher / 100)]] : [])] }; },
  }),
  biz('salary-calculator', 'circle-dollar-sign', 'Hourly and annual salary', 'Convert pay between hours, days, months and years.', {
    fields: [num('pay', 'Pay', 25), sel('per', 'Per', [['hour', 'Hour'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]), num('hours', 'Hours a week', 40), num('days', 'Days a week', 5), num('weeks', 'Paid weeks a year', 52)],
    run: v => { zeroUp(v.pay, 'pay'); positive(v.hours, 'hours'); positive(v.days, 'days'); positive(v.weeks, 'weeks'); if (v.hours > 168 || v.days > 7 || v.weeks > 53) throw new Error('That is more time than the calendar holds.'); const year = v.pay * { hour: v.hours * v.weeks, day: v.days * v.weeks, week: v.weeks, month: 12, year: 1 }[v.per]; return { table: { head: ['Per', 'Before tax'], rows: [['Hour', money(year / v.weeks / v.hours)], ['Day', money(year / v.weeks / v.days)], ['Week', money(year / v.weeks)], ['Two weeks', money(year / v.weeks * 2)], ['Month', money(year / 12)], ['Year', money(year)]], name: 'pay.csv' } }; },
  }),
  biz('roi-calculator', 'trending-up', 'ROI calculator', 'What an investment returned for what it cost.', {
    fields: [num('cost', 'Amount invested', 20000), num('value', 'Amount returned', 26500), num('years', 'Over how many years (optional)', 2)],
    run: v => { positive(v.cost, 'the investment'); zeroUp(v.value, 'the return'); const gain = v.value - v.cost; return { headline: [percent(gain, v.cost), 'return on investment'], rows: [['Gain or loss', money(gain)], ['Returned for each 1 spent', money(v.value / v.cost)], ...(v.years > 0 ? [['A year, compounded', `${fmt(((v.value / v.cost) ** (1 / v.years) - 1) * 100, 2)}%`]] : [])] }; },
  }),
  biz('roas-calculator', 'megaphone', 'ROAS calculator', 'Revenue earned for each unit spent on ads.', {
    fields: [num('revenue', 'Revenue from ads', 9000), num('spend', 'Ad spend', 2000), num('margin', 'Your gross margin, % (optional)', 40)],
    run: v => { zeroUp(v.revenue, 'revenue'); positive(v.spend, 'ad spend'); const r = v.revenue / v.spend; const rows = [['As a percentage', `${fmt(r * 100, 1)}%`]]; if (v.margin > 0 && v.margin <= 100) rows.push(['ROAS needed to break even', `${fmt(100 / v.margin, 2)}×`], ['Profit after ad spend', money(v.revenue * v.margin / 100 - v.spend)]); return { headline: [`${fmt(r, 2)}×`, 'return on ad spend'], rows }; },
  }),
  biz('conversion-rate', 'filter', 'Conversion rate calculator', 'The share of visitors who did what you hoped.', {
    fields: [num('done', 'Conversions', 84), num('visitors', 'Visitors', 3200), num('goal', 'Rate you are aiming for, % (optional)', 4)],
    run: v => { zeroUp(v.done, 'conversions'); positive(v.visitors, 'visitors'); if (v.done > v.visitors) throw new Error('There cannot be more conversions than visitors.'); const rate = v.done / v.visitors; return { headline: [percent(v.done, v.visitors), 'conversion rate'], rows: [['One conversion in every', v.done ? `${fmt(v.visitors / v.done, 1)} visitors` : '—'], ...(v.goal > 0 ? [['Conversions needed for the goal', fmt(Math.ceil(v.visitors * v.goal / 100 - 1e-9))], ['Visitors needed at today’s rate', rate ? fmt(Math.ceil(v.visitors * v.goal / 100 / rate - 1e-9)) : '—']] : [])] }; },
  }),
  biz('ctr-calculator', 'mouse-pointer-click', 'Click-through rate calculator', 'Clicks as a share of views.', {
    fields: [num('clicks', 'Clicks', 430), num('views', 'Impressions', 25000)],
    run: v => { zeroUp(v.clicks, 'clicks'); positive(v.views, 'impressions'); return { headline: [percent(v.clicks, v.views), 'click-through rate'], rows: [['Impressions for each click', v.clicks ? fmt(v.views / v.clicks, 1) : '—'], ['Clicks per 1,000 views', fmt(v.clicks / v.views * 1000, 2)]] }; },
  }),
  biz('cpm-calculator', 'eye', 'CPM calculator', 'The cost of a thousand ad views, or what a budget buys.', {
    fields: [sel('find', 'Find', [['cpm', 'CPM from cost and views'], ['cost', 'Cost from CPM and views'], ['views', 'Views from cost and CPM']]), num('cost', 'Cost', 500), num('views', 'Impressions', 120000), num('cpm', 'CPM', 4)],
    run: v => { if (v.find === 'cpm') { zeroUp(v.cost, 'the cost'); positive(v.views, 'impressions'); return { headline: [money(v.cost / v.views * 1000), 'per thousand views'] }; } if (v.find === 'cost') { zeroUp(v.cpm, 'CPM'); zeroUp(v.views, 'impressions'); return { headline: [money(v.cpm * v.views / 1000), 'total cost'] }; } zeroUp(v.cost, 'the cost'); positive(v.cpm, 'CPM'); return { headline: [fmt(Math.floor(v.cost / v.cpm * 1000)), 'impressions'] }; },
  }),
  biz('cpc-calculator', 'pointer', 'CPC calculator', 'What each click cost you.', {
    fields: [num('cost', 'Cost', 500), num('clicks', 'Clicks', 640), num('conversions', 'Conversions (optional)', 32)],
    run: v => { zeroUp(v.cost, 'the cost'); positive(v.clicks, 'clicks'); return { headline: [money(v.cost / v.clicks), 'per click'], rows: v.conversions > 0 ? [['Cost per conversion', money(v.cost / v.conversions)], ['Clicks that convert', percent(v.conversions, v.clicks)]] : undefined }; },
  }),
  biz('freelance-rate-calculator', 'laptop', 'Freelance rate calculator', 'The hourly rate that gets you the income you need.', {
    fields: [num('income', 'Take-home pay wanted a year', 60000), num('costs', 'Business costs a year', 8000), num('tax', 'Tax set aside, %', 25), num('weeks', 'Weeks you work a year', 46), num('hours', 'Billable hours a week', 25), num('profit', 'Extra cushion, %', 10)],
    run: v => { zeroUp(v.income, 'income'); zeroUp(v.costs, 'costs'); if (need(v.tax, 'tax') < 0 || v.tax >= 100) throw new Error('Tax has to be from 0 to below 100%.'); positive(v.weeks, 'weeks'); positive(v.hours, 'hours'); zeroUp(v.profit, 'the cushion'); const revenue = (v.income / (1 - v.tax / 100) + v.costs) * (1 + v.profit / 100), hours = v.weeks * v.hours; return { headline: [money(revenue / hours), 'an hour'], rows: [['A day of 8 hours', money(revenue / hours * 8)], ['Revenue needed a year', money(revenue)], ['Revenue needed a month', money(revenue / 12)], ['Billable hours a year', fmt(hours)]], after: 'Taxes work differently from place to place. Treat the result as a starting point.' }; },
  }),
];
