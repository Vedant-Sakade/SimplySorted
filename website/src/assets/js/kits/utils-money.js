// Calculators and everyday: loans, savings, shopping, health and running costs.
import { tool, area, line, num, sel, check, need, positive, whole, fmt, money, lines } from './f.js';

const util = (id, icon, name, desc, more) => tool(id, 'utilities', icon, name, desc, more);
const atLeastZero = (v, name) => { if (need(v, name) < 0) throw new Error(`${name[0].toUpperCase()}${name.slice(1)} cannot be below zero.`); return v; };
const years = v => { positive(v, 'the number of years'); if (v > 100) throw new Error('Keep it to 100 years or fewer.'); return v; };
const ESTIMATE = 'An estimate from the numbers you typed. Banks and funds add fees, taxes and rounding of their own.';

// The fixed instalment that clears a loan; rate is per period.
export const instalment = (principal, rate, periods) => rate === 0 ? principal / periods : principal * rate / (1 - (1 + rate) ** -periods);
export const schedule = (principal, rate, periods, payment = instalment(principal, rate, periods)) => {
  const out = []; let left = principal;
  for (let i = 1; i <= periods; i++) {
    const interest = left * rate;
    const paid = i === periods ? left : Math.min(left, payment - interest);
    left -= paid;
    out.push({ i, payment: paid + interest, principal: paid, interest, left: Math.max(0, left) });
  }
  return out;
};
const byYear = (list, perYear) => {
  const out = [];
  for (let i = 0; i < list.length; i += perYear) {
    const part = list.slice(i, i + perYear), sum = k => part.reduce((a, r) => a + r[k], 0);
    out.push([out.length + 1, money(sum('principal')), money(sum('interest')), money(part.at(-1).left)]);
  }
  return out;
};
const loanResult = (principal, annual, months, { monthly = false } = {}) => {
  const rate = annual / 1200, list = schedule(principal, rate, months), total = list.reduce((a, r) => a + r.payment, 0);
  return {
    headline: [money(instalment(principal, rate, months)), 'a month'],
    rows: [['Borrowed', money(principal)], ['Total interest', money(total - principal)], ['Total repaid', money(total)], ['Interest share', `${fmt((total - principal) / total * 100, 1)}%`]],
    table: monthly
      ? { head: ['Month', 'Payment', 'Principal', 'Interest', 'Left'], rows: list.map(r => [r.i, money(r.payment), money(r.principal), money(r.interest), money(r.left)]), name: 'schedule.csv' }
      : { head: ['Year', 'Principal', 'Interest', 'Left'], rows: byYear(list, 12), name: 'schedule.csv' },
    after: ESTIMATE,
  };
};

