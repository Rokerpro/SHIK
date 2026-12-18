// Realistic (option B) models for built-in scenes: scene key -> { part id -> builder }.
// Parts without a builder fall back to their simple shape with realistic lighting.
import { ENGINE_REAL } from "./engine.js";
import { LAPTOP_REAL } from "./laptop.js";
import { HEART_REAL } from "./heart.js";
import { DRONE_REAL } from "./drone.js";
import { BICYCLE_REAL } from "./bicycle.js";

export const REALISTIC = { engine: ENGINE_REAL, laptop: LAPTOP_REAL, heart: HEART_REAL, drone: DRONE_REAL, bicycle: BICYCLE_REAL };
