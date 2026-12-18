// Realistic (option B) models for built-in scenes: scene key -> { part id -> builder }.
// Parts without a builder fall back to their simple shape with realistic lighting.
import { ENGINE_REAL } from "./engine.js";

export const REALISTIC = { engine: ENGINE_REAL };
