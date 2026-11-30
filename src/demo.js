// A sample farm for trying Uma Farm, and for the manual's screenshots. It is a separate farm, so
// it never mixes with real records, and can be deleted in Settings.
import * as store from './store.js';
import { uid, isoDate } from './util.js';

export async function addDemoFarm() {
  await store.addFarm('Demo farm');
  const y = new Date().getFullYear();
  const now = isoDate();
  const d = (m, day) => `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  await store.updateFarm((f) => {
    f.lists.crops.push({ name: 'Rice', kind: 'cycle' }, { name: 'Pigs', kind: 'livestock' }, { name: 'Mango', kind: 'perennial' }, { name: 'Vegetables', kind: 'cycle' });
    f.areas = { Rice: { area: 2, unit: 'ha' }, Mango: { area: 1.5, unit: 'ha' }, Vegetables: { area: 0.5, unit: 'ha' }, Pigs: { head: 20 } };
    f.budgets = [
      { id: uid(), year: y, crop: 'Rice', cycle: '', category: 'Production supplies', amount: 900 },
      { id: uid(), year: y, crop: 'Pigs', cycle: '', category: 'Feed', amount: 6000 },
      { id: uid(), year: y, crop: '', cycle: '', category: 'Labor and hired services', amount: 1500 },
    ];
    f.stock = [
      { id: uid(), name: 'Urea fertilizer', unit: 'bag', low: 5, moves: [{ id: uid(), date: d(3, 2), qty: 12, note: 'Bought' }, { id: uid(), date: d(7, 10), qty: -8, note: 'Rice cycle 2' }] },
      { id: uid(), name: 'Grower feed', unit: 'sack', low: 10, moves: [{ id: uid(), date: d(1, 5), qty: 40, note: 'Bought' }, { id: uid(), date: d(6, 1), qty: -22, note: 'Batch A' }] },
      { id: uid(), name: 'Rice seed', unit: 'kg', low: '', moves: [{ id: uid(), date: d(1, 10), qty: 120, note: 'Bought' }, { id: uid(), date: d(2, 1), qty: -60, note: 'Cycle 1' }, { id: uid(), date: d(7, 1), qty: -60, note: 'Cycle 2' }] },
    ];
  });
  const R = [];
  const add = (date, type, crop, cycle, category, sub, description, amount, extra = {}) => date <= now && R.push({ date, type, crop, cycle, category, sub, description, amount, ...extra });
  for (let m = 1; m <= 12; m++) {
    add(d(m, 12), 'expense', 'Pigs', `Batch ${y}-A`, 'Feed', 'Grower', 'Grower feed', 420 + m * 15, { quantity: 14 + Math.round(m / 2), unit: 'sack', payment: 'Cash' });
    add(d(m, 20), 'expense', 'Farm-wide', '', 'Production supplies', 'Fuel and transport', 'Fuel for farm visits', 90, { payment: 'Cash' });
    if (m % 3 === 0) add(d(m, 25), 'income', 'Pigs', `Batch ${y}-A`, 'Animal sale', '', 'Sold 4 pigs', 1900, { quantity: 4, unit: 'head', unitPrice: 475, party: 'Town market' });
  }
  add(d(1, 15), 'expense', 'Rice', 'Cycle 1', 'Production supplies', 'Seeds and seedlings', 'Certified seed', 180, { quantity: 60, unit: 'kg', unitPrice: 3 });
  add(d(2, 10), 'expense', 'Rice', 'Cycle 1', 'Labor and hired services', 'Land preparation', 'Plowing and harrowing', 600, { party: 'Tractor hire' });
  add(d(2, 18), 'expense', 'Rice', 'Cycle 1', 'Production supplies', 'Fertilizer', 'Urea, 4 bags', 100, { quantity: 4, unit: 'bag', unitPrice: 25 });
  add(d(5, 20), 'income', 'Rice', 'Cycle 1', 'Harvest sale', '', 'Paddy, 2.1 t', 3400, { quantity: 2100, unit: 'kg', unitPrice: 1.62, party: 'Rice mill' });
  add(d(7, 5), 'expense', 'Rice', 'Cycle 2', 'Production supplies', 'Seeds and seedlings', 'Certified seed', 180, { quantity: 60, unit: 'kg', unitPrice: 3 });
  add(d(7, 12), 'expense', 'Rice', 'Cycle 2', 'Production supplies', 'Fertilizer', 'Urea, 8 bags', 200, { quantity: 8, unit: 'bag', unitPrice: 25 });
  add(d(10, 28), 'income', 'Rice', 'Cycle 2', 'Harvest sale', '', 'Paddy, 1.8 t', 2900, { quantity: 1800, unit: 'kg', unitPrice: 1.61, party: 'Rice mill' });
  add(d(4, 2), 'expense', 'Farm-wide', '', 'Farm infrastructure', 'Water system', 'Deep well', 5200, { source: 'Loan' });
  add(d(6, 15), 'expense', 'Mango', `Planted ${y - 7}`, 'Labor and hired services', 'Spraying and weeding', 'Pruning and spraying', 300);
  add(d(5, 15), 'income', 'Mango', `Planted ${y - 7}`, 'Harvest sale', '', 'Mango, 1.1 t', 2200, { quantity: 1100, unit: 'kg', unitPrice: 2 });
  add(d(3, 3), 'expense', 'Vegetables', 'Cycle 1', 'Production supplies', 'Seeds and seedlings', 'Tomato and eggplant seedlings', 120);
  add(d(5, 30), 'income', 'Vegetables', 'Cycle 1', 'Harvest sale', '', 'Tomatoes and eggplant', 640, { party: 'Weekend market' });
  add(d(8, 8), 'expense', 'Farm-wide', '', 'Wages and shares', 'Wages', 'Farm helper, July', 250);
  await store.addRecords(R);
}
