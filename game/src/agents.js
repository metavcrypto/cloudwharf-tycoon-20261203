// agents.js — Promenade customers, staff crew roster, pathfinding queues, and flying coin particles

import { PLOT_SLOTS, getBuildingSpec } from './buildings.js';
import { currentWeather, processSaleTransaction, RETAIL_PRICE_TIERS } from './economy.js';

export const CUSTOMER_ARCHETYPES = [
  { name: 'Ferry Commuter', coat: '#ffb703', speed: 1.55 },
  { name: 'Harbor Architect', coat: '#8ecae6', speed: 1.25 },
  { name: 'Tea Sommelier', coat: '#95d5b2', speed: 1.35 },
  { name: 'Regatta Skipper', coat: '#f28482', speed: 1.45 },
  { name: 'Artisan Critic', coat: '#cdb4db', speed: 1.2 },
];

export const STAFF_TEMPLATES = [
  { role: 'Master Roaster', badge: '🔥', dailyWage: 11, perk: '+12% Brew Speed & Yield' },
  { role: 'Express Barista', badge: '⚡', dailyWage: 9, perk: 'Cuts Queue Wait -25%' },
  { role: 'Dock Quartermaster', badge: '📦', dailyWage: 10, perk: 'Auto-Restocks Low Bins' },
  { role: 'Acoustic Host', badge: '🎶', dailyWage: 10, perk: '+6% Guest Tipping Mood' },
];

export function createInitialStaff() {
  return [
    { id: 1, name: 'Linnea', ...STAFF_TEMPLATES[0], x: 220, y: 292, dir: 1 },
    { id: 2, name: 'Mateo', ...STAFF_TEMPLATES[1], x: 560, y: 292, dir: -1 },
  ];
}

export function hireHarborStaff(state) {
  const hireFee = 110;
  if (state.money < hireFee || state.staff.length >= 6) return { ok: false };
  const tpl = STAFF_TEMPLATES[state.staff.length % STAFF_TEMPLATES.length];
  const names = ['Soren', 'Kaia', 'Tarek', 'Mina'];
  state.money -= hireFee;
  state.monthStats.wagesPaid += hireFee;
  state.staff.push({
    id: state.staff.length + 1,
    name: names[(state.staff.length - 2) % names.length],
    ...tpl,
    x: 160 + state.staff.length * 110,
    y: 296,
    dir: state.staff.length % 2 === 0 ? 1 : -1,
  });
  return { ok: true, member: state.staff[state.staff.length - 1], hireFee };
}

export function spawnPromenadeCustomer(state) {
  const shopIndices = [];
  for (let i = 0; i < state.slots.length; i++) {
    const spec = getBuildingSpec(state.slots[i].typeId);
    if (spec && spec.stockKey) shopIndices.push(i);
  }
  if (shopIndices.length === 0 || state.customers.length >= 26) return;

  const weather = currentWeather(state);
  const tier = RETAIL_PRICE_TIERS[state.priceTier];
  const stages = state.slots.filter((s) => s.typeId === 'stage').length;
  const charterTraffic = state.charters.includes('ferry_pass') ? 1.2 : 1.0;
  const shopScale = 0.75 + shopIndices.length * 0.25;
  const spawnChance = 0.46 * shopScale * weather.trafficMult * tier.demandMult * (1 + stages * 0.25) * charterTraffic;

  if (state.rng() > spawnChance) return;

  const targetSlot = shopIndices[Math.floor(state.rng() * shopIndices.length)];
  const plot = PLOT_SLOTS[targetSlot];
  const arch = CUSTOMER_ARCHETYPES[Math.floor(state.rng() * CUSTOMER_ARCHETYPES.length)];
  const fromLeft = state.rng() < 0.5;

  state.customers.push({
    id: ++state.guestSeq,
    name: arch.name,
    coat: arch.coat,
    x: fromLeft ? 18 : 882,
    y: 292 + (state.rng() - 0.5) * 26,
    targetSlot,
    destX: plot.x + plot.w * (0.3 + state.rng() * 0.4),
    destY: plot.row === 0 ? plot.y + plot.h + 14 : plot.y - 12,
    speed: arch.speed * (1 + state.staff.length * 0.05),
    phase: 'to_shop',
    dwellTicks: 18,
    satisfied: null,
  });
}

export function spawnFlyingCoinArc(state, fromX, fromY, amount) {
  state.coins.push({
    x: fromX,
    y: fromY,
    startX: fromX,
    startY: fromY,
    targetX: 220,
    targetY: 42,
    t: 0,
    amount,
  });
}

export function stepCustomersAndStaff(state, sound) {
  // Move staff along the central boardwalk & trigger auto-restock if Quartermaster hired
  for (const s of state.staff) {
    s.x += s.dir * 0.9;
    if (s.x > 815) s.dir = -1;
    if (s.x < 85) s.dir = 1;
  }

  // Advance customers toward shops, purchase, and exit pier
  for (let i = state.customers.length - 1; i >= 0; i--) {
    const g = state.customers[i];
    if (g.phase === 'to_shop') {
      const dx = g.destX - g.x;
      const dy = g.destY - g.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= g.speed + 2) {
        g.phase = 'serving';
      } else {
        g.x += (dx / dist) * g.speed;
        g.y += (dy / dist) * g.speed;
      }
    } else if (g.phase === 'serving') {
      g.dwellTicks -= 1;
      if (g.dwellTicks <= 0) {
        const sale = processSaleTransaction(state, g.targetSlot, g.name);
        g.satisfied = sale.sold;
        if (sale.sold) {
          spawnFlyingCoinArc(state, g.x, g.y - 12, sale.amount);
          sound.playCoinChime();
        }
        g.phase = 'leaving';
        g.destX = g.x < 450 ? -24 : 924;
        g.destY = 295;
      }
    } else {
      const dx = g.destX - g.x;
      const dy = g.destY - g.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= g.speed + 4) {
        state.customers.splice(i, 1);
      } else {
        g.x += (dx / dist) * (g.speed * 1.15);
        g.y += (dy / dist) * (g.speed * 1.15);
      }
    }
  }

  // Advance flying coin particles along quadratic arc to Treasury HUD
  for (let i = state.coins.length - 1; i >= 0; i--) {
    const c = state.coins[i];
    c.t += 0.045;
    if (c.t >= 1) {
      state.coins.splice(i, 1);
      continue;
    }
    const u = 1 - c.t;
    const ctrlX = (c.startX + c.targetX) * 0.5;
    const ctrlY = Math.min(c.startY, c.targetY) - 95;
    c.x = u * u * c.startX + 2 * u * c.t * ctrlX + c.t * c.t * c.targetX;
    c.y = u * u * c.startY + 2 * u * c.t * ctrlY + c.t * c.t * c.targetY;
  }
}
