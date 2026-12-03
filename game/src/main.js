// main.js — Entry orchestration, simulation loop, keyboard/mouse controls, HUD sync, and modals

import {
  BUILDING_CATALOG,
  PLOT_SLOTS,
  constructBuildingOnSlot,
  getBuildingSpec,
  getUpgradeCost,
  upgradeBuildingLevel,
} from './buildings.js';
import {
  appendLedgerEntry,
  computeRestockCost,
  currentWeather,
  payDailyUpkeepAndWages,
  restockRawSupplies,
} from './economy.js';
import {
  createInitialStaff,
  hireHarborStaff,
  spawnPromenadeCustomer,
  stepCustomersAndStaff,
} from './agents.js';
import {
  COMPOUNDING_CHARTERS,
  buildMonthlyProfitReport,
  checkDailyHazardTrigger,
  evaluateHazardBanner,
} from './events.js';
import { renderHarborScene } from './renderer.js';
import { HarborSoundSynth } from './audio.js';

function createSeededRng(seed = 20261203) {
  let s = seed >>> 0;
  return function nextRand() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createInitialGameState() {
  return {
    started: false,
    paused: false,
    speed: 1,
    tick: 0,
    dayTicks: 0,
    day: 1,
    month: 1,
    money: 1250,
    mood: 92,
    priceTier: 'artisan',
    selectedBuildType: 'roastery',
    selectedSlot: 0,
    stock: { beans: 45, matcha: 30, flour: 35 },
    slots: PLOT_SLOTS.map(() => ({
      typeId: null,
      level: 0,
      revenueEarned: 0,
      servedCount: 0,
    })),
    staff: createInitialStaff(),
    customers: [],
    coins: [],
    charters: [],
    ledger: [],
    ledgerSeq: 0,
    guestSeq: 0,
    thoughts: [
      'Ferry Commuter: "Morning! Ready for fresh harbor espresso."',
      'Linnea (Master Roaster): "Build stalls on Pier A1–A4 to greet the ferry crowd!"',
    ],
    monthStats: freshMonthStats(),
    lastReport: null,
    rng: createSeededRng(20261203),
  };
}

function freshMonthStats() {
  return {
    revenue: 0,
    stockSpent: 0,
    wagesPaid: 0,
    buildSpent: 0,
    hazardResolved: false,
    hazardAvoided: false,
    hazardDelta: 0,
    hazardNote: '',
    byBuilding: {},
  };
}

const sound = new HarborSoundSynth();
const state = createInitialGameState();
// Expose deterministic hook for playtesting & real browser screenshot inspection
window.__tycoon = { state, advanceTicks };

const canvas = document.getElementById('harbor-canvas');
const ctx = canvas.getContext('2d');

function initStarterRoastery() {
  // Begin run with 1 Copper Roastery on Pier A1 so guests arrive immediately while leaving 7 slots open
  state.slots[0] = { typeId: 'roastery', level: 1, revenueEarned: 0, servedCount: 0 };
  appendLedgerEntry(state, 'Harbor Opening Grant & Starter Roastery', 1250);
}

function renderBuildingPalette() {
  const wrap = document.getElementById('building-palette');
  wrap.innerHTML = '';
  for (const b of BUILDING_CATALOG) {
    const card = document.createElement('div');
    card.className = `b-card${state.selectedBuildType === b.id ? ' selected' : ''}`;
    card.innerHTML = `
      <div class="b-card-top">
        <span class="b-icon">${b.icon}</span>
        <span class="b-cost">$${b.cost}</span>
      </div>
      <div class="b-name">${b.name}</div>
      <div class="b-desc">${b.summary}</div>
      <div class="b-key">[Key ${b.keyHint}]</div>
    `;
    card.addEventListener('click', () => {
      state.selectedBuildType = b.id;
      renderBuildingPalette();
      syncHudAndPanels();
    });
    wrap.appendChild(card);
  }
}

function handleCanvasClick(ev) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const mx = (ev.clientX - rect.left) * scaleX;
  const my = (ev.clientY - rect.top) * scaleY;

  for (const p of PLOT_SLOTS) {
    if (mx >= p.x && mx <= p.x + p.w && my >= p.y && my <= p.y + p.h) {
      state.selectedSlot = p.index;
      const slot = state.slots[p.index];
      if (!slot.typeId) {
        const res = constructBuildingOnSlot(state, p.index, state.selectedBuildType);
        if (res.ok) {
          appendLedgerEntry(state, `Built ${res.spec.name} on ${p.label}`, -res.spec.cost);
          sound.playBuildThud();
        }
      }
      syncHudAndPanels();
      return;
    }
  }
}

