// renderer.js — Harbor waterfront scene, distinct building silhouettes, walking guests/staff, and flying coins

import { PLOT_SLOTS, calculateAdjacencySynergy, getBuildingSpec } from './buildings.js';

export function renderHarborScene(ctx, state) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;

  drawWaterfrontAndWalkways(ctx, W, H, state.tick);

  for (let i = 0; i < PLOT_SLOTS.length; i++) {
    drawBuildablePlotSlot(ctx, PLOT_SLOTS[i], state.slots[i], state, i === state.selectedSlot);
  }

  drawWalkingCustomersAndStaff(ctx, state);
  drawFlyingCoinsAndPopups(ctx, state);
}

export function drawWaterfrontAndWalkways(ctx, W, H, tick) {
  // Harbor sea top strip & bottom channel
  const seaGrad = ctx.createLinearGradient(0, 0, 0, H);
  seaGrad.addColorStop(0, '#0e3b5c');
  seaGrad.addColorStop(0.2, '#145078');
  seaGrad.addColorStop(0.85, '#114569');
  seaGrad.addColorStop(1, '#0b2f4a');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle animated sea ripples
  ctx.strokeStyle = 'rgba(142, 202, 230, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 22; y < 92; y += 22) {
    ctx.beginPath();
    for (let x = 20; x < W - 20; x += 48) {
      const wave = Math.sin((x + tick * 1.4) * 0.04) * 3;
      ctx.moveTo(x, y + wave);
      ctx.lineTo(x + 26, y - wave);
    }
    ctx.stroke();
  }

  // Moored ferry silhouette at top-left dock
  ctx.fillStyle = '#f1faee';
  ctx.fillRect(36, 36, 118, 30);
  ctx.fillStyle = '#e09f3e';
  ctx.fillRect(54, 22, 62, 16);
  ctx.fillStyle = '#1d3557';
  ctx.font = 'bold 10px "Segoe UI", sans-serif';
  ctx.fillText('FERRY PIER #1', 45, 55);

  // Wooden pier deck & stone promenade
  ctx.fillStyle = '#3d2c1e';
  ctx.fillRect(24, 102, W - 48, 398);
  ctx.fillStyle = '#4f3a28';
  for (let x = 30; x < W - 30; x += 28) {
    ctx.fillRect(x, 104, 2, 394);
  }

  // Central stone customer promenade strip (between row 0 and row 1)
  ctx.fillStyle = '#2b3d4f';
  ctx.fillRect(24, 268, W - 48, 66);
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(32, 301);
  ctx.lineTo(W - 32, 301);
  ctx.stroke();
  ctx.setLineDash([]);

  // Warm harbor string lamp posts along promenade
  for (let x = 68; x <= 840; x += 192) {
    ctx.fillStyle = '#1b263b';
    ctx.fillRect(x - 2, 264, 4, 14);
    ctx.beginPath();
    ctx.arc(x, 263, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
  }
}

