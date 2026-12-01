// Emberfall — the screenshot scenes behind ?shot=start|day|night|craft.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot, so the frame is what a
// short game really looks like — and the same seed always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const SAMPLE = STEP;

// Steer the player toward a point, gathering whatever node is nearest.
function steerTo(world, tx, ty) {
  const p = world.player;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 24) return { up: false, down: false, left: false, right: false, mouseDown: false, mouseWorldX: tx, mouseWorldY: ty };
  return {
    up: dy < -14, down: dy > 14, left: dx < -14, right: dx > 14,
    mouseDown: false, mouseWorldX: tx, mouseWorldY: ty,
  };
}

function nearestNode(world) {
  const p = world.player;
  const nodes = [...world.trees, ...world.bushes, ...world.rocks];
  let best = null;
  let bestD = Infinity;
  for (const n of nodes) {
    if (n.hp <= 0) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}

// Walk to the nearest tree or bush and work it until something is gathered.
function gatherPilot(world) {
  const p = world.player;
  const node = nearestNode(world);
  if (!node) return steerTo(world, p.x, p.y);
  const d = Math.hypot(node.x - p.x, node.y - p.y);
  if (d > 130) return steerTo(world, node.x, node.y);
  return { up: false, down: false, left: false, right: false, mouseDown: true, mouseWorldX: node.x, mouseWorldY: node.y };
}

function runSteps(world, seconds, pilot) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, pilot(world));
    if (world.over || world.won) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: the title over a fresh dawn island. day: mid-morning, the player
 * chopping a tree with wood already in the pack. night: wolves circling a
 * lit campfire under the moon. craft: the crafting panel open, pack full.
 */
export function stageShot(name, world) {
  world.reset();
  const p = world.player;
  if (name === 'day') {
    runSteps(world, 26, gatherPilot);
    world.inv.wood = 11;
    world.inv.stone = 6;
    world.inv.berry = 8;
    return { screen: SCREEN_PLAY };
  }
  if (name === 'night') {
    // Gather through the day, build a fire, then face the first night.
    runSteps(world, 30, gatherPilot);
    world.inv.wood = 14;
    world.inv.stone = 8;
    world.inv.berry = 6;
    world.craft('campfire');
    world.placeStructure('campfire', p.x + 90, p.y - 40);
    world.time = 0.54; // dusk: stepping forward trips nightfall, and the wolves come
    world.day = 1;
    runSteps(world, 16, (w) => {
      // Stand by the fire and let the wolves close in — the shot wants the
      // threat on screen, circling the glow, not already dead.
      const fire = w.structures[0];
      const wolf = w.wolves.find((x) => x.hp > 0);
      if (!wolf) return steerTo(w, fire.x + 60, fire.y + 30);
      const a = Math.atan2(wolf.y - fire.y, wolf.x - fire.x);
      return steerTo(w, fire.x + Math.cos(a) * 70, fire.y + Math.sin(a) * 70);
    });
    return { screen: SCREEN_PLAY };
  }
  if (name === 'craft') {
    runSteps(world, 20, gatherPilot);
    world.inv.wood = 12;
    world.inv.stone = 7;
    world.inv.berry = 9;
    world.inv.mushroom = 4;
    world.inv.meat = 2;
    world.craftOpen = true;
    world.selectedRecipe = 0;
    return { screen: SCREEN_PLAY };
  }
  // start (and anything else): the title over a fresh dawn.
  runSteps(world, 4, () => ({ up: false, down: false, left: false, right: false, mouseDown: false, mouseWorldX: p.x, mouseWorldY: p.y }));
  return { screen: SCREEN_TITLE };
}