const clock = text => {
  const p = text.trim().split(':').map(Number);
  if (!text.trim() || p.length > 3 || p.some(n => !Number.isFinite(n) || n < 0)) throw new Error('Write the time as hours:minutes:seconds, such as 0:52:30.');
  return p.reduce((a, n) => a * 60 + n, 0);
};
export const hms = seconds => {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(s % 60).padStart(2, '0')}`;
};

export default [
  util('compound-interest', 'trending-up', 'Compound interest calculator', 'Watch savings grow when interest earns interest.', {
    fields: [num('principal', 'Starting amount', 10000), num('rate', 'Interest a year, %', 8), num('years', 'Years', 10), sel('n', 'Compounded', [['1', 'Yearly'], ['2', 'Every 6 months'], ['4', 'Quarterly'], ['12', 'Monthly'], ['365', 'Daily']], '12'), num('add', 'Added every month', 0)],
    run: v => {
      atLeastZero(v.principal, 'the starting amount'); need(v.rate, 'the rate'); years(v.years); atLeastZero(v.add, 'the monthly amount');
      const n = Number(v.n), monthly = (1 + v.rate / 100 / n) ** (n / 12) - 1, months = Math.round(v.years * 12), rows = [];
      let value = v.principal, put = v.principal;
      for (let m = 1; m <= months; m++) { value = value * (1 + monthly) + v.add; put += v.add; if (m % 12 === 0 || m === months) rows.push([fmt(m / 12, 2), money(put), money(value - put), money(value)]); }
      return { headline: [money(value), `after ${fmt(v.years)} years`], rows: [['Money put in', money(put)], ['Interest earned', money(value - put)]], table: { head: ['Year', 'Put in', 'Interest', 'Value'], rows, name: 'growth.csv' }, after: ESTIMATE };
    },
  }),
  util('simple-interest', 'coins', 'Simple interest calculator', 'Interest worked out only on the starting amount.', {
    fields: [num('principal', 'Amount', 5000), num('rate', 'Interest a year, %', 7.5), num('time', 'Time', 3), sel('unit', 'Measured in', [['y', 'Years'], ['m', 'Months'], ['d', 'Days']])],
    run: v => { atLeastZero(v.principal, 'the amount'); need(v.rate, 'the rate'); atLeastZero(v.time, 'the time'); const t = v.time / { y: 1, m: 12, d: 365 }[v.unit], i = v.principal * v.rate / 100 * t; return { headline: [money(i), 'interest'], rows: [['Total to repay or receive', money(v.principal + i)], ['Interest a year', money(v.principal * v.rate / 100)], ['Interest a day', money(v.principal * v.rate / 36500)]] }; },
  }),
  util('cagr-calculator', 'chart-no-axes-combined', 'Yearly growth rate (CAGR)', 'The steady yearly rate that takes one value to another.', {
    fields: [num('start', 'Starting value', 10000), num('end', 'Ending value', 19500), num('years', 'Years', 5)],
    run: v => { positive(v.start, 'the starting value'); atLeastZero(v.end, 'the ending value'); years(v.years); const r = (v.end / v.start) ** (1 / v.years) - 1; return { headline: [`${fmt(r * 100, 2)}%`, 'a year'], rows: [['Total change', `${fmt((v.end / v.start - 1) * 100, 2)}%`], ['Times the starting value', fmt(v.end / v.start, 3)]] }; },
  }),
  util('loan-calculator', 'hand-coins', 'Loan calculator', 'Monthly payment, total interest and a year-by-year schedule.', {
    fields: [num('amount', 'Loan amount', 250000), num('rate', 'Interest a year, %', 8.5), num('years', 'Years', 5)],
    run: v => { positive(v.amount, 'the loan'); atLeastZero(v.rate, 'the rate'); years(v.years); return loanResult(v.amount, v.rate, Math.max(1, Math.round(v.years * 12))); },
  }),
  util('emi-calculator', 'calendar-sync', 'EMI calculator', 'Equal monthly instalments with every month listed.', {
    fields: [num('amount', 'Loan amount', 500000), num('rate', 'Interest a year, %', 9), num('months', 'Months', 36)],
    run: v => { positive(v.amount, 'the loan'); atLeastZero(v.rate, 'the rate'); whole(v.months, 'the number of months', 1, 600); return loanResult(v.amount, v.rate, v.months, { monthly: true }); },
  }),
  util('mortgage-calculator', 'house', 'Mortgage calculator', 'Monthly cost of a home loan, with tax, insurance and fees.', {
    fields: [num('price', 'Home price', 400000), num('down', 'Down payment', 80000), num('rate', 'Interest a year, %', 6.5), num('years', 'Years', 30), num('tax', 'Property tax a year', 4000), num('insurance', 'Insurance a year', 1500), num('fee', 'Other fees a month', 0)],
    run: v => {
      positive(v.price, 'the price'); atLeastZero(v.down, 'the down payment'); atLeastZero(v.rate, 'the rate'); years(v.years);
      for (const k of ['tax', 'insurance', 'fee']) atLeastZero(v[k], 'each cost');
      if (v.down >= v.price) throw new Error('The down payment covers the whole price, so there is nothing to borrow.');
      const r = loanResult(v.price - v.down, v.rate, Math.round(v.years * 12)), pay = instalment(v.price - v.down, v.rate / 1200, Math.round(v.years * 12));
      const all = pay + v.tax / 12 + v.insurance / 12 + v.fee;
      return { ...r, headline: [money(all), 'a month, everything included'], rows: [['Loan payment', money(pay)], ['Tax a month', money(v.tax / 12)], ['Insurance a month', money(v.insurance / 12)], ['Other fees', money(v.fee)], ['Down payment', `${fmt(v.down / v.price * 100, 1)}% of the price`], ...r.rows] };
    },
  }),
  util('sip-calculator', 'piggy-bank', 'Monthly investment (SIP) calculator', 'What a fixed monthly investment could grow into.', {
    fields: [num('monthly', 'Invested every month', 5000), num('rate', 'Expected return a year, %', 12), num('years', 'Years', 10), num('step', 'Raise the amount each year, %', 0)],
    run: v => {
      positive(v.monthly, 'the monthly amount'); need(v.rate, 'the return'); years(v.years); atLeastZero(v.step, 'the yearly raise');
      const r = v.rate / 1200, months = Math.round(v.years * 12), rows = [];
      let value = 0, put = 0, pay = v.monthly;
      for (let m = 1; m <= months; m++) { value = (value + pay) * (1 + r); put += pay; if (m % 12 === 0 || m === months) { rows.push([fmt(m / 12, 2), money(pay), money(put), money(value)]); pay *= 1 + v.step / 100; } }
      return { headline: [money(value), 'estimated value'], rows: [['Invested', money(put)], ['Estimated gain', money(value - put)]], table: { head: ['Year', 'Monthly', 'Invested', 'Value'], rows, name: 'sip.csv' }, after: 'Returns are never promised. Each month’s money is counted as invested at the start of that month.' };
    },
  }),
  util('inflation-calculator', 'flame', 'Inflation calculator', 'What rising prices do to a sum of money.', {
    fields: [num('amount', 'Amount today', 100000), num('rate', 'Inflation a year, %', 6), num('years', 'Years', 10)],
    run: v => { atLeastZero(v.amount, 'the amount'); need(v.rate, 'the rate'); if (v.rate <= -100) throw new Error('Prices cannot fall by 100% or more.'); years(v.years); const f = (1 + v.rate / 100) ** v.years; return { rows: [[`Cost in ${fmt(v.years)} years of what ${money(v.amount)} buys today`, money(v.amount * f)], [`What ${money(v.amount)} will buy then, in today’s money`, money(v.amount / f)], ['Prices multiply by', fmt(f, 3)], ['Buying power lost', `${fmt((1 - 1 / f) * 100, 1)}%`]] }; },
  }),
  util('savings-goal', 'target', 'Savings goal calculator', 'How much to put aside each month to reach a target.', {
    fields: [num('goal', 'Target amount', 600000), num('have', 'Already saved', 50000), num('rate', 'Interest a year, %', 6), num('years', 'Years', 4)],
    run: v => { positive(v.goal, 'the target'); atLeastZero(v.have, 'the savings'); atLeastZero(v.rate, 'the rate'); years(v.years); const r = v.rate / 1200, n = Math.max(1, Math.round(v.years * 12)), grown = v.have * (1 + r) ** n, gap = v.goal - grown; const monthly = gap <= 0 ? 0 : r === 0 ? gap / n : gap * r / ((1 + r) ** n - 1); return { headline: [money(monthly), gap <= 0 ? 'Your savings alone reach the target' : `a month for ${n} months`], rows: [['Savings grow to', money(grown)], ['New money put in', money(monthly * n)], ['Interest over the period', money(Math.max(v.goal, grown) - v.have - monthly * n)]], after: ESTIMATE }; },
  }),
  util('rule-of-72', 'timer-reset', 'Rule of 72', 'A quick guess at how long money takes to double.', {
    fields: [num('rate', 'Growth a year, %', 8)],
    run: ({ rate }) => { positive(rate, 'the rate'); const real = Math.log(2) / Math.log(1 + rate / 100); return { headline: [`${fmt(72 / rate, 1)} years`, 'to double, by the rule of 72'], rows: [['Exact answer', `${fmt(real, 2)} years`], ['To triple', `${fmt(Math.log(3) / Math.log(1 + rate / 100), 2)} years`], ['Rate that doubles in 5 years', `${fmt((2 ** .2 - 1) * 100, 2)}%`]] }; },
  }),
  util('unit-price', 'shopping-cart', 'Unit price comparison', 'Find which pack is really cheapest.', {
    fields: [area('text', 'One item per line: name, price, quantity', 'Small pack, 45, 200\nFamily pack, 99, 500\nBulk bag, 185, 1000', { rows: 7 })],
    run: ({ text }) => {
      const list = lines(text).filter(l => l.trim()).map((l, i) => { const p = l.split(/[,\t;|]/).map(s => s.trim()); if (p.length < 3) throw new Error(`Line ${i + 1} needs a name, a price and a quantity.`); const [price, quantity] = p.slice(-2).map(Number); if (!(price >= 0) || !(quantity > 0)) throw new Error(`Line ${i + 1} has a price or quantity that does not work.`); return { name: p.slice(0, -2).join(', '), price, quantity, each: price / quantity }; });
      if (list.length < 2) throw new Error('Add at least two items to compare.');
      const sorted = [...list].sort((a, b) => a.each - b.each), best = sorted[0];
      return { headline: [best.name, 'is the best value'], table: { head: ['Item', 'Price', 'Quantity', 'Per unit', 'Per 100', 'Dearer by'], rows: sorted.map(r => [r.name, money(r.price), fmt(r.quantity), fmt(r.each, 4), money(r.each * 100), r === best || !best.each ? '—' : `${fmt((r.each / best.each - 1) * 100, 1)}%`]), name: 'unit-prices.csv' } };
    },
  }),
  util('vat-calculator', 'receipt', 'VAT, GST and sales tax', 'Add tax to a price, or find the tax already inside one.', {
    fields: [num('amount', 'Amount', 1180), num('rate', 'Tax rate, %', 18), sel('mode', 'The amount is', [['add', 'Before tax'], ['remove', 'Tax included']], 'remove')],
    run: v => { atLeastZero(v.amount, 'the amount'); atLeastZero(v.rate, 'the rate'); const net = v.mode === 'add' ? v.amount : v.amount / (1 + v.rate / 100), tax = net * v.rate / 100; return { rows: [['Before tax', money(net)], ['Tax', money(tax)], ['With tax', money(net + tax)], ['Split in two halves, as CGST and SGST', `${money(tax / 2)} each`]] }; },
  }),
  util('discount-calculator', 'badge-percent', 'Discount calculator', 'The price after one or two discounts, and what you save.', {
    fields: [num('price', 'Price', 2499), num('off', 'Discount, %', 30), num('extra', 'Extra discount, %', 10), num('tax', 'Tax added after, %', 0)],
    run: v => { atLeastZero(v.price, 'the price'); for (const k of ['off', 'extra']) if (need(v[k], 'each discount') < 0 || v[k] > 100) throw new Error('A discount is between 0 and 100%.'); atLeastZero(v.tax, 'the tax'); const after = v.price * (1 - v.off / 100) * (1 - v.extra / 100); return { headline: [money(after * (1 + v.tax / 100)), 'to pay'], rows: [['You save', money(v.price - after)], ['Combined discount', `${fmt(v.price ? (1 - after / v.price) * 100 : 0, 2)}%`], ...(v.tax ? [['Tax', money(after * v.tax / 100)]] : [])] }; },
  }),
  util('tip-calculator', 'utensils', 'Tip calculator', 'Work out a tip and what each person pays.', {
    fields: [num('bill', 'Bill', 1850), num('tip', 'Tip, %', 10), num('people', 'People', 4), check('round', 'Round each share up')],
    run: v => { atLeastZero(v.bill, 'the bill'); atLeastZero(v.tip, 'the tip'); whole(v.people, 'the number of people', 1, 1000); const total = v.bill * (1 + v.tip / 100); const each = v.round ? Math.ceil(total / v.people - 1e-9) : total / v.people; return { headline: [money(each), 'each'], rows: [['Tip', money(v.round ? each * v.people - v.bill : total - v.bill)], ['Total', money(v.round ? each * v.people : total)]] }; },
  }),
  util('split-bill', 'users', 'Split a shared bill', 'List who paid what and see who should pay whom.', {
    fields: [area('text', 'One person per line: name and amount paid', 'Asha 2400\nRavi 600\nMeera 0\nJon 300', { rows: 8 })],
    run: ({ text }) => {
      const people = lines(text).filter(l => l.trim()).map((l, i) => { const m = l.trim().match(/^(.*?)[\s,:=]+(\d+(?:\.\d+)?)$/); if (!m) throw new Error(`Line ${i + 1} needs a name followed by the amount paid.`); return { name: m[1].trim(), cents: Math.round(Number(m[2]) * 100) }; });
      if (people.length < 2) throw new Error('Add at least two people.');
      const total = people.reduce((a, p) => a + p.cents, 0), base = Math.floor(total / people.length);
      let spare = total - base * people.length;
      const balance = people.map(p => ({ name: p.name, owed: p.cents - base - (spare-- > 0 ? 1 : 0) }));
      const debts = balance.filter(b => b.owed < 0).sort((a, b) => a.owed - b.owed).map(b => ({ ...b })), credits = balance.filter(b => b.owed > 0).sort((a, b) => b.owed - a.owed).map(b => ({ ...b }));
      const pays = [];
      for (let i = 0, j = 0; i < debts.length && j < credits.length;) { const amount = Math.min(-debts[i].owed, credits[j].owed); pays.push([debts[i].name, credits[j].name, money(amount / 100)]); debts[i].owed += amount; credits[j].owed -= amount; if (!debts[i].owed) i++; if (!credits[j].owed) j++; }
      return { rows: [['Total spent', money(total / 100)], ['Fair share', money(total / people.length / 100)]], table: pays.length ? { head: ['Who pays', 'To whom', 'Amount'], rows: pays, name: 'settle.csv' } : undefined, after: pays.length ? undefined : 'Everyone has already paid the same.' };
    },
  }),

  util('bmi-calculator', 'activity', 'BMI calculator', 'Body mass index and the weight range for your height.', {
    fields: [sel('units', 'Units', [['metric', 'cm and kg'], ['imperial', 'inches and pounds']]), num('height', 'Height', 170), num('weight', 'Weight', 65)],
    run: v => { positive(v.height, 'height'); positive(v.weight, 'weight'); const m = v.units === 'metric' ? v.height / 100 : v.height * .0254, kg = v.units === 'metric' ? v.weight : v.weight * .45359237, bmi = kg / m ** 2; const show = k => v.units === 'metric' ? `${fmt(k, 1)} kg` : `${fmt(k / .45359237, 0)} lb`; return { headline: [fmt(bmi, 1), bmi < 18.5 ? 'Below the healthy range' : bmi < 25 ? 'Healthy range' : bmi < 30 ? 'Above the healthy range' : 'Well above the healthy range'], rows: [['Healthy weight for this height', `${show(18.5 * m * m)} to ${show(24.9 * m * m)}`]], after: 'For adults, using the World Health Organization bands. BMI cannot tell muscle from fat and is not a diagnosis.' }; },
  }),
  util('calorie-calculator', 'apple', 'Daily calorie calculator', 'Estimate the energy your body uses in a day.', {
    fields: [sel('sex', 'Sex used by the formula', [['f', 'Female'], ['m', 'Male']]), num('age', 'Age in years', 30), num('height', 'Height, cm', 170), num('weight', 'Weight, kg', 65), sel('activity', 'Activity', [['1.2', 'Mostly sitting'], ['1.375', 'Light, 1 to 3 days a week'], ['1.55', 'Moderate, 3 to 5 days'], ['1.725', 'Hard, 6 to 7 days'], ['1.9', 'Very hard or physical job']], '1.375')],
    run: v => { whole(v.age, 'age', 18, 110); positive(v.height, 'height'); positive(v.weight, 'weight'); const rest = 10 * v.weight + 6.25 * v.height - 5 * v.age + (v.sex === 'm' ? 5 : -161), day = rest * Number(v.activity); if (rest <= 0) throw new Error('Those figures do not describe an adult body.'); return { headline: [`${Math.round(day).toLocaleString('en-US')} kcal`, 'to keep your weight, per day'], rows: [['At complete rest', `${Math.round(rest).toLocaleString('en-US')} kcal`]], after: 'The Mifflin–St Jeor formula, for adults. Real needs differ by hundreds of calories. Ask a doctor or dietitian before changing how you eat.' }; },
  }),
  util('pace-calculator', 'footprints', 'Running pace calculator', 'Pace and speed from a distance and a time.', {
    fields: [num('distance', 'Distance', 10), sel('unit', 'Unit', [['km', 'Kilometres'], ['mi', 'Miles']]), line('time', 'Time (h:mm:ss)', '0:52:30')],
    run: v => { positive(v.distance, 'distance'); const secs = clock(v.time); if (!secs) throw new Error('The time has to be more than zero.'); const km = v.unit === 'km' ? v.distance : v.distance * 1.609344; return { headline: [`${hms(secs / km)} /km`, `${hms(secs / (km / 1.609344))} /mile`], rows: [['Speed', `${fmt(km / secs * 3600, 2)} km/h (${fmt(km / 1.609344 / secs * 3600, 2)} mph)`]], table: { head: ['Race', 'Likely finish'], rows: [['5 km', 5], ['10 km', 10], ['Half marathon', 21.0975], ['Marathon', 42.195]].map(([n, d]) => [n, hms(secs * (d / km) ** 1.06)]), name: 'pace.csv' }, after: 'Finish times use Riegel’s formula and assume training to match the distance.' }; },
  }),
  util('fuel-cost-calculator', 'fuel', 'Fuel cost calculator', 'What a journey will cost in fuel.', {
    fields: [num('distance', 'Distance, km', 450), num('use', 'Fuel use', 15), sel('unit', 'Fuel use is in', [['kmpl', 'km per litre'], ['l100', 'litres per 100 km'], ['mpg', 'US miles per gallon']]), num('price', 'Price per litre', 105), num('people', 'People sharing', 1)],
    run: v => { positive(v.distance, 'distance'); positive(v.use, 'fuel use'); atLeastZero(v.price, 'the price'); whole(v.people, 'the number of people', 1, 100); const litres = v.unit === 'kmpl' ? v.distance / v.use : v.unit === 'l100' ? v.distance * v.use / 100 : v.distance / (v.use * 1.609344 / 3.785411784); const cost = litres * v.price; return { headline: [money(cost), 'for the trip'], rows: [['Fuel needed', `${fmt(litres, 2)} L`], ['Cost per km', money(cost / v.distance)], ...(v.people > 1 ? [['Each person', money(cost / v.people)]] : []), ['Return trip', money(cost * 2)]] }; },
  }),
  util('electricity-cost-calculator', 'zap', 'Electricity cost calculator', 'What an appliance costs to run.', {
    fields: [num('watts', 'Power, watts', 1500), num('hours', 'Hours a day', 3), num('price', 'Price per kWh', 8), num('count', 'How many', 1)],
    run: v => { atLeastZero(v.watts, 'the power'); if (need(v.hours, 'the hours') < 0 || v.hours > 24) throw new Error('A day has 0 to 24 hours.'); atLeastZero(v.price, 'the price'); whole(v.count, 'the count', 1, 10000); const day = v.watts * v.hours * v.count / 1000; return { headline: [money(day * v.price * 30), 'a month of 30 days'], table: { head: ['Period', 'Energy', 'Cost'], rows: [['Day', 1], ['Week', 7], ['30 days', 30], ['Year', 365]].map(([n, d]) => [n, `${fmt(day * d, 2)} kWh`, money(day * d * v.price)]), name: 'electricity.csv' } }; },
  }),
];