function upgradeSelectedSlot() {
  const idx = state.selectedSlot;
  const slot = state.slots[idx];
  if (!slot || !slot.typeId) return;
  const spec = getBuildingSpec(slot.typeId);
  const res = upgradeBuildingLevel(state, idx);
  if (res.ok) {
    appendLedgerEntry(state, `Upgraded ${spec.name} to Lv.${res.level}`, -res.cost);
    sound.playLevelUp();
    syncHudAndPanels();
  }
}

function clearSelectedSlot() {
  const idx = state.selectedSlot;
  const slot = state.slots[idx];
  if (!slot || !slot.typeId) return;
  const spec = getBuildingSpec(slot.typeId);
  const salvage = Math.round(spec.cost * 0.4);
  state.money += salvage;
  state.slots[idx] = { typeId: null, level: 0, revenueEarned: 0, servedCount: 0 };
  appendLedgerEntry(state, `Cleared ${spec.name} (+$${salvage} salvage)`, salvage);
  syncHudAndPanels();
}

export function advanceSimulationTick() {
  state.tick += 1;
  state.dayTicks += 1;

  if (state.tick % 9 === 0) {
    spawnPromenadeCustomer(state);
  }
  stepCustomersAndStaff(state, sound);

  // Quartermaster auto-restock check
  if (
    state.staff.some((s) => s.role === 'Dock Quartermaster') &&
    (state.stock.beans < 6 || state.stock.matcha < 6 || state.stock.flour < 6)
  ) {
    restockRawSupplies(state, 25);
  }

  // 180 ticks = 1 business day (10 days = 1 month)
  if (state.dayTicks >= 180) {
    state.dayTicks = 0;
    payDailyUpkeepAndWages(state);
    checkDailyHazardTrigger(state, sound);

    if (state.day >= 10) {
      state.lastReport = buildMonthlyProfitReport(state);
      openProfitModal(state.lastReport, true);
      state.paused = true;
    } else {
      state.day += 1;
    }
  }
}

function advanceTicks(count) {
  for (let i = 0; i < count; i++) {
    advanceSimulationTick();
  }
  renderHarborScene(ctx, state);
  syncHudAndPanels();
}

function openCrewModal() {
  const modal = document.getElementById('crew-modal');
  const body = document.getElementById('crew-modal-body');
  const haz = evaluateHazardBanner(state);
  body.innerHTML = `
    <div class="sub-box">
      <h3>👷 Active Harbor Crew (${state.staff.length} / 6)</h3>
      ${state.staff
        .map(
          (s) => `<div class="staff-item">
            <div><span class="staff-role">${s.badge} ${s.name} — ${s.role}</span><div class="staff-meta">${s.perk}</div></div>
            <b class="neg">-$${s.dailyWage}/day</b>
          </div>`
        )
        .join('')}
      <p style="font-size:12px;color:#9db4c0;margin-top:6px;">Hiring crew accelerates brew service, prevents long ferry queues, and unlocks automatic bin restocking.</p>
    </div>
    <div class="sub-box">
      <h3>🧭 Guest Sentiment &amp; Avoidable Bad-Month Forecast</h3>
      <div class="audit-callout ${haz.safe ? 'good' : 'bad'}">${haz.text}</div>
      <div style="font-size:12px;color:#e2e8f0;">Plaza Satisfaction: <b style="color:#80ed99">${state.mood}%</b> · Retail Tier: <b>${state.priceTier.toUpperCase()}</b></div>
      <div class="thought-list" style="max-height:160px;">
        ${state.thoughts.map((t) => `<div class="thought-row">${t}</div>`).join('')}
      </div>
    </div>
  `;
  modal.classList.remove('hidden');
}

