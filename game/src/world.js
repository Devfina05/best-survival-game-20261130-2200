// Emberfall — the world: a seeded island of forest, rock, lake and meadow,
// and the rules that run on it (gather, craft, hunger, wolves, day and night).
import {
  DAY_LENGTH, EVENT_CRAFT, EVENT_DAY, EVENT_GATHER, EVENT_HURT, EVENT_NIGHT,
  EVENT_NONE, EVENT_OVER, EVENT_WIN, EVENT_WOLF_DOWN, FOOD, GATHER, LIGHT,
  MEAT, PLAYER, RABBIT, RECIPES, STEP, WIN_DAYS, WOLF, WORLD,
} from './config.js';
import { angleTo, clamp, dist, makeRng, range, rangeInt } from './random.js';

// What the world holds. Trees, rocks and bushes are gatherable; mushrooms
// regrow; rabbits flee and can be hunted; wolves hunt you after dark.
export class World {
  constructor(seed = 1) {
    this.seed = seed;
    this.reset();
  }

  reset() {
    const rng = makeRng(this.seed);
    this.time = 0.06; // just after dawn on day one
    this.day = 1;
    this.nightSpawned = false;
    this.elapsed = 0;
    this.events = EVENT_NONE;
    this.message = '';
    this.messageT = 0;
    this.player = {
      x: WORLD.width / 2, y: WORLD.height / 2 + 120,
      vx: 0, vy: 0, face: -Math.PI / 2, moving: false,
      hp: PLAYER.maxHp, hunger: 82, swing: 0, swingT: 0, hurtT: 0,
      torchT: 0, shelterT: 0,
    };
    this.inv = { wood: 0, stone: 0, berry: 2, mushroom: 0, cooked: 0, stew: 0, bandage: 0, meat: 0, torch: 0 };
    this.structures = []; // {kind:'campfire'|'shelter', x, y, lit, fuel}
    this.trees = [];
    this.rocks = [];
    this.bushes = [];
    this.mushrooms = [];
    this.rabbits = [];
    this.wolves = [];
    this.particles = [];
    this.floaters = []; // {x, y, text, t, color}
    this.gatherTarget = null; // the node being worked, with progress 0..1
    this.placeMode = null; // 'campfire' | 'shelter' while placing
    this.craftOpen = false;
    this.selectedRecipe = 0;
    this.kills = 0;
    this.gathered = 0;
    this.crafted = 0;
    this.over = false;
    this.won = false;
    this.winT = 0;

    // The lake: one wide ellipse of water in the north-west, with a sandy rim.
    this.lake = { x: 430, y: 380, rx: 330, ry: 230 };
    // Forest clusters: trees grow in groves, not evenly spread.
    const groves = [];
    for (let i = 0; i < 9; i += 1) {
      groves.push({ x: range(rng, 200, WORLD.width - 200), y: range(rng, 200, WORLD.height - 200), r: range(rng, 130, 260) });
    }
    const clearOfLake = (x, y, pad) => {
      const dx = (x - this.lake.x) / (this.lake.rx + pad);
      const dy = (y - this.lake.y) / (this.lake.ry + pad);
      return dx * dx + dy * dy > 1;
    };
    const farFromSpawn = (x, y) => dist(x, y, this.player.x, this.player.y) > 130;
    for (let i = 0; i < 150; i += 1) {
      const g = groves[i % groves.length];
      const x = g.x + range(rng, -g.r, g.r);
      const y = g.y + range(rng, -g.r * 0.7, g.r * 0.7);
      if (x < 70 || x > WORLD.width - 70 || y < 70 || y > WORLD.height - 70) continue;
      if (!clearOfLake(x, y, 60) || !farFromSpawn(x, y)) continue;
      this.trees.push({ x, y, r: range(rng, 15, 20), hp: GATHER.tree.hp, maxHp: GATHER.tree.hp, sway: rng() * Math.PI * 2, kind: 'tree' });
    }
    for (let i = 0; i < 46; i += 1) {
      const x = range(rng, 90, WORLD.width - 90);
      const y = range(rng, 90, WORLD.height - 90);
      if (!clearOfLake(x, y, 40) || !farFromSpawn(x, y)) continue;
      this.rocks.push({ x, y, r: range(rng, 16, 24), hp: GATHER.rock.hp, maxHp: GATHER.rock.hp, kind: 'rock' });
    }
    // A starter cluster near camp, so the first campfire is always in reach.
    for (const [dx, dy] of [[210, 150], [-190, 210], [250, -130], [-230, -160]]) {
      const x = this.player.x + dx;
      const y = this.player.y + dy;
      if (!clearOfLake(x, y, 40)) continue;
      this.rocks.push({ x, y, r: 19, hp: GATHER.rock.hp, maxHp: GATHER.rock.hp, kind: 'rock' });
    }
    for (let i = 0; i < 34; i += 1) {
      const x = range(rng, 90, WORLD.width - 90);
      const y = range(rng, 90, WORLD.height - 90);
      if (!clearOfLake(x, y, 40) || !farFromSpawn(x, y)) continue;
      this.bushes.push({ x, y, r: 16, hp: GATHER.bush.hp, maxHp: GATHER.bush.hp, regrow: 0, kind: 'bush' });
    }
    for (let i = 0; i < 26; i += 1) {
      const x = range(rng, 90, WORLD.width - 90);
      const y = range(rng, 90, WORLD.height - 90);
      if (!clearOfLake(x, y, 30) || !farFromSpawn(x, y)) continue;
      this.mushrooms.push({ x, y, r: 9, hp: GATHER.mushroom.hp, maxHp: GATHER.mushroom.hp, regrow: 0, kind: 'mushroom' });
    }
    for (let i = 0; i < 7; i += 1) {
      const x = range(rng, 200, WORLD.width - 200);
      const y = range(rng, 200, WORLD.height - 200);
      if (!clearOfLake(x, y, 60)) continue;
      this.rabbits.push({ x, y, hp: RABBIT.hp, face: rng() * Math.PI * 2, hop: 0, hopT: range(rng, 0, 1) });
    }
    // A few decorative flower patches and stones for the eye.
    this.flowers = [];
    for (let i = 0; i < 90; i += 1) {
      this.flowers.push({ x: range(rng, 60, WORLD.width - 60), y: range(rng, 60, WORLD.height - 60), c: rangeInt(rng, 0, 3) });
    }
    this.pebbles = [];
    for (let i = 0; i < 120; i += 1) {
      this.pebbles.push({ x: range(rng, 60, WORLD.width - 60), y: range(rng, 60, WORLD.height - 60), r: range(rng, 2, 5) });
    }
  }

