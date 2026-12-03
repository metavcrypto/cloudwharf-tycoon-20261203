// buildings.js — Building catalog, waterfront plot slots, construction, upgrades, and adjacency synergies

export const BUILDING_CATALOG = [
  {
    id: 'roastery',
    keyHint: '1',
    name: 'Copper Roastery',
    icon: '☕',
    cost: 240,
    upgradeBase: 180,
    upkeep: 8,
    stockKey: 'beans',
    basePrice: 11,
    serviceCapacity: 4,
    silhouetteColor: '#d97724',
    summary: 'Serves espresso ($11+); +18% revenue next to Bakery',
  },
  {
    id: 'matcha',
    keyHint: '2',
    name: 'Glass Matcha Bar',
    icon: '🍵',
    cost: 320,
    upgradeBase: 220,
    upkeep: 10,
    stockKey: 'matcha',
    basePrice: 13,
    serviceCapacity: 4,
    silhouetteColor: '#2a9d8f',
    summary: 'High-margin iced ceremonial tea; thrives on sunny days',
  },
  {
    id: 'bakery',
    keyHint: '3',
    name: 'Brick Hearth Bakery',
    icon: '🥐',
    cost: 380,
    upgradeBase: 250,
    upkeep: 11,
    stockKey: 'flour',
    basePrice: 12,
    serviceCapacity: 5,
    silhouetteColor: '#c85a32',
    summary: 'Warm sourdough pastries; surges in cold harbor fog',
  },
  {
    id: 'vault',
    keyHint: '4',
    name: 'Solar Climate Vault',
    icon: '🛡',
    cost: 290,
    upgradeBase: 200,
    upkeep: 5,
    stockKey: null,
    basePrice: 0,
    serviceCapacity: 0,
    silhouetteColor: '#4cc9f0',
    summary: 'Shields stock from Monsoon spoilage & cuts restock -15%',
  },
  {
    id: 'stage',
    keyHint: '5',
    name: 'Lantern Acoustic Stage',
    icon: '🏮',
    cost: 420,
    upgradeBase: 280,
    upkeep: 9,
    stockKey: null,
    basePrice: 0,
    serviceCapacity: 0,
    silhouetteColor: '#ffd166',
    summary: 'Draws +30% pier foot traffic & raises price tolerance',
  },
];

// 8 waterfront buildable slots arranged along Upper Promenade & Lower Pier
export const PLOT_SLOTS = [
  { index: 0, row: 0, col: 0, x: 76, y: 132, w: 172, h: 128, label: 'Pier A1' },
  { index: 1, row: 0, col: 1, x: 276, y: 132, w: 172, h: 128, label: 'Pier A2' },
  { index: 2, row: 0, col: 2, x: 476, y: 132, w: 172, h: 128, label: 'Pier A3' },
  { index: 3, row: 0, col: 3, x: 676, y: 132, w: 172, h: 128, label: 'Pier A4' },
  { index: 4, row: 1, col: 0, x: 76, y: 344, w: 172, h: 128, label: 'Wharf B1' },
  { index: 5, row: 1, col: 1, x: 276, y: 344, w: 172, h: 128, label: 'Wharf B2' },
  { index: 6, row: 1, col: 2, x: 476, y: 344, w: 172, h: 128, label: 'Wharf B3' },
  { index: 7, row: 1, col: 3, x: 676, y: 344, w: 172, h: 128, label: 'Wharf B4' },
];

export function getBuildingSpec(typeId) {
  return BUILDING_CATALOG.find((b) => b.id === typeId) || null;
}

export function getUpgradeCost(slotData) {
  if (!slotData || !slotData.typeId) return 0;
  const spec = getBuildingSpec(slotData.typeId);
  return Math.round(spec.upgradeBase * Math.pow(1.45, slotData.level - 1));
}

export function calculateAdjacencySynergy(slots, slotIndex) {
  const target = slots[slotIndex];
  if (!target || !target.typeId) return 1.0;
  const pos = PLOT_SLOTS[slotIndex];
  let mult = 1.0 + (target.level - 1) * 0.28;

  for (let i = 0; i < slots.length; i++) {
    if (i === slotIndex || !slots[i].typeId) continue;
    const otherPos = PLOT_SLOTS[i];
    const manhattan = Math.abs(pos.row - otherPos.row) + Math.abs(pos.col - otherPos.col);
    if (manhattan === 1) {
      if (slots[i].typeId === 'stage') mult += 0.22 + (slots[i].level - 1) * 0.08;
      if (target.typeId === 'roastery' && slots[i].typeId === 'bakery') mult += 0.18;
      if (target.typeId === 'bakery' && slots[i].typeId === 'roastery') mult += 0.15;
      if (target.typeId === 'matcha' && slots[i].typeId === 'stage') mult += 0.14;
    }
  }
  return mult;
}

export function constructBuildingOnSlot(state, slotIndex, typeId) {
  const slot = state.slots[slotIndex];
  const spec = getBuildingSpec(typeId);
  if (!slot || slot.typeId || !spec) return { ok: false, reason: 'Slot occupied' };
  if (state.money < spec.cost) return { ok: false, reason: 'Insufficient funds' };

  state.money -= spec.cost;
  state.monthStats.buildSpent += spec.cost;
  slot.typeId = typeId;
  slot.level = 1;
  slot.revenueEarned = 0;
  slot.servedCount = 0;
  return { ok: true, spec };
}

export function upgradeBuildingLevel(state, slotIndex) {
  const slot = state.slots[slotIndex];
  if (!slot || !slot.typeId || slot.level >= 4) return { ok: false, reason: 'Max level' };
  const cost = getUpgradeCost(slot);
  if (state.money < cost) return { ok: false, reason: 'Insufficient funds' };

  state.money -= cost;
  state.monthStats.buildSpent += cost;
  slot.level += 1;
  return { ok: true, cost, level: slot.level };
}