function openProfitModal(reportInput = null, endOfMonth = false) {
  const rep = reportInput || buildMonthlyProfitReport(state);
  const modal = document.getElementById('profit-modal');
  document.getElementById('profit-modal-title').textContent = endOfMonth
    ? `📊 MONTH ${rep.month} FINAL PROFIT & CHARTER SELECTION`
    : `📊 MONTH ${rep.month} LIVE PROFIT & LEDGER SHEET`;

  const buildingRows = Object.entries(rep.byBuilding)
    .map(([name, rev]) => `<tr><td>${name}</td><td class="pos">+$${rev}</td></tr>`)
    .join('') || '<tr><td>No sales recorded yet</td><td>$0</td></tr>';

  const body = document.getElementById('profit-modal-body');
  body.innerHTML = `
    <div class="profit-kpi-row">
      <div class="kpi-tile"><span>Gross Stall Sales</span><b class="pos">+$${rep.revenue}</b></div>
      <div class="kpi-tile"><span>Raw Stock &amp; Wages</span><b class="neg">-$${rep.stockSpent + rep.wagesPaid}</b></div>
      <div class="kpi-tile"><span>Operating Profit</span><b class="${rep.operatingNet >= 0 ? 'pos' : 'neg'}">${rep.operatingNet >= 0 ? '+' : '-'}$${Math.abs(rep.operatingNet)}</b></div>
      <div class="kpi-tile"><span>CapEx (New Builds)</span><b style="color:#ffd166">-$${rep.buildSpent}</b></div>
    </div>
    <div class="audit-callout ${rep.hazardAvoided || rep.hazardDelta >= 0 ? 'good' : 'bad'}" style="margin-top:10px;">
      ${rep.hazardNote}
    </div>
    <table class="profit-table" style="margin-top:8px;">
      <thead><tr><th>Revenue Source / Stall</th><th>Month-to-Date Gross</th></tr></thead>
      <tbody>${buildingRows}</tbody>
    </table>
    <div style="margin-top:10px;">
      <div class="dock-title">COMPOUNDING HARBOR CHARTERS (CLICK ONE FOR NEXT MONTH):</div>
      <div class="charter-grid">
        ${COMPOUNDING_CHARTERS.map(
          (c) => `<div class="charter-card ${state.charters.includes(c.id) ? 'picked' : ''}" data-charter="${c.id}">
            <b>📜 ${c.name}</b>
            <p>${c.desc}</p>
          </div>`
        ).join('')}
      </div>
    </div>
  `;

  body.querySelectorAll('.charter-card').forEach((el) => {
    el.addEventListener('click', () => {
      const cid = el.getAttribute('data-charter');
      if (!state.charters.includes(cid)) state.charters.push(cid);
      body.querySelectorAll('.charter-card').forEach((x) => x.classList.remove('picked'));
      el.classList.add('picked');
    });
  });

  const closeBtn = document.getElementById('btn-close-profit');
  closeBtn.onclick = () => {
    modal.classList.add('hidden');
    if (endOfMonth) {
      state.month += 1;
      state.day = 1;
      state.monthStats = freshMonthStats();
      state.paused = false;
      syncHudAndPanels();
    }
  };

  modal.classList.remove('hidden');
}