export function drawBuildablePlotSlot(ctx, rect, slotData, state, isSelected) {
  const { x, y, w, h, label, index } = rect;

  // Base parcel pad
  ctx.fillStyle = slotData.typeId ? '#1e3547' : 'rgba(20, 46, 68, 0.85)';
  ctx.strokeStyle = isSelected ? '#ffd166' : slotData.typeId ? '#5c8099' : '#64dfdf';
  ctx.lineWidth = isSelected ? 3.5 : 2;
  if (!slotData.typeId) ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  if (!slotData.typeId) {
    // Empty buildable slot visual
    ctx.fillStyle = '#8ecae6';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${label} · EMPTY SLOT [${index + 1}]`, x + w / 2, y + 36);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.fillText('+ BUILD', x + w / 2, y + 72);
    const activeSpec = getBuildingSpec(state.selectedBuildType);
    if (activeSpec) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '11px "Segoe UI", sans-serif';
      ctx.fillText(`Click: ${activeSpec.name} ($${activeSpec.cost})`, x + w / 2, y + 100);
    }
    ctx.textAlign = 'left';
    return;
  }

  // Occupied slot: draw distinct architectural silhouette!
  drawDistinctBuildingSilhouette(ctx, rect, slotData, state.tick);

  // Top-left Level & Synergy badge
  const syn = calculateAdjacencySynergy(state.slots, index);
  ctx.fillStyle = 'rgba(9, 20, 32, 0.88)';
  ctx.fillRect(x + 6, y + 6, 78, 20);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.fillText(`Lv.${slotData.level}`, x + 11, y + 20);
  if (syn > 1.01) {
    ctx.fillStyle = '#80ed99';
    ctx.fillText(`×${syn.toFixed(2)}`, x + 40, y + 20);
  }

  // Bottom nameplate & earned revenue counter
  const spec = getBuildingSpec(slotData.typeId);
  ctx.fillStyle = 'rgba(9, 20, 32, 0.9)';
  ctx.fillRect(x + 4, y + h - 25, w - 8, 21);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px "Segoe UI", sans-serif';
  ctx.fillText(spec.name, x + 9, y + h - 10);
  ctx.fillStyle = '#ffd166';
  ctx.textAlign = 'right';
  ctx.fillText(spec.stockKey ? `$${slotData.revenueEarned}` : 'ACTIVE', x + w - 9, y + h - 10);
  ctx.textAlign = 'left';
}

export function drawDistinctBuildingSilhouette(ctx, rect, slotData, tick) {
  const { x, y, w, h } = rect;
  const cx = x + w / 2;
  const baseBottom = y + h - 28;

  if (slotData.typeId === 'roastery') {
    // Silhouette 1: Domed Copper Drum Roastery + Tall Brass Chimney & Steam Puffs
    ctx.fillStyle = '#8c4a1c';
    ctx.fillRect(x + 28, baseBottom - 44, w - 56, 44);
    ctx.beginPath();
    ctx.arc(cx, baseBottom - 44, 42, Math.PI, 0);
    ctx.fillStyle = '#d97724';
    ctx.fill();
    // Chimney
    ctx.fillStyle = '#5c2f10';
    ctx.fillRect(cx + 22, baseBottom - 76, 14, 48);
    // Steam puff
    const puff = (tick % 40) * 0.4;
    ctx.beginPath();
    ctx.arc(cx + 29, baseBottom - 82 - puff, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
    // Warm espresso counter window
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - 24, baseBottom - 28, 48, 18);
  } else if (slotData.typeId === 'matcha') {
    // Silhouette 2: Sharp Teal A-Frame Botanical Glasshouse
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom - 80);
    ctx.lineTo(x + w - 24, baseBottom);
    ctx.lineTo(x + 24, baseBottom);
    ctx.closePath();
    ctx.fillStyle = '#2a9d8f';
    ctx.fill();
    ctx.strokeStyle = '#b7e4c7';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Glass lattice ribs
    ctx.beginPath();
    ctx.moveTo(cx, baseBottom - 80);
    ctx.lineTo(cx, baseBottom);
    ctx.moveTo(cx - 28, baseBottom - 36);
    ctx.lineTo(cx + 28, baseBottom - 36);
    ctx.stroke();
  } else if (slotData.typeId === 'bakery') {
    // Silhouette 3: Stepped Dutch-Gable Red-Brick Hearth Bakery + Glowing Arch Oven
    ctx.fillStyle = '#9e3b24';
    ctx.fillRect(x + 24, baseBottom - 46, w - 48, 46);
    ctx.fillRect(x + 40, baseBottom - 62, w - 80, 18);
    ctx.fillRect(cx - 18, baseBottom - 76, 36, 16);
    // Glowing brick oven arch
    ctx.beginPath();
    ctx.arc(cx, baseBottom - 4, 22, Math.PI, 0);
    ctx.fillStyle = '#ff9f1c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, baseBottom - 4, 13, Math.PI, 0);
    ctx.fillStyle = '#ffbf69';
    ctx.fill();
  } else if (slotData.typeId === 'vault') {
    // Silhouette 4: Twin Cylindrical Silver Climate Silo + Angled Blue Solar Array
    ctx.fillStyle = '#6c8ebf';
    ctx.fillRect(x + 32, baseBottom - 58, 44, 58);
    ctx.fillRect(cx + 6, baseBottom - 66, 46, 66);
    ctx.beginPath();
    ctx.ellipse(x + 54, baseBottom - 58, 22, 9, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#a9cce3';
    ctx.fill();
    // Angled solar panel wing
    ctx.fillStyle = '#00b4d8';
    ctx.fillRect(cx + 4, baseBottom - 76, 50, 12);
    ctx.strokeStyle = '#caf0f8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx + 4, baseBottom - 76, 50, 12);
  } else if (slotData.typeId === 'stage') {
    // Silhouette 5: Curved Pagoda Canopy Stage + Glowing Gold Lanterns
    ctx.fillStyle = '#7f5539';
    ctx.fillRect(x + 22, baseBottom - 14, w - 44, 14);
    ctx.fillRect(x + 34, baseBottom - 56, 7, 42);
    ctx.fillRect(x + w - 41, baseBottom - 56, 7, 42);
    // Swept canopy roof
    ctx.beginPath();
    ctx.moveTo(x + 14, baseBottom - 54);
    ctx.quadraticCurveTo(cx, baseBottom - 88, x + w - 14, baseBottom - 54);
    ctx.lineTo(x + w - 24, baseBottom - 44);
    ctx.quadraticCurveTo(cx, baseBottom - 68, x + 24, baseBottom - 44);
    ctx.closePath();
    ctx.fillStyle = '#e63946';
    ctx.fill();
    // Hanging glowing lanterns
    for (const lx of [cx - 32, cx, cx + 32]) {
      ctx.beginPath();
      ctx.arc(lx, baseBottom - 40 + Math.sin(tick * 0.08 + lx) * 2, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
    }
  }
}

export function drawWalkingCustomersAndStaff(ctx, state) {
  // Draw Staff Crew on promenade with role badges
  for (const s of state.staff) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = '#06d6a0';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`★ ${s.name}`, s.x, s.y - 11);
  }

  // Draw Customers moving through pier & queuing at shops
  for (const g of state.customers) {
    ctx.beginPath();
    ctx.arc(g.x, g.y, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = g.coat;
    ctx.fill();
    ctx.strokeStyle = '#0d1b2a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (g.phase === 'serving') {
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('☕...', g.x, g.y - 10);
    } else if (g.satisfied === true) {
      ctx.fillStyle = '#80ed99';
      ctx.font = 'bold 10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('♥', g.x, g.y - 10);
    } else if (g.satisfied === false) {
      ctx.fillStyle = '#f28482';
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', g.x, g.y - 10);
    }
  }
  ctx.textAlign = 'left';
}

export function drawFlyingCoinsAndPopups(ctx, state) {
  for (const c of state.coins) {
    ctx.beginPath();
    ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.strokeStyle = '#b5651d';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0d1b2a';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('$', c.x, c.y + 3.5);

    ctx.fillStyle = '#80ed99';
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.fillText(`+$${c.amount}`, c.x + 22, c.y - 4);
  }
  ctx.textAlign = 'left';
}
