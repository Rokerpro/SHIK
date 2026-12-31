// Built-in scenes, written by hand (with Claude Code) so they work without an API key.
import { LAPTOP } from "./laptop.js";
import { ENGINE, ENGINE_MOTION } from "./engine.js";
import { HEART, HEART_MOTION } from "./heart.js";
import { DRONE, DRONE_MOTION } from "./drone.js";
import { BICYCLE, BICYCLE_MOTION } from "./bicycle.js";

// Models Claude built with SHIK's own prompts, then fact-checked: { data, detail }, like a saved model, and
// optionally `explode`, how far apart it opens. Loaded when opened.
export const READY = {
  "steam-engine": () => import("./ready/steam-engine.json"),
  "pendulum-clock": () => import("./ready/pendulum-clock.json"),
  "wind-turbine": () => import("./ready/wind-turbine.json"),
  "moon-phases": () => import("./ready/moon-phases.json"),
};

export const SCENES = { laptop: LAPTOP, engine: ENGINE, heart: HEART, drone: DRONE, bicycle: BICYCLE };
export const MOTION = { engine: ENGINE_MOTION, heart: HEART_MOTION, drone: DRONE_MOTION, bicycle: BICYCLE_MOTION }; // the ones that can run