export function syncHudAndPanels() {
  document.getElementById('hud-money').textContent = `$${Math.round(state.money).toLocaleString('en-US')}`;
  const opNet =
    state.monthStats.revenue -
    state.monthStats.stockSpent -
    state.monthStats.wagesPaid +
    state.monthStats.hazardDelta;
  const netRateEl = document.getElementById('hud-net-rate');
  netRateEl.textContent = `${opNet >= 0 ? '+' : '-'}$${Math.abs(opNet)} Op.Net`;
  netRateEl.style.color = opNet >= 0 ? '#52b788' : '#f28482';

  document.getElementById('hud-day').textContent = `Day ${state.day} / 10 · Month ${state.month}`;
  document.getElementById('hud-weather').textContent = currentWeather(state).label;

  document.getElementById('stock-beans').textContent = String(state.stock.beans);
  document.getElementById('stock-matcha').textContent = String(state.stock.matcha);
  document.getElementById('stock-flour').textContent = String(state.stock.flour);
  document.getElementById('btn-restock').textContent = `📦 Restock +30 ($${computeRestockCost(state)})`;

  const haz = evaluateHazardBanner(state);
  const banner = document.getElementById('hazard-banner');
  banner.className = `hazard-banner${haz.safe ? ' safe' : ''}`;
  document.getElementById('hazard-text').textContent = haz.text;

  // Selected slot inspector
  const slot = state.slots[state.selectedSlot];
  const plot = PLOT_SLOTS[state.selectedSlot];
  document.getElementById('selected-slot-label').textContent = `(${plot.label})`;
  const upgBtn = document.getElementById('btn-upgrade-slot');
  const demBtn = document.getElementById('btn-demolish-slot');

  if (slot && slot.typeId) {
    const spec = getBuildingSpec(slot.typeId);
    const upgCost = getUpgradeCost(slot);
    document.getElementById('slot-detail-text').textContent =
      `${spec.name} Lv.${slot.level} · Served ${slot.servedCount} ($${slot.revenueEarned})`;
    upgBtn.disabled = slot.level >= 4 || state.money < upgCost;
    upgBtn.textContent = slot.level >= 4 ? 'MAX LV.4' : `⬆ Lv.${slot.level + 1} ($${upgCost})`;
    demBtn.disabled = false;
  } else {
    const spec = getBuildingSpec(state.selectedBuildType);
    document.getElementById('slot-detail-text').textContent =
      `Empty ${plot.label} — Click plot to build ${spec.name} ($${spec.cost})`;
    upgBtn.disabled = true;
    upgBtn.textContent = '⬆ Upgrade [U]';
    demBtn.disabled = true;
  }

  // Crew & Guests right panel
  const moodLabel = state.mood >= 85 ? 'Thrilled' : state.mood >= 65 ? 'Content' : 'Restless';
  document.getElementById('guest-mood').textContent = `${state.mood}% ${moodLabel}`;
  document.getElementById('guest-count').textContent = String(state.customers.length);
  document.getElementById('staff-count').textContent = String(state.staff.length);

  document.getElementById('staff-list').innerHTML = state.staff
    .map(
      (s) => `<div class="staff-item">
        <span class="staff-role">${s.badge} ${s.name} (${s.role})</span>
        <span class="staff-meta">-$${s.dailyWage}/d</span>
      </div>`
    )
    .join('');

  document.getElementById('customer-thought-list').innerHTML = state.thoughts
    .slice(0, 5)
    .map((t) => `<div class="thought-row">${t}</div>`)
    .join('');

  // Ledger summary & feed
  document.getElementById('sum-rev').textContent = `+$${state.monthStats.revenue}`;
  document.getElementById('sum-cost').textContent = `-$${state.monthStats.stockSpent + state.monthStats.buildSpent}`;
  document.getElementById('sum-wages').textContent = `-$${state.monthStats.wagesPaid}`;
  const totalNet = opNet - state.monthStats.buildSpent;
  const sumNetEl = document.getElementById('sum-net');
  sumNetEl.textContent = `${totalNet >= 0 ? '+' : '-'}$${Math.abs(totalNet)}`;
  sumNetEl.className = totalNet >= 0 ? 'pos' : 'neg';
  document.getElementById('month-net-badge').textContent = `${opNet >= 0 ? '+' : '-'}$${Math.abs(opNet)} Op`;

  document.getElementById('live-ledger-feed').innerHTML = state.ledger
    .slice(0, 10)
    .map(
      (item) => `<div class="ledger-line">
        <span>M${item.month}·D${item.day} ${item.label}</span>
        <b class="${item.deltaUsd >= 0 ? 'pos' : 'neg'}">${item.formatted}</b>
      </div>`
    )
    .join('');
}

