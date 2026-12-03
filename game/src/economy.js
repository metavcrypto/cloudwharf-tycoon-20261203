// economy.js — Weather demand shifts, retail price elasticity, raw stock supply, wages, and live ledger

import { calculateAdjacencySynergy, getBuildingSpec } from './buildings.js';

export const WEATHER_DEMAND_CYCLE = [
  { id: 'sunny_ferry', label: '☀ Sunny Ferry Rush (+25% Traffic)', trafficMult: 1.25, pref: { matcha: 1.35, roastery: 1.1, bakery: 1.0 } },
  { id: 'harbor_fog', label: '🌫 Cold Harbor Fog (+40% Hot Drinks)', trafficMult: 1.05, pref: { roastery: 1.4, bakery: 1.35, matcha: 0.8 } },
  { id: 'regatta_fest', label: '⛵ Regatta Pier Festival (+45% Demand)', trafficMult: 1.45, pref: { roastery: 1.25, matcha: 1.3, bakery: 1.3 } },
  { id: 'calm_breeze', label: '🌤 Calm Tradewind (Steady Demand)', trafficMult: 1.0, pref: { roastery: 1.05, matcha: 1.05, bakery: 1.05 } },
  { id: 'monsoon_warn', label: '🌧 Humid Squall Front (Check Vaults!)', trafficMult: 0.9, pref: { roastery: 1.25, bakery: 1.2, matcha: 0.85 } },
];

export const RETAIL_PRICE_TIERS = {
  fair: { label: '$5 Value', priceMult: 0.72, demandMult: 1.32, moodDelta: +4 },
  artisan: { label: '$8 Artisan', priceMult: 1.0, demandMult: 1.0, moodDelta: +1 },
  reserve: { label: '$12 Reserve', priceMult: 1.48, demandMult: 0.74, moodDelta: -3 },
};

export function currentWeather(state) {
  const idx = (state.day - 1 + (state.month - 1) * 2) % WEATHER_DEMAND_CYCLE.length;
  return WEATHER_DEMAND_CYCLE[idx];
}

export function appendLedgerEntry(state, label, deltaUsd) {
  const sign = deltaUsd >= 0 ? '+' : '-';
  state.ledger.unshift({
    id: ++state.ledgerSeq,
    day: state.day,
    month: state.month,
    label,
    deltaUsd,
    formatted: `${sign}$${Math.abs(Math.round(deltaUsd))}`,
  });
  if (state.ledger.length > 28) state.ledger.pop();
}

export function countVaultProtection(state) {
  let vaults = 0;
  let levels = 0;
  for (const s of state.slots) {
    if (s.typeId === 'vault') {
      vaults++;
      levels += s.level;
    }
  }
  return { vaults, levels };
}

export function computeRestockCost(state) {
  const { levels } = countVaultProtection(state);
  const charterDiscount = state.charters.includes('bean_contract') ? 0.75 : 1.0;
  const vaultDiscount = Math.max(0.7, 1.0 - levels * 0.12);
  return Math.round(120 * charterDiscount * vaultDiscount);
}

export function restockRawSupplies(state, batchUnits = 30) {
  const cost = computeRestockCost(state);
  if (state.money < cost) return { ok: false, cost };
  state.money -= cost;
  state.stock.beans += batchUnits;
  state.stock.matcha += batchUnits;
  state.stock.flour += batchUnits;
  state.monthStats.stockSpent += cost;
  appendLedgerEntry(state, `Restocked +${batchUnits} Beans/Matcha/Flour`, -cost);
  return { ok: true, cost };
}

export function computeSaleValue(state, slotIndex) {
  const slot = state.slots[slotIndex];
  const spec = getBuildingSpec(slot.typeId);
  if (!spec || !spec.stockKey) return 0;

  const tier = RETAIL_PRICE_TIERS[state.priceTier] || RETAIL_PRICE_TIERS.artisan;
  const weather = currentWeather(state);
  const weatherBoost = weather.pref[spec.id] || 1.0;
  const synergy = calculateAdjacencySynergy(state.slots, slotIndex);
  const staffBoost = 1.0 + state.staff.length * 0.06;
  const charterPrice = state.charters.includes('guild_crest') ? 3 : 0;

  const raw = (spec.basePrice + charterPrice) * tier.priceMult * weatherBoost * synergy * staffBoost;
  return Math.max(4, Math.round(raw));
}

export function processSaleTransaction(state, slotIndex, guestName) {
  const slot = state.slots[slotIndex];
  const spec = getBuildingSpec(slot.typeId);
  if (!spec || !spec.stockKey) return { sold: false, reason: 'utility' };

  if (state.stock[spec.stockKey] <= 0) {
    state.mood = Math.max(35, state.mood - 3);
    state.thoughts.unshift(`${guestName}: "${spec.name} ran out of ${spec.stockKey}!"`);
    if (state.thoughts.length > 7) state.thoughts.pop();
    return { sold: false, reason: 'out_of_stock' };
  }

  state.stock[spec.stockKey] -= 1;
  const amount = computeSaleValue(state, slotIndex);
  state.money += amount;
  slot.revenueEarned += amount;
  slot.servedCount += 1;
  state.monthStats.revenue += amount;
  state.monthStats.byBuilding[spec.name] = (state.monthStats.byBuilding[spec.name] || 0) + amount;

  const tier = RETAIL_PRICE_TIERS[state.priceTier];
  const stageCount = state.slots.filter((s) => s.typeId === 'stage').length;
  state.mood = Math.max(40, Math.min(99, state.mood + (tier.moodDelta > 0 ? 1 : 0) + (stageCount > 0 ? 1 : 0)));

  if (slot.servedCount % 3 === 1) {
    appendLedgerEntry(state, `${spec.name} Lv.${slot.level} sale`, amount);
  }
  if (slot.servedCount % 4 === 1) {
    const quotes = [
      'Velvety crema by the sea!',
      'Worth every coin after the ferry!',
      'Pairing roast + pastry is perfection.',
      'Love the lantern stage music!',
      'Crisp crust & zero wait in line!',
    ];
    const q = quotes[(slot.servedCount + slotIndex) % quotes.length];
    state.thoughts.unshift(`${guestName} bought ${spec.name} ($${amount}) — "${q}"`);
    if (state.thoughts.length > 7) state.thoughts.pop();
  }
  return { sold: true, amount, spec };
}

export function payDailyUpkeepAndWages(state) {
  let upkeep = 0;
  for (const s of state.slots) {
    if (!s.typeId) continue;
    const spec = getBuildingSpec(s.typeId);
    upkeep += spec.upkeep + (s.level - 1) * 6;
  }
  const wages = state.staff.reduce((sum, member) => sum + member.dailyWage, 0);
  const total = upkeep + wages;
  state.money -= total;
  state.monthStats.wagesPaid += total;
  appendLedgerEntry(state, `Day ${state.day} Crew Wages & Pier Upkeep`, -total);
  return total;
}