  // ---- queries the renderer and the HUD use ----

  get isNight() {
    // Night runs from dusk (0.55) to the day's end; the new day starts at dawn.
    return this.time >= 0.55;
  }

  get isDusk() {
    return this.time >= 0.45 && this.time < 0.55;
  }

  get daylight() {
    // 1 at noon, 0 in the deep night; smooth at dawn and dusk.
    const t = this.time;
    if (t < 0.04) return 0.12 + (t / 0.04) * 0.5;
    if (t < 0.12) return 0.62 + ((t - 0.04) / 0.08) * 0.38;
    if (t < 0.45) return 1;
    if (t < 0.55) return 1 - ((t - 0.45) / 0.1) * 0.9;
    if (t < 0.92) return 0.1;
    return 0.1 + ((t - 0.92) / 0.08) * 0.5;
  }

  get clockLabel() {
    const h = Math.floor(this.time * 24);
    const m = Math.floor((this.time * 24 - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  inLake(x, y, pad = 0) {
    const dx = (x - this.lake.x) / (this.lake.rx + pad);
    const dy = (y - this.lake.y) / (this.lake.ry + pad);
    return dx * dx + dy * dy <= 1;
  }

  nearFire(x, y, rangePx = LIGHT.campfire) {
    for (const s of this.structures) {
      if (s.kind === 'campfire' && s.lit && dist(x, y, s.x, s.y) < rangePx) return s;
    }
    return null;
  }

  underShelter(x, y) {
    for (const s of this.structures) {
      if (s.kind === 'shelter' && dist(x, y, s.x, s.y) < 70) return s;
    }
    return null;
  }

  canAfford(recipe) {
    for (const [item, n] of Object.entries(recipe.cost)) {
      if ((this.inv[item] ?? 0) < n) return false;
    }
    if (recipe.needsFire && !this.nearFire(this.player.x, this.player.y, 170)) return false;
    return true;
  }

  // ---- actions ----

  say(text) {
    this.message = text;
    this.messageT = 3.2;
  }

  floater(x, y, text, color = '#fff') {
    this.floaters.push({ x, y, text, t: 1.4, color });
  }

  burst(x, y, color, n = 10, speed = 90) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, t: 0.5 + Math.random() * 0.4, color, r: 2 + Math.random() * 3 });
    }
  }

  craft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe || !this.canAfford(recipe)) return false;
    for (const [item, n] of Object.entries(recipe.cost)) this.inv[item] -= n;
    if (recipeId === 'campfire' || recipeId === 'shelter') {
      this.placeMode = recipeId;
      this.say(recipeId === 'campfire' ? 'Click the ground to place your campfire' : 'Click the ground to raise your shelter');
    } else if (recipeId === 'torch') {
      this.inv.torch += 1;
      this.player.torchT = LIGHT.torchBurn;
      this.say('Torch lit — it burns for 90 seconds');
    } else {
      this.inv[recipeId] += 1;
      this.say(`Crafted ${recipe.name}`);
    }
    this.crafted += 1;
    this.events |= EVENT_CRAFT;
    return true;
  }

  eat(item) {
    const food = FOOD[item] ?? (item === 'meat' ? MEAT : null);
    if (!food || (this.inv[item] ?? 0) <= 0) return false;
    this.inv[item] -= 1;
    const p = this.player;
    p.hunger = clamp(p.hunger + food.hunger, 0, PLAYER.maxHunger);
    p.hp = clamp(p.hp + food.hp, 0, PLAYER.maxHp);
    this.floater(p.x, p.y - 30, `+${food.hunger} hunger`, '#9be15d');
    this.events |= EVENT_GATHER;
    return true;
  }

  placeStructure(kind, x, y) {
    if (this.inLake(x, y, 30)) { this.say('Too wet to build here'); return false; }
    if (dist(x, y, this.player.x, this.player.y) > 220) { this.say('Too far — build closer to you'); return false; }
    const s = { kind, x, y, lit: kind === 'campfire', fuel: 9999 };
    this.structures.push(s);
    this.burst(x, y, kind === 'campfire' ? '#ffb347' : '#c9a06a', 16, 70);
    this.say(kind === 'campfire' ? 'Campfire lit — wolves will keep away' : 'Shelter raised — rest here to heal');
    this.placeMode = null;
    this.events |= EVENT_CRAFT;
    return true;
  }

  // ---- the simulation ----

  step(dt, input) {
    if (this.over || this.won) {
      this.winT += dt;
      return this.events;
    }
    this.events = EVENT_NONE;
    this.elapsed += dt;
    const p = this.player;

    // The clock: a day passes in DAY_LENGTH seconds.
    const wasNight = this.isNight;
    this.time += dt / DAY_LENGTH;
    if (this.time >= 1) {
      this.time -= 1;
      this.day += 1;
      this.nightSpawned = false;
      this.events |= EVENT_DAY;
      // Dawn sends the night's wolves back to the treeline.
      if (this.wolves.length > 0) {
        this.wolves = [];
        this.say('Dawn breaks — the wolves melt back into the forest');
      } else {
        this.say(`Day ${this.day} — ${WIN_DAYS - this.day + 1} more to survive`);
      }
      if (this.day > WIN_DAYS) {
        this.won = true;
        this.events |= EVENT_WIN;
        return this.events;
      }
    }
    if (!wasNight && this.isNight) this.events |= EVENT_NIGHT;

    // Wolves prowl once the dark sets in.
    if (this.isNight && !this.nightSpawned) {
      this.nightSpawned = true;
      const n = WOLF.perNight(this.day);
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const d = 620 + Math.random() * 260;
        this.wolves.push({
          x: clamp(p.x + Math.cos(a) * d, 80, WORLD.width - 80),
          y: clamp(p.y + Math.sin(a) * d, 80, WORLD.height - 80),
          hp: WOLF.hp, face: 0, bite: 0, hurtT: 0, howl: 0,
        });
      }
      this.say(`Night ${this.day} — something howls in the dark`);
    }

    // Movement: WASD / arrows, blocked by water and solid trunks.
    let mx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let my = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; }
    p.moving = len > 0;
    if (p.moving) p.face = Math.atan2(my, mx);
    const nx = p.x + mx * PLAYER.speed * dt;
    const ny = p.y + my * PLAYER.speed * dt;
    if (!this.inLake(nx, p.y, 6) && !this.hitsSolid(nx, p.y, PLAYER.radius)) p.x = nx;
    if (!this.inLake(p.x, ny, 6) && !this.hitsSolid(p.x, ny, PLAYER.radius)) p.y = ny;
    p.x = clamp(p.x, 40, WORLD.width - 40);
    p.y = clamp(p.y, 40, WORLD.height - 40);
    p.swing = Math.max(0, p.swing - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.torchT = Math.max(0, p.torchT - dt);

    // The mouse: hold to work a node, click to swing at a beast.
    const wx = input.mouseWorldX;
    const wy = input.mouseWorldY;
    if (input.mouseDown && (!this.craftOpen || this.placeMode)) {
      if (this.placeMode) {
        this.placeStructure(this.placeMode, wx, wy);
      } else {
        this.workAt(wx, wy, dt);
        this.swingAt(wx, wy);
      }
    } else {
      this.gatherTarget = null;
    }

    // Hunger drains; starving hurts; a full belly by a fire heals.
    p.hunger = clamp(p.hunger - PLAYER.hungerDrain * dt, 0, PLAYER.maxHunger);
    if (p.hunger <= 0) {
      p.hp -= PLAYER.starveDrain * dt;
      if (Math.random() < dt * 0.5) this.floater(p.x, p.y - 30, 'Starving!', '#ff6b6b');
    } else if (this.nearFire(p.x, p.y, 130) || this.underShelter(p.x, p.y)) {
      p.hp = clamp(p.hp + PLAYER.campfireHeal * dt, 0, PLAYER.maxHp);
    }
    if (p.hp <= 0) {
      p.hp = 0;
      this.over = true;
      this.events |= EVENT_OVER;
      return this.events;
    }

    // Bushes and mushrooms grow back.
    for (const b of [...this.bushes, ...this.mushrooms]) {
      if (b.hp <= 0) {
        b.regrow -= dt;
        if (b.regrow <= 0) b.hp = b.maxHp;
      }
    }
    // Campfire smoke and embers.
    for (const s of this.structures) {
      if (s.kind === 'campfire' && s.lit && Math.random() < dt * 14) {
        this.particles.push({ x: s.x + (Math.random() - 0.5) * 14, y: s.y - 8, vx: (Math.random() - 0.5) * 12, vy: -46 - Math.random() * 30, t: 0.7 + Math.random() * 0.5, color: Math.random() < 0.5 ? '#ffb347' : '#ff7b2f', r: 2 + Math.random() * 2.5 });
      }
    }
    // Rabbits hop away from anything close.
    for (const r of this.rabbits) {
      r.hopT -= dt;
      const d = dist(r.x, r.y, p.x, p.y);
      if (d < RABBIT.fleeRange) {
        const a = angleTo(p.x, p.y, r.x, r.y);
        r.face = a;
        r.x += Math.cos(a) * RABBIT.speed * dt;
        r.y += Math.sin(a) * RABBIT.speed * dt;
        r.hop = Math.abs(Math.sin(this.elapsed * 14));
      } else if (r.hopT <= 0) {
        r.hopT = range(Math.random, 1, 3);
        r.face = Math.random() * Math.PI * 2;
      } else {
        r.x += Math.cos(r.face) * 26 * dt;
        r.y += Math.sin(r.face) * 26 * dt;
      }
      r.x = clamp(r.x, 60, WORLD.width - 60);
      r.y = clamp(r.y, 60, WORLD.height - 60);
      if (this.inLake(r.x, r.y, 10)) { r.x -= Math.cos(r.face) * 60 * dt; r.y -= Math.sin(r.face) * 60 * dt; }
    }
    // Wolves: circle in the dark, charge the player, shy from firelight.
    // They also keep their distance from each other, so they attack as a
    // loose pack rather than one stacked bite.
    for (let i = 0; i < this.wolves.length; i += 1) {
      const w = this.wolves[i];
      for (let j = i + 1; j < this.wolves.length; j += 1) {
        const o = this.wolves[j];
        const d = dist(w.x, w.y, o.x, o.y);
        if (d > 0.01 && d < 56) {
          const a = angleTo(o.x, o.y, w.x, w.y);
          const push = (56 - d) / 2;
          w.x += Math.cos(a) * push;
          w.y += Math.sin(a) * push;
          o.x -= Math.cos(a) * push;
          o.y -= Math.sin(a) * push;
        }
      }
    }
    for (const w of this.wolves) {
      w.bite = Math.max(0, w.bite - dt);
      w.hurtT = Math.max(0, w.hurtT - dt);
      if (w.hp <= 0) continue;
      const d = dist(w.x, w.y, p.x, p.y);
      const fire = this.nearFire(w.x, w.y, WOLF.fireAvoid);
      const torch = p.torchT > 0 && d < 170;
      let speed = WOLF.speed;
      let tx = p.x;
      let ty = p.y;
      // After a bite the wolf backs off to circle again, so the pack's
      // bites land one at a time instead of all at once.
      w.retreat = Math.max(0, (w.retreat ?? 0) - dt);
      if (w.retreat > 0) {
        const a = angleTo(p.x, p.y, w.x, w.y);
        w.x = clamp(w.x + Math.cos(a) * speed * 0.8 * dt, 40, WORLD.width - 40);
        w.y = clamp(w.y + Math.sin(a) * speed * 0.8 * dt, 40, WORLD.height - 40);
        w.face = angleTo(w.x, w.y, p.x, p.y);
        continue;
      }
      if (fire) {
        // Keep out of the glow: back off to its edge.
        const a = angleTo(fire.x, fire.y, w.x, w.y);
        tx = fire.x + Math.cos(a) * (WOLF.fireAvoid + 30);
        ty = fire.y + Math.sin(a) * (WOLF.fireAvoid + 30);
        speed = WOLF.speed * 0.9;
      } else if (torch) {
        const a = angleTo(p.x, p.y, w.x, w.y);
        tx = p.x + Math.cos(a) * 190;
        ty = p.y + Math.sin(a) * 190;
        speed = WOLF.speed * 0.8;
      }
      const a = angleTo(w.x, w.y, tx, ty);
      w.face = a;
      const stepLen = speed * dt;
      const nd = dist(w.x + Math.cos(a) * stepLen, w.y + Math.sin(a) * stepLen, p.x, p.y);
      if (!fire && !torch && d < WOLF.radius + PLAYER.radius + 6) {
        // In biting range: snap at the player, then back off to circle.
        if (w.bite <= 0) {
          w.bite = WOLF.biteCooldown;
          w.retreat = 1.6;
          p.hp = clamp(p.hp - WOLF.damage, 0, PLAYER.maxHp);
          p.hurtT = 0.5;
          this.floater(p.x, p.y - 30, `-${WOLF.damage}`, '#ff6b6b');
          this.burst(p.x, p.y, '#ff6b6b', 8, 70);
          this.events |= EVENT_HURT;
          if (p.hp <= 0) {
            this.over = true;
            this.events |= EVENT_OVER;
            return this.events;
          }
        }
      } else if (nd < d || fire || torch) {
        w.x = clamp(w.x + Math.cos(a) * stepLen, 40, WORLD.width - 40);
        w.y = clamp(w.y + Math.sin(a) * stepLen, 40, WORLD.height - 40);
      }
      if (this.inLake(w.x, w.y, 6)) { w.x -= Math.cos(a) * stepLen * 2; w.y -= Math.sin(a) * stepLen * 2; }
    }
    this.wolves = this.wolves.filter((w) => w.hp > 0 || w.hurtT > 0);
    // Dead wolves fade; the kill is already counted on the swing.

    // Particles and floating text age out.
    for (const pt of this.particles) {
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 40 * dt;
      pt.t -= dt;
    }
    this.particles = this.particles.filter((pt) => pt.t > 0);
    for (const f of this.floaters) { f.y -= 26 * dt; f.t -= dt; }
    this.floaters = this.floaters.filter((f) => f.t > 0);
    this.messageT = Math.max(0, this.messageT - dt);
    return this.events;
  }

  hitsSolid(x, y, r) {
    for (const t of this.trees) {
      if (t.hp > 0 && dist(x, y, t.x, t.y) < t.r * 0.6 + r * 0.5) return true;
    }
    for (const rk of this.rocks) {
      if (rk.hp > 0 && dist(x, y, rk.x, rk.y) < rk.r * 0.8 + r * 0.5) return true;
    }
    return false;
  }

  // Work a gatherable node under the cursor: hold the mouse to fill its bar.
  workAt(wx, wy, dt) {
    const p = this.player;
    const nodes = [...this.trees, ...this.rocks, ...this.bushes, ...this.mushrooms];
    let best = null;
    let bestD = 120;
    for (const n of nodes) {
      if (n.hp <= 0) continue;
      const d = dist(wx, wy, n.x, n.y);
      if (d < bestD && dist(p.x, p.y, n.x, n.y) < 150) { best = n; bestD = d; }
    }
    if (!best) { this.gatherTarget = null; return; }
    if (this.gatherTarget?.node !== best) this.gatherTarget = { node: best, progress: 0 };
    const spec = GATHER[best.kind];
    this.gatherTarget.progress += dt / spec.takes;
    p.face = angleTo(p.x, p.y, best.x, best.y);
    if (Math.random() < dt * 8) this.burst(best.x, best.y - 8, best.kind === 'tree' ? '#8a6b45' : best.kind === 'rock' ? '#9aa3ad' : '#e26d9c', 2, 40);
    if (this.gatherTarget.progress >= 1) {
      best.hp -= 1;
      for (const [item, n] of Object.entries(spec.yields)) {
        this.inv[item] = (this.inv[item] ?? 0) + n;
        this.floater(best.x, best.y - 24, `+${n} ${item}`, '#ffd166');
      }
      this.gathered += 1;
      this.events |= EVENT_GATHER;
      if (best.hp <= 0) {
        if (best.kind === 'bush' || best.kind === 'mushroom') best.regrow = spec.regrow;
        this.burst(best.x, best.y, '#c9a06a', 12, 80);
      }
      this.gatherTarget = null;
    }
  }

  // Swing the hatchet at whatever beast is under the cursor.
  swingAt(wx, wy) {
    const p = this.player;
    if (p.swing > 0) return;
    const d = dist(p.x, p.y, wx, wy);
    if (d > PLAYER.swingRange + 30) return;
    p.swing = PLAYER.swingCooldown;
    p.swingT = 0.22;
    p.face = angleTo(p.x, p.y, wx, wy);
    let hitAny = false;
    for (const w of this.wolves) {
      if (w.hp <= 0) continue;
      if (dist(wx, wy, w.x, w.y) < 44 || dist(p.x, p.y, w.x, w.y) < PLAYER.swingRange) {
        w.hp -= PLAYER.axeDamage;
        w.hurtT = 0.4;
        const a = angleTo(p.x, p.y, w.x, w.y);
        w.x += Math.cos(a) * 26;
        w.y += Math.sin(a) * 26;
        this.burst(w.x, w.y, '#ff6b6b', 10, 90);
        hitAny = true;
        if (w.hp <= 0) {
          this.kills += 1;
          this.inv.meat = (this.inv.meat ?? 0) + 1;
          this.floater(w.x, w.y - 26, '+1 meat', '#ffd166');
          this.events |= EVENT_WOLF_DOWN;
        }
      }
    }
    for (const r of this.rabbits) {
      if (dist(wx, wy, r.x, r.y) < 36 || dist(p.x, p.y, r.x, r.y) < PLAYER.swingRange * 0.8) {
        r.hp -= PLAYER.axeDamage;
        if (r.hp <= 0) {
          this.inv.meat = (this.inv.meat ?? 0) + 1;
          this.floater(r.x, r.y - 20, '+1 meat', '#ffd166');
          this.burst(r.x, r.y, '#fff', 10, 80);
          this.rabbits = this.rabbits.filter((x) => x !== r);
        }
        hitAny = true;
      }
    }
    if (hitAny) this.events |= EVENT_HURT;
  }
}
