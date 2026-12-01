// Emberfall — everything the eye sees: the island, its creatures, the
// campfire glow, the night itself, and the HUD. All art is drawn on canvas;
// there are no image files to load.
import { DAY_LENGTH, FOOD, LIGHT, MEAT, PLAYER, RECIPES, STEP, TILE, VIEW, WIN_DAYS, WORLD } from './config.js';
import { clamp, lerp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

// Inventory slots in hotbar order: label, key, colour, emoji-free glyph.
const SLOTS = [
  { key: 'wood', name: 'Wood', color: '#a9713f' },
  { key: 'stone', name: 'Stone', color: '#9aa3ad' },
  { key: 'berry', name: 'Berries', color: '#e26d9c' },
  { key: 'mushroom', name: 'Mushroom', color: '#e2574c' },
  { key: 'meat', name: 'Meat', color: '#c96a5a' },
  { key: 'cooked', name: 'Roast', color: '#d98e32' },
  { key: 'stew', name: 'Stew', color: '#b5772e' },
  { key: 'bandage', name: 'Bandage', color: '#e8e0c8' },
  { key: 'torch', name: 'Torch', color: '#ffb347' },
];

const FLOWER_COLORS = ['#f2a7c3', '#f7d774', '#c9a7f2', '#f2f2f2'];

// A stable pseudo-random shade per tile, so the grass never flickers.
function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >> 16)) >>> 0) % 1000) / 1000;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.light = document.createElement('canvas');
    this.light.width = VIEW.width;
    this.light.height = VIEW.height;
    this.camera = { x: 0, y: 0 };
    this.shake = 0;
  }

  // Put the camera exactly over the player (screenshots, and game start).
  snapCamera(world) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    this.camera.x = clamp(world.player.x - W / 2, 0, WORLD.width - W);
    this.camera.y = clamp(world.player.y - H / 2, 0, WORLD.height - H);
  }

  resize(w, h) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.light.width = w;
    this.light.height = h;
  }

  // ---- the world ----

  draw(world, screen, elapsed, selectedSlot) {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const p = world.player;
    // The camera follows the player, clamped so it never shows past the edge.
    const tx = clamp(p.x - W / 2, 0, WORLD.width - W);
    const ty = clamp(p.y - H / 2, 0, WORLD.height - H);
    this.camera.x = lerp(this.camera.x, tx, 0.12);
    this.camera.y = lerp(this.camera.y, ty, 0.12);
    const camX = this.camera.x + (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0);
    const camY = this.camera.y + (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0);
    this.shake = Math.max(0, this.shake - 0.6);

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    this.drawGround(ctx, world, camX, camY, W, H, elapsed);
    this.drawLake(ctx, world, camX, camY, elapsed);

    // Everything standing on the island, back to front by its feet.
    const drawables = [];
    for (const t of world.trees) if (t.hp > 0) drawables.push({ y: t.y, f: () => this.drawTree(ctx, t, camX, camY, elapsed) });
    for (const r of world.rocks) if (r.hp > 0) drawables.push({ y: r.y, f: () => this.drawRock(ctx, r, camX, camY) });
    for (const b of world.bushes) if (b.hp > 0) drawables.push({ y: b.y, f: () => this.drawBush(ctx, b, camX, camY, elapsed) });
    for (const m of world.mushrooms) if (m.hp > 0) drawables.push({ y: m.y, f: () => this.drawMushroom(ctx, m, camX, camY) });
    for (const s of world.structures) drawables.push({ y: s.y, f: () => this.drawStructure(ctx, s, camX, camY, elapsed) });
    for (const r of world.rabbits) drawables.push({ y: r.y, f: () => this.drawRabbit(ctx, r, camX, camY, elapsed) });
    for (const w of world.wolves) if (w.hp > 0) drawables.push({ y: w.y, f: () => this.drawWolf(ctx, w, camX, camY, elapsed) });
    drawables.push({ y: p.y, f: () => this.drawPlayer(ctx, world, camX, camY, elapsed) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.f();

    this.drawParticles(ctx, world, camX, camY);
    this.drawFloaters(ctx, world, camX, camY);
    if (world.gatherTarget) this.drawGatherBar(ctx, world, camX, camY);
    if (world.placeMode) this.drawPlaceGhost(ctx, world, camX, camY);
    ctx.restore();

    // Night falls over everything, then light is punched back in.
    this.drawNight(ctx, world, W, H);

    if (screen === SCREEN_PLAY || screen === SCREEN_OVER || screen === SCREEN_WIN) {
      this.drawHUD(ctx, world, W, H, selectedSlot);
    }
    if (screen === SCREEN_TITLE) this.drawTitle(ctx, world, W, H, elapsed);
    if (screen === SCREEN_OVER) this.drawEnd(ctx, world, W, H, false);
    if (screen === SCREEN_WIN) this.drawEnd(ctx, world, W, H, true);
    if (world.craftOpen && screen === SCREEN_PLAY) this.drawCraftPanel(ctx, world, W, H);
    if (world.messageT > 0 && screen === SCREEN_PLAY) this.drawMessage(ctx, world, W, H);
  }

  drawGround(ctx, world, camX, camY, W, H, elapsed) {
    const x0 = Math.max(0, Math.floor(camX / TILE));
    const y0 = Math.max(0, Math.floor(camY / TILE));
    const x1 = Math.min(Math.ceil(WORLD.width / TILE), Math.ceil((camX + W) / TILE));
    const y1 = Math.min(Math.ceil(WORLD.height / TILE), Math.ceil((camY + H) / TILE));
    for (let ty = y0; ty < y1; ty += 1) {
      for (let tx = x0; tx < x1; tx += 1) {
        const h = tileHash(tx, ty);
        const px = tx * TILE - camX;
        const py = ty * TILE - camY;
        const g = 122 + Math.floor(h * 26);
        ctx.fillStyle = `rgb(${74 + Math.floor(h * 14)}, ${g}, ${58 + Math.floor(h * 12)})`;
        ctx.fillRect(px, py, TILE + 1, TILE + 1);
        // A tuft of grass here and there.
        if (h > 0.86) {
          ctx.strokeStyle = 'rgba(46, 110, 52, 0.8)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          const gx = px + 12 + h * 24;
          const gy = py + 14 + (h * 37 % 20);
          ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 9);
          ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 8);
          ctx.moveTo(gx + 7, gy); ctx.lineTo(gx + 8, gy - 7);
          ctx.stroke();
        }
      }
    }
    // Flowers and pebbles, scattered at generation time.
    for (const f of world.flowers) {
      const px = f.x - camX;
      const py = f.y - camY;
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
      ctx.fillStyle = FLOWER_COLORS[f.c];
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff8d6';
      ctx.beginPath(); ctx.arc(px, py, 1.4, 0, Math.PI * 2); ctx.fill();
    }
    for (const pb of world.pebbles) {
      const px = pb.x - camX;
      const py = pb.y - camY;
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue;
      ctx.fillStyle = 'rgba(120, 118, 100, 0.55)';
      ctx.beginPath(); ctx.arc(px, py, pb.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawLake(ctx, world, camX, camY, elapsed) {
    const L = world.lake;
    const cx = L.x - camX;
    const cy = L.y - camY;
    // Sandy rim, then water with slow travelling highlights.
    ctx.fillStyle = '#d9c08a';
    ctx.beginPath(); ctx.ellipse(cx, cy, L.rx + 26, L.ry + 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f7fb5';
    ctx.beginPath(); ctx.ellipse(cx, cy, L.rx, L.ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5b9cc9';
    ctx.beginPath(); ctx.ellipse(cx - 30, cy - 18, L.rx * 0.82, L.ry * 0.78, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const yy = cy - L.ry * 0.5 + i * 44 + Math.sin(elapsed * 0.7 + i * 2) * 5;
      ctx.beginPath();
      ctx.ellipse(cx, yy, L.rx * (0.55 - i * 0.06), 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawTree(ctx, t, camX, camY, elapsed) {
    const x = t.x - camX;
    const y = t.y - camY;
    const sway = Math.sin(elapsed * 0.9 + t.sway) * 2.5;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, t.r + 4, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6b4a2b';
    ctx.fillRect(x - 4, y - 6, 8, 16);
    ctx.fillStyle = '#2e6b34';
    ctx.beginPath();
    ctx.moveTo(x + sway - t.r - 2, y - 4);
    ctx.lineTo(x + sway, y - 52);
    ctx.lineTo(x + sway + t.r + 2, y - 4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a7d3f';
    ctx.beginPath();
    ctx.moveTo(x + sway - t.r + 4, y - 18);
    ctx.lineTo(x + sway, y - 62);
    ctx.lineTo(x + sway + t.r - 4, y - 18);
    ctx.closePath(); ctx.fill();
    // Chopped trees show their remaining health.
    if (t.hp < t.maxHp) this.miniBar(ctx, x, y - 70, 34, t.hp / t.maxHp, '#ffd166');
  }

  drawRock(ctx, r, camX, camY) {
    const x = r.x - camX;
    const y = r.y - camY;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, r.r + 3, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b939e';
    ctx.beginPath();
    ctx.moveTo(x - r.r, y + 4); ctx.lineTo(x - r.r * 0.6, y - r.r * 0.9);
    ctx.lineTo(x + r.r * 0.5, y - r.r); ctx.lineTo(x + r.r, y + 2);
    ctx.lineTo(x + r.r * 0.6, y + 8); ctx.lineTo(x - r.r * 0.5, y + 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#aab2bd';
    ctx.beginPath();
    ctx.moveTo(x - r.r * 0.6, y - r.r * 0.9); ctx.lineTo(x + r.r * 0.5, y - r.r);
    ctx.lineTo(x + r.r * 0.2, y - r.r * 0.4); ctx.lineTo(x - r.r * 0.3, y - r.r * 0.3);
    ctx.closePath(); ctx.fill();
    if (r.hp < r.maxHp) this.miniBar(ctx, x, y - r.r - 12, 34, r.hp / r.maxHp, '#ffd166');
  }

  drawBush(ctx, b, camX, camY, elapsed) {
    const x = b.x - camX;
    const y = b.y - camY;
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath(); ctx.ellipse(x, y + 5, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f7d44';
    ctx.beginPath(); ctx.arc(x - 8, y - 4, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 8, y - 4, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 10, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e26d9c';
    const wob = Math.sin(elapsed * 2 + b.x) * 1;
    for (const [dx, dy] of [[-7, -8], [5, -12], [9, -4], [-1, -14]]) {
      ctx.beginPath(); ctx.arc(x + dx, y + dy + wob * 0.3, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawMushroom(ctx, m, camX, camY) {
    const x = m.x - camX;
    const y = m.y - camY;
    ctx.fillStyle = '#f2ead8';
    ctx.fillRect(x - 2, y - 6, 4, 8);
    ctx.fillStyle = '#e2574c';
    ctx.beginPath(); ctx.arc(x, y - 6, 7, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(x - 3, y - 9, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3, y - 8, 1.2, 0, Math.PI * 2); ctx.fill();
  }

  drawStructure(ctx, s, camX, camY, elapsed) {
    const x = s.x - camX;
    const y = s.y - camY;
    if (s.kind === 'shelter') {
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath(); ctx.ellipse(x, y + 8, 52, 10, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7a5a35';
      ctx.fillRect(x - 46, y - 26, 6, 34);
      ctx.fillRect(x + 40, y - 26, 6, 34);
      ctx.fillStyle = '#a9713f';
      ctx.beginPath();
      ctx.moveTo(x - 52, y - 22); ctx.lineTo(x, y - 52); ctx.lineTo(x + 52, y - 22);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c9a06a';
      ctx.beginPath();
      ctx.moveTo(x - 44, y - 24); ctx.lineTo(x, y - 46); ctx.lineTo(x + 44, y - 24);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d7d43';
      ctx.beginPath(); ctx.arc(x - 18, y - 34, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 14, y - 38, 10, 0, Math.PI * 2); ctx.fill();
      return;
    }
    // Campfire: stone ring, logs, and a flickering flame.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + 8, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b939e';
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 20, y + Math.sin(a) * 10, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - 12, y + 4); ctx.lineTo(x + 12, y - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 12, y + 4); ctx.lineTo(x - 12, y - 4); ctx.stroke();
    const fl = 1 + Math.sin(elapsed * 11 + x) * 0.18 + Math.sin(elapsed * 23) * 0.08;
    ctx.fillStyle = '#ff7b2f';
    ctx.beginPath();
    ctx.moveTo(x - 11, y); ctx.quadraticCurveTo(x - 9, y - 26 * fl, x, y - 34 * fl);
    ctx.quadraticCurveTo(x + 9, y - 26 * fl, x + 11, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(x - 6, y); ctx.quadraticCurveTo(x - 5, y - 14 * fl, x, y - 20 * fl);
    ctx.quadraticCurveTo(x + 5, y - 14 * fl, x + 6, y); ctx.closePath(); ctx.fill();
  }

  drawRabbit(ctx, r, camX, camY, elapsed) {
    const x = r.x - camX;
    const y = r.y - camY - Math.abs(Math.sin(elapsed * 10 + r.hop)) * 0 - r.hop * 6;
    ctx.fillStyle = '#d8cfc0';
    ctx.beginPath(); ctx.ellipse(x, y, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 9, y - 5, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9bda9';
    ctx.beginPath(); ctx.ellipse(x + 7, y - 14, 2.5, 6, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + 11, y - 14, 2.5, 6, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath(); ctx.arc(x + 11, y - 6, 1.4, 0, Math.PI * 2); ctx.fill();
  }

  drawWolf(ctx, w, camX, camY, elapsed) {
    const x = w.x - camX;
    const y = w.y - camY;
    const dir = Math.cos(w.face) >= 0 ? 1 : -1;
    const bob = Math.sin(elapsed * 9 + w.x) * 1.5;
    const flash = w.hurtT > 0;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(x, y + 8, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = flash ? '#c9c9c9' : '#5a5f6b';
    ctx.beginPath(); ctx.ellipse(x, y + bob * 0.4, 22, 11, 0, 0, Math.PI * 2); ctx.fill();
    // Head, ears, snout, tail.
    ctx.beginPath(); ctx.arc(x + dir * 20, y - 4 + bob * 0.4, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + dir * 14, y - 12); ctx.lineTo(x + dir * 18, y - 22); ctx.lineTo(x + dir * 22, y - 12);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#454a55';
    ctx.beginPath(); ctx.ellipse(x + dir * 30, y - 2, 7, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#454a55';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x - dir * 20, y - 2); ctx.quadraticCurveTo(x - dir * 30, y - 8, x - dir * 28, y + 2); ctx.stroke();
    // Eyes glow in the dark.
    ctx.fillStyle = '#ff5b4d';
    ctx.beginPath(); ctx.arc(x + dir * 22, y - 6, 2.2, 0, Math.PI * 2); ctx.fill();
    // Legs, mid-stride.
    ctx.strokeStyle = flash ? '#c9c9c9' : '#4a4f5a';
    ctx.lineWidth = 3.5;
    const stride = Math.sin(elapsed * 12 + w.y) * 5;
    ctx.beginPath(); ctx.moveTo(x - 12, y + 6); ctx.lineTo(x - 12 + stride, y + 13); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 12, y + 6); ctx.lineTo(x + 12 - stride, y + 13); ctx.stroke();
    if (w.hp < 70) this.miniBar(ctx, x, y - 28, 36, w.hp / 70, '#ff6b6b');
  }

  drawPlayer(ctx, world, camX, camY, elapsed) {
    const p = world.player;
    const x = p.x - camX;
    const y = p.y - camY;
    const walk = p.moving ? Math.sin(elapsed * 11) * 3 : 0;
    const hurt = p.hurtT > 0 && Math.floor(elapsed * 16) % 2 === 0;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(x, y + 14, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
    // Legs.
    ctx.strokeStyle = '#4a3b2c';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - 5, y + 4); ctx.lineTo(x - 5 + walk, y + 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 5, y + 4); ctx.lineTo(x + 5 - walk, y + 14); ctx.stroke();
    // Body: a green tunic.
    ctx.fillStyle = hurt ? '#d95f4b' : '#4d7a45';
    ctx.beginPath(); ctx.arc(x, y - 2, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = hurt ? '#d95f4b' : '#3c6336';
    ctx.fillRect(x - 13, y - 2, 26, 8);
    // Head and straw hat.
    ctx.fillStyle = '#e8b98a';
    ctx.beginPath(); ctx.arc(x, y - 18, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9b45b';
    ctx.beginPath(); ctx.ellipse(x, y - 24, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 25, 7, Math.PI, 0); ctx.fill();
    // Eyes look where the player faces.
    ctx.fillStyle = '#2b2b2b';
    const ex = Math.cos(p.face) * 2.5;
    const ey = Math.sin(p.face) * 2;
    ctx.beginPath(); ctx.arc(x - 3 + ex, y - 19 + ey, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 3 + ex, y - 19 + ey, 1.5, 0, Math.PI * 2); ctx.fill();
    // The hatchet, mid-swing.
    if (p.swing > 0) {
      const t = 1 - p.swing / PLAYER.swingCooldown;
      const a = p.face - 1.1 + t * 2.2;
      ctx.strokeStyle = '#8a6b45';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y - 2); ctx.lineTo(x + Math.cos(a) * 24, y - 2 + Math.sin(a) * 24); ctx.stroke();
      ctx.fillStyle = '#c7ccd4';
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 26, y - 2 + Math.sin(a) * 26, 6, 0, Math.PI * 2); ctx.fill();
    } else {
      const a = p.face;
      ctx.strokeStyle = '#8a6b45';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 10, y - 2 + Math.sin(a) * 10); ctx.lineTo(x + Math.cos(a) * 22, y - 2 + Math.sin(a) * 22); ctx.stroke();
    }
    // A lit torch in the other hand.
    if (p.torchT > 0) {
      const a = p.face + Math.PI * 0.7;
      ctx.strokeStyle = '#6b4a2b';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); ctx.lineTo(x + Math.cos(a) * 20, y - 6 + Math.sin(a) * 20); ctx.stroke();
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 20, y - 8 + Math.sin(a) * 20, 4 + Math.sin(elapsed * 13) * 1.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawParticles(ctx, world, camX, camY) {
    for (const pt of world.particles) {
      ctx.globalAlpha = clamp(pt.t * 2, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x - camX, pt.y - camY, pt.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFloaters(ctx, world, camX, camY) {
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of world.floaters) {
      ctx.globalAlpha = clamp(f.t, 0, 1);
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 3;
      const x = f.x - camX;
      const y = f.y - camY;
      ctx.strokeText(f.text, x, y);
      ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  drawGatherBar(ctx, world, camX, camY) {
    const g = world.gatherTarget;
    if (!g) return;
    const x = g.node.x - camX;
    const y = g.node.y - camY - 46;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(x - 26, y - 7, 52, 10, 5); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.roundRect(x - 24, y - 5, 48 * clamp(g.progress, 0, 1), 6, 3); ctx.fill();
  }

  drawPlaceGhost(ctx, world, camX, camY) {
    const x = world.mouseWorldX - camX;
    const y = world.mouseWorldY - camY;
    ctx.globalAlpha = 0.55;
    if (world.placeMode === 'campfire') {
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#a9713f';
      ctx.beginPath();
      ctx.moveTo(x - 46, y); ctx.lineTo(x, y - 44); ctx.lineTo(x + 46, y);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  miniBar(ctx, x, y, w, frac, color) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, 5, 2.5); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x - w / 2 + 1, y + 1, (w - 2) * clamp(frac, 0, 1), 3, 1.5); ctx.fill();
  }

  // ---- night and light ----

  drawNight(ctx, world, W, H) {
    const dark = 1 - world.daylight;
    if (dark <= 0.02) return;
    const lc = this.light.getContext('2d');
    lc.clearRect(0, 0, W, H);
    lc.globalCompositeOperation = 'source-over';
    lc.fillStyle = `rgba(8, 12, 34, ${0.78 * dark})`;
    lc.fillRect(0, 0, W, H);
    lc.globalCompositeOperation = 'destination-out';
    const punch = (wx, wy, r) => {
      const x = wx - this.camera.x;
      const y = wy - this.camera.y;
      const grad = lc.createRadialGradient(x, y, 8, x, y, r);
      grad.addColorStop(0, 'rgba(0,0,0,0.98)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.75)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = grad;
      lc.beginPath(); lc.arc(x, y, r, 0, Math.PI * 2); lc.fill();
    };
    const p = world.player;
    punch(p.x, p.y, p.torchT > 0 ? LIGHT.torch : LIGHT.player);
    for (const s of world.structures) {
      if (s.kind === 'campfire' && s.lit) punch(s.x, s.y, LIGHT.campfire);
    }
    ctx.drawImage(this.light, 0, 0);
    // The moon, high in the dark, clear of the clock panel.
    if (world.isNight) {
      ctx.fillStyle = 'rgba(240, 240, 214, 0.9)';
      ctx.beginPath(); ctx.arc(W - 330, 84, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(200, 200, 180, 0.7)';
      ctx.beginPath(); ctx.arc(W - 338, 78, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(W - 322, 92, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---- HUD ----

  bar(ctx, x, y, w, h, frac, fill, label) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), h - 4, (h - 4) / 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 10, y + h / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.ceil(frac * 100)}`, x + w - 10, y + h / 2 + 0.5);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  drawHUD(ctx, world, W, H, selectedSlot) {
    const p = world.player;
    ctx.save();
    // Top-left: health and hunger.
    this.bar(ctx, 16, 16, 220, 22, p.hp / PLAYER.maxHp, '#d94f3d', 'HEALTH');
    this.bar(ctx, 16, 44, 220, 22, p.hunger / PLAYER.maxHunger, '#e8912d', 'HUNGER');
    if (p.hunger <= 25) {
      ctx.fillStyle = Math.floor(performance.now() / 400) % 2 === 0 ? '#ff6b6b' : '#ffb347';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('Hungry — eat something! (1-9)', 16, 84);
    }
    // Top-right: day and clock.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(W - 216, 16, 200, 50, 10); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Day ${world.day} of ${WIN_DAYS}`, W - 28, 36);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = world.isNight ? '#aab4ff' : '#ffd166';
    ctx.fillText(`${world.isNight ? 'Night' : world.isDusk ? 'Dusk' : 'Day'}  ${world.clockLabel}`, W - 28, 57);
    // A little sun/moon dial.
    const cx = W - 196;
    const cy = 41;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.stroke();
    const a = -Math.PI / 2 + world.time * Math.PI * 2;
    ctx.fillStyle = world.isNight ? '#dfe3ff' : '#ffd166';
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 15, cy + Math.sin(a) * 15, 5, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    // Bottom: the inventory hotbar.
    const slotW = 62;
    const slotH = 56;
    const totalW = SLOTS.length * slotW + (SLOTS.length - 1) * 6;
    const x0 = (W - totalW) / 2;
    const y0 = H - slotH - 14;
    ctx.font = 'bold 12px system-ui, sans-serif';
    for (let i = 0; i < SLOTS.length; i += 1) {
      const s = SLOTS[i];
      const x = x0 + i * (slotW + 6);
      const count = world.inv[s.key] ?? 0;
      const selected = i === selectedSlot;
      ctx.fillStyle = selected ? 'rgba(255, 209, 102, 0.92)' : 'rgba(0,0,0,0.55)';
      ctx.beginPath(); ctx.roundRect(x, y0, slotW, slotH, 8); ctx.fill();
      if (count <= 0) ctx.globalAlpha = 0.45;
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(x + slotW / 2, y0 + 20, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(s.name, x + slotW / 2, y0 + 42);
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`${count}`, x + slotW / 2, y0 + 14);
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillText(`${i + 1}`, x + 8, y0 + 12);
    }
    // Bottom-left: what to do.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.roundRect(16, H - 44, 300, 30, 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WASD move · click gather / fight · C craft · E eat', 26, H - 25);
    // Wolves nearby? Warn the player.
    const near = world.wolves.filter((w) => w.hp > 0 && Math.hypot(w.x - p.x, w.y - p.y) < 420);
    if (near.length > 0) {
      ctx.fillStyle = '#ff5b4d';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`⚠ ${near.length} ${near.length === 1 ? 'wolf' : 'wolves'} closing in!`, W / 2, 96);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  drawMessage(ctx, world, W, H) {
    ctx.save();
    ctx.globalAlpha = clamp(world.messageT, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    const w = ctx.measureText(world.message).width + 36;
    ctx.font = 'bold 15px system-ui, sans-serif';
    const mw = ctx.measureText(world.message).width + 36;
    ctx.beginPath(); ctx.roundRect((W - mw) / 2, 108, mw, 32, 8); ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'center';
    ctx.fillText(world.message, W / 2, 129);
    ctx.restore();
  }

  drawCraftPanel(ctx, world, W, H) {
    const pw = 400;
    const ph = 66 + RECIPES.length * 52;
    const x = W - pw - 16;
    const y = 84;
    ctx.save();
    ctx.fillStyle = 'rgba(12, 16, 12, 0.92)';
    ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 12); ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Crafting — click a recipe or press Enter', x + 16, y + 28);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#cfd6c2';
    ctx.fillText('Fire recipes need a lit campfire nearby.', x + 16, y + 48);
    RECIPES.forEach((r, i) => {
      const ry = y + 58 + i * 52;
      const ok = world.canAfford(r);
      const sel = i === world.selectedRecipe;
      ctx.fillStyle = sel ? 'rgba(255, 209, 102, 0.25)' : 'rgba(255,255,255,0.05)';
      ctx.beginPath(); ctx.roundRect(x + 8, ry, pw - 16, 46, 8); ctx.fill();
      if (sel) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = ok ? '#fff' : '#8a8a8a';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(r.name, x + 20, ry + 18);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = ok ? '#cfd6c2' : '#777';
      ctx.fillText(r.desc, x + 20, ry + 36);
      const cost = Object.entries(r.cost).map(([k, n]) => `${n} ${k}`).join(' + ');
      ctx.fillStyle = ok ? '#ffd166' : '#8a6b6b';
      ctx.textAlign = 'right';
      ctx.fillText(cost, x + pw - 20, ry + 18);
      ctx.textAlign = 'left';
    });
    ctx.restore();
  }

  drawTitle(ctx, world, W, H, elapsed) {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 8, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 84px Georgia, serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillText('EMBERFALL', W / 2, H / 2 - 118);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = '24px Georgia, serif';
    ctx.fillText('Survive the wilds. Three days. One small fire.', W / 2, H / 2 - 74);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = '#e8e4d2';
    const lines = [
      'Gather wood, stone and food from the island — hold the mouse on a tree, a rock, a berry bush.',
      'Craft a campfire and a shelter (C), cook what you gather, and eat before hunger bites (1–9).',
      'When night falls the wolves come out. Firelight keeps them back; your hatchet does the rest.',
      'Survive all three days to win. Mind the lake — you cannot swim.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 18 + i * 28));
    const pulse = 0.65 + Math.sin(elapsed * 3) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Click or press Enter to begin', W / 2, H / 2 + 128);
    ctx.globalAlpha = 1;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('WASD / arrows move · mouse gather & fight · C craft · E eat · M sound · P pause', W / 2, H - 26);
    ctx.restore();
  }

  drawEnd(ctx, world, W, H, won) {
    ctx.save();
    ctx.fillStyle = won ? 'rgba(20, 40, 16, 0.72)' : 'rgba(30, 8, 8, 0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = won ? '#9be15d' : '#ff6b6b';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText(won ? 'YOU SURVIVED' : 'THE WILDS CLAIM YOU', W / 2, H / 2 - 60);
    ctx.fillStyle = '#fff';
    ctx.font = '20px system-ui, sans-serif';
    const lines = won
      ? [`Three dawns, three nights — and you are still here.`, `Days survived: ${WIN_DAYS} · Wolves driven off: ${world.kills} · Gathered: ${world.gathered} · Crafted: ${world.crafted}`]
      : [`You lasted ${world.day - 1} ${world.day - 1 === 1 ? 'day' : 'days'} and ${world.kills} ${world.kills === 1 ? 'wolf' : 'wolves'} fell to your hatchet.`, `Gathered: ${world.gathered} · Crafted: ${world.crafted} — the island keeps your campfire burning.`];
    lines.forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 8 + i * 30));
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Press R to try again', W / 2, H / 2 + 66);
    ctx.restore();
  }
}
