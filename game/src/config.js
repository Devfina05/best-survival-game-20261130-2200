// Emberfall — configuration. Every number that tunes the game lives here,
// so the balance (a day's length, hunger's drain, a wolf's bite) is one edit.
export const WORLD = { width: 2600, height: 1800 };
export const VIEW = { width: 1280, height: 800 };
export const TILE = 52;

// A full day lasts this long in real seconds; dawn is 0, dusk 0.5, midnight 0.75.
export const DAY_LENGTH = 150;
export const WIN_DAYS = 3;

// The player walks this fast (px/s) and swings the hatchet this often.
export const PLAYER = {
  radius: 16,
  speed: 185,
  maxHp: 100,
  maxHunger: 100,
  // Hunger drains this much per second; starving drains health this fast.
  hungerDrain: 0.55,
  starveDrain: 2.2,
  // Standing near a lit campfire while fed heals this much per second.
  campfireHeal: 3.0,
  swingCooldown: 0.38,
  swingRange: 78,
  swingArc: 1.25,
  axeDamage: 34,
};

// What one chop / pick / mine gives, and how long the work takes.
export const GATHER = {
  tree: { takes: 1.6, yields: { wood: 3 }, hp: 3 },
  rock: { takes: 2.0, yields: { stone: 3 }, hp: 4 },
  bush: { takes: 0.9, yields: { berry: 4 }, hp: 2, regrow: 45 },
  mushroom: { takes: 0.7, yields: { mushroom: 2 }, hp: 1, regrow: 60 },
};

// Crafting recipes: cost in inventory, and what they make.
export const RECIPES = [
  { id: 'campfire', name: 'Campfire', cost: { wood: 4, stone: 2 }, desc: 'Light + warmth. Wolves keep their distance. Cook food here.' },
  { id: 'torch', name: 'Torch', cost: { wood: 2, berry: 1 }, desc: 'Carried light for the night. Burns 90 seconds.' },
  { id: 'shelter', name: 'Lean-to Shelter', cost: { wood: 8, stone: 4 }, desc: 'A roof of branches. Restores health while you stand under it.' },
  { id: 'cooked', name: 'Roast Berries', cost: { berry: 3 }, needsFire: true, desc: 'Roasted at a campfire. Restores 35 hunger.' },
  { id: 'stew', name: 'Mushroom Stew', cost: { mushroom: 2, berry: 1 }, needsFire: true, desc: 'A warm stew. Restores 50 hunger and 10 health.' },
  { id: 'bandage', name: 'Moss Bandage', cost: { mushroom: 1, wood: 1 }, desc: 'Restores 25 health right away.' },
];

// Food values: how much hunger (and health) each edible restores.
export const FOOD = {
  berry: { hunger: 12, hp: 0 },
  mushroom: { hunger: 16, hp: -4 },
  cooked: { hunger: 35, hp: 4 },
  stew: { hunger: 50, hp: 10 },
  bandage: { hunger: 0, hp: 25 },
};

// Wolves: how fast they run, how hard they bite, when they appear.
export const WOLF = {
  radius: 15,
  speed: 140,
  hp: 70,
  damage: 9,
  biteCooldown: 1.3,
  // Wolves will not step inside a lit campfire's glow.
  fireAvoid: 170,
  // How many prowl on each night (night 1, 2, 3, ...).
  perNight: (night) => Math.min(2 + night, 6),
};

// Rabbits: harmless, quick, and worth a meal when caught.
export const RABBIT = {
  radius: 10,
  speed: 165,
  hp: 20,
  fleeRange: 130,
  yields: { meat: 1 },
};
export const MEAT = { hunger: 30, hp: 2 };

// The campfire's light radius and how long a torch burns.
export const LIGHT = { campfire: 260, torch: 190, player: 90, torchBurn: 90 };

// Fixed-step simulation: the world advances in these slices.
export const STEP = 1 / 60;

// Event flags the world hands back from step().
export const EVENT_NONE = 0;
export const EVENT_DAY = 1 << 0;
export const EVENT_NIGHT = 1 << 1;
export const EVENT_OVER = 1 << 2;
export const EVENT_WIN = 1 << 3;
export const EVENT_GATHER = 1 << 4;
export const EVENT_CRAFT = 1 << 5;
export const EVENT_HURT = 1 << 6;
export const EVENT_WOLF_DOWN = 1 << 7;
