// events.js — Avoidable bad-month hazard forecast, end-of-month profit audit, and compounding charters

import { appendLedgerEntry, countVaultProtection } from './economy.js';

export const MONTHLY_HAZARDS = [
  {
    month: 1,
    triggerDay: 8,
    title: 'Saltwater Monsoon Humidity',
    warning: 'FORECAST: Monsoon Squall hits Day 8! Build a Solar Climate Vault ($290) to prevent -$340 spoiled stock.',
    mitigatedMsg: 'AVOIDED BAD MONTH: Your Solar Climate Vault sealed raw beans & flour during Day 8 Monsoon (+$140 Freshness Bonus)!',
    failedMsg: 'AVOIDABLE BAD MONTH: No Solar Climate Vault built before Day 8 Monsoon — 45% stock spoiled & emergency dry-out cost -$340!',
    penaltyCash: 340,
    bonusCash: 140,
    checkSafe: (state) => countVaultProtection(state).vaults >= 1,
  },
  {
    month: 2,
    triggerDay: 8,
    title: 'Harbor Freight Tariff Spike',
    warning: 'FORECAST: Freight Surge hits Day 8! Hold >= 60 total Stock + Lv.2 Vault or pay -$460 emergency airlift.',
    mitigatedMsg: 'AVOIDED BAD MONTH: Deep Vault reserves weathered the Day 8 Freight Surge (+$210 Rival Overflow Sales)!',
    failedMsg: 'AVOIDABLE BAD MONTH: Thin reserves forced emergency airlift during Day 8 Freight Surge (-$460)!',
    penaltyCash: 460,
    bonusCash: 210,
    checkSafe: (state) => {
      const totalStock = state.stock.beans + state.stock.matcha + state.stock.flour;
      return countVaultProtection(state).levels >= 2 && totalStock >= 60;
    },
  },
];

export const COMPOUNDING_CHARTERS = [
  {
    id: 'ferry_pass',
    name: 'Ferry Commuter Charter',
    desc: 'Compounds +20% permanent customer arrival rate every day for the rest of the run.',
  },
  {
    id: 'bean_contract',
    name: 'Direct-Origin Bean Fleet',
    desc: 'Compounds -25% warehouse restock cost on all future supply shipments.',
  },
  {
    id: 'guild_crest',
    name: 'Artisan Roaster Seal',
    desc: 'Compounds +$3 base drink & pastry price across every stall without hurting mood.',
  },
];

export function activeHazardForMonth(month) {
  return MONTHLY_HAZARDS[(month - 1) % MONTHLY_HAZARDS.length];
}

export function evaluateHazardBanner(state) {
  const haz = activeHazardForMonth(state.month);
  const safe = haz.checkSafe(state);
  if (state.monthStats.hazardResolved) {
    return {
      safe: state.monthStats.hazardAvoided,
      text: state.monthStats.hazardNote,
    };
  }
  if (safe) {
    return {
      safe: true,
      text: `PROTECTED FOR DAY ${haz.triggerDay}: ${haz.title} mitigated by your Solar Climate Vault!`,
    };
  }
  return {
    safe: false,
    text: haz.warning,
  };
}

export function checkDailyHazardTrigger(state, sound) {
  const haz = activeHazardForMonth(state.month);
  if (state.day !== haz.triggerDay || state.monthStats.hazardResolved) return;

  state.monthStats.hazardResolved = true;
  if (haz.checkSafe(state)) {
    state.monthStats.hazardAvoided = true;
    state.monthStats.hazardDelta = haz.bonusCash;
    state.monthStats.hazardNote = haz.mitigatedMsg;
    state.money += haz.bonusCash;
    appendLedgerEntry(state, `Avoided ${haz.title} Bonus`, haz.bonusCash);
    sound.playLevelUp();
  } else {
    state.monthStats.hazardAvoided = false;
    state.monthStats.hazardDelta = -haz.penaltyCash;
    state.monthStats.hazardNote = haz.failedMsg;
    state.money = Math.max(0, state.money - haz.penaltyCash);
    state.stock.beans = Math.floor(state.stock.beans * 0.55);
    state.stock.flour = Math.floor(state.stock.flour * 0.55);
    appendLedgerEntry(state, `Bad Month: ${haz.title}`, -haz.penaltyCash);
    sound.playWarningBell();
  }
}

export function buildMonthlyProfitReport(state) {
  const s = state.monthStats;
  const operatingNet = s.revenue - s.stockSpent - s.wagesPaid + s.hazardDelta;
  const totalNet = operatingNet - s.buildSpent;
  return {
    month: state.month,
    revenue: s.revenue,
    stockSpent: s.stockSpent,
    wagesPaid: s.wagesPaid,
    buildSpent: s.buildSpent,
    hazardAvoided: s.hazardAvoided,
    hazardDelta: s.hazardDelta,
    hazardNote: s.hazardNote || (activeHazardForMonth(state.month).checkSafe(state)
      ? 'Solar Vault active — zero monsoon spoilage incurred.'
      : 'Unprotected warehouse: build a Solar Climate Vault before Day 8 to prevent -$340 monsoon spoilage.'),
    operatingNet,
    totalNet,
    byBuilding: { ...s.byBuilding },
  };
}