export function bindKeyboardAndMouseInput() {
  canvas.addEventListener('click', handleCanvasClick);

  document.getElementById('btn-start-game').addEventListener('click', () => {
    state.started = true;
    document.getElementById('title-screen-overlay').classList.add('hidden');
    sound.playLevelUp();
    syncHudAndPanels();
  });

  document.getElementById('btn-restock').addEventListener('click', () => {
    if (restockRawSupplies(state, 30).ok) {
      sound.playBuildThud();
      syncHudAndPanels();
    }
  });

  document.getElementById('btn-speed').addEventListener('click', (ev) => {
    if (state.paused) {
      state.paused = false;
      state.speed = 1;
    } else if (state.speed === 1) {
      state.speed = 3;
    } else {
      state.paused = true;
    }
    ev.currentTarget.textContent = state.paused ? '⏸ Paused' : `▶ ${state.speed}x`;
  });

  document.getElementById('btn-staff-view').addEventListener('click', () => openCrewModal());
  document.getElementById('btn-close-crew').addEventListener('click', () => {
    document.getElementById('crew-modal').classList.add('hidden');
  });

  document.getElementById('btn-profit-view').addEventListener('click', () => openProfitModal(null, false));

  document.getElementById('btn-sound').addEventListener('click', (ev) => {
    const on = sound.toggle();
    ev.currentTarget.textContent = on ? '🔊 Sound' : '🔇 Muted';
  });

  document.getElementById('btn-hire-staff').addEventListener('click', () => {
    const res = hireHarborStaff(state);
    if (res.ok) {
      appendLedgerEntry(state, `Hired ${res.member.name} (${res.member.role})`, -res.hireFee);
      sound.playLevelUp();
      syncHudAndPanels();
    }
  });

  document.getElementById('btn-upgrade-slot').addEventListener('click', upgradeSelectedSlot);
  document.getElementById('btn-demolish-slot').addEventListener('click', clearSelectedSlot);

  document.querySelectorAll('.tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.priceTier = btn.getAttribute('data-price');
      document.querySelectorAll('.tier-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      syncHudAndPanels();
    });
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key >= '1' && ev.key <= '5') {
      const idx = Number(ev.key) - 1;
      state.selectedBuildType = BUILDING_CATALOG[idx].id;
      renderBuildingPalette();
      syncHudAndPanels();
    } else if (ev.key === 'u' || ev.key === 'U') {
      upgradeSelectedSlot();
    } else if (ev.key === 'r' || ev.key === 'R') {
      if (restockRawSupplies(state, 30).ok) syncHudAndPanels();
    } else if (ev.key === 'p' || ev.key === 'P') {
      openProfitModal(null, false);
    } else if (ev.key === 'c' || ev.key === 'C') {
      openCrewModal();
    } else if (ev.key === ' ') {
      ev.preventDefault();
      document.getElementById('btn-speed').click();
    }
  });
}

export function bootHarborTycoon() {
  initStarterRoastery();
  renderBuildingPalette();
  bindKeyboardAndMouseInput();
  renderHarborScene(ctx, state);
  syncHudAndPanels();

  function frame() {
    if (state.started && !state.paused) {
      for (let i = 0; i < state.speed; i++) {
        advanceSimulationTick();
      }
      syncHudAndPanels();
    }
    renderHarborScene(ctx, state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

bootHarborTycoon();
