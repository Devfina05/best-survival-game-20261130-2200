// Emberfall — boot and the game loop: screens, the clock, input wiring,
// and the ?shot= scenes the screenshots are taken from.
import { EVENT_CRAFT, EVENT_DAY, EVENT_GATHER, EVENT_HURT, EVENT_NIGHT, EVENT_OVER, EVENT_WIN, EVENT_WOLF_DOWN, RECIPES, STEP } from './config.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { World } from './world.js';
import { Renderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const input = new Input(canvas);
const audio = new AudioEngine();
const renderer = new Renderer(canvas);
const world = new World(20261130);

let screen = SCREEN_TITLE;
let paused = false;
let elapsed = 0;
let acc = 0;
let last = performance.now();
let selectedSlot = 0;
let shotMode = false;

// Hotbar slots in order: the number keys 1-9 pick one, E eats from it.
const SLOT_KEYS = ['wood', 'stone', 'berry', 'mushroom', 'meat', 'cooked', 'stew', 'bandage', 'torch'];

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);
resize();

// A ?shot= URL stages a scene from the real rules and flags it ready.
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) {
  shotMode = true;
  const staged = stageShot(shotName, world);
  screen = staged.screen;
  renderer.snapCamera(world);
  requestAnimationFrame(() => {
    renderer.draw(world, screen, elapsed, selectedSlot);
    window.__shotReady = true;
  });
}

function sayStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function startGame() {
  audio.ensure();
  world.reset();
  screen = SCREEN_PLAY;
  paused = false;
  selectedSlot = 0;
  renderer.snapCamera(world);
  sayStatus('Emberfall: survive three days. Gather wood, stone and food; craft a campfire before night.');
}

function eatSelected() {
  const key = SLOT_KEYS[selectedSlot];
  if (world.eat(key)) audio.eat();
  else world.say('Nothing to eat in that slot');
}

// The crafting panel lives on the right; a click inside a row picks it.
function recipeAt(mx, my) {
  const pw = 400;
  const ph = 66 + RECIPES.length * 52;
  const x = canvas.width - pw - 16;
  const y = 84;
  if (mx < x || mx > x + pw || my < y || my > y + ph) return null;
  const row = Math.floor((my - (y + 58)) / 52);
  if (row < 0 || row >= RECIPES.length) return null;
  return RECIPES[row];
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!shotMode) elapsed += dt;

  // Global keys, whatever the screen.
  if (input.wasPressed('KeyM')) {
    audio.ensure();
    world.say(audio.toggleMute() ? 'Sound off' : 'Sound on');
  }
  if (input.wasPressed('KeyP') && screen === SCREEN_PLAY) {
    paused = !paused;
    world.say(paused ? 'Paused — P to resume' : 'Back to the wilds');
  }
  if (input.wasPressed('KeyR') && (screen === SCREEN_OVER || screen === SCREEN_WIN)) startGame();

  if (screen === SCREEN_TITLE) {
    if (input.mouseDown || input.wasPressed('Enter') || input.wasPressed('Space')) startGame();
  } else if (screen === SCREEN_PLAY && !paused) {
    for (let i = 0; i < 9; i += 1) {
      if (input.wasPressed(`Digit${i + 1}`)) {
        selectedSlot = i;
        audio.click();
      }
    }
    if (input.wasPressed('KeyE')) eatSelected();
    if (input.wasPressed('KeyC')) {
      world.craftOpen = !world.craftOpen;
      audio.click();
      if (world.craftOpen) world.selectedRecipe = 0;
    }
    if (world.craftOpen) {
      if (input.wasPressed('ArrowUp') || input.wasPressed('KeyW')) {
        world.selectedRecipe = (world.selectedRecipe + RECIPES.length - 1) % RECIPES.length;
        audio.click();
      }
      if (input.wasPressed('ArrowDown') || input.wasPressed('KeyS')) {
        world.selectedRecipe = (world.selectedRecipe + 1) % RECIPES.length;
        audio.click();
      }
      if (input.wasPressed('Enter') || input.wasPressed('Space')) {
        const recipe = RECIPES[world.selectedRecipe];
        if (recipe && world.craft(recipe.id)) audio.craft();
      }
      if (input.mouseDown) {
        const recipe = recipeAt(input.mouseX, input.mouseY);
        if (recipe && world.craft(recipe.id)) audio.craft();
      }
    }
    if (input.wasPressed('Escape')) {
      world.craftOpen = false;
      world.placeMode = null;
    }

    // The mouse aims in world coordinates, through the camera.
    input.mouseWorldX = renderer.camera.x + input.mouseX;
    input.mouseWorldY = renderer.camera.y + input.mouseY;
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const events = world.step(STEP, input);
      if (events & EVENT_GATHER) audio.pickup();
      if (events & EVENT_CRAFT) audio.craft();
      if (events & EVENT_HURT) { audio.hit(); renderer.shake = 7; }
      if (events & EVENT_WOLF_DOWN) { audio.hit(); world.say('Wolf driven off — +1 meat'); }
      if (events & EVENT_DAY) audio.dawn();
      if (events & EVENT_NIGHT) { audio.night(); audio.growl(); }
      if (events & EVENT_WIN) { screen = SCREEN_WIN; audio.win(); sayStatus('You survived all three days.'); }
      if (events & EVENT_OVER) { screen = SCREEN_OVER; audio.lose(); sayStatus('The wilds claim you. Press R to try again.'); }
      if (world.over) screen = SCREEN_OVER;
      if (world.won) screen = SCREEN_WIN;
    }
  }

  if (!shotMode) renderer.draw(world, screen, elapsed, selectedSlot);
  input.endFrame();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
