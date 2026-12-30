import { part } from "./parts.js";

// Diagram colors, as in textbooks: blue = oxygen-poor blood (right side), red = oxygen-rich (left side).
// The viewer faces the patient, so the heart's RIGHT side is on screen LEFT (negative x).
const BLUE = "#4263eb";
const DARK_BLUE = "#364fc7";
const RED = "#e03131";
const DARK_RED = "#c92a2a";

export const HEART = {
  title: "How the human heart works",
  summary: "Your heart is two pumps side by side. The right pump sends tired blood to the lungs; the left pump sends fresh, oxygen-rich blood to the whole body. It beats about 100,000 times a day.",
  parts: [
    part("right-atrium", "Right atrium", "The upper-right chamber. It collects oxygen-poor blood returning from the body and squeezes it down into the right ventricle.", "sphere", [5], [-3, 2.5, 0.5], [-4, 4, 1], BLUE, { opacity: 0.6 }),
    part("right-ventricle", "Right ventricle", "The lower-right chamber. It pumps blood a short distance, up into the lungs, so its wall is fairly thin.", "cone", [6, 7.5], [-1.9, -2.6, 1], [-4, -3, 2], DARK_BLUE, { opacity: 0.6, rotation: [180, 0, 0] }),
    part("left-atrium", "Left atrium", "The upper-left chamber. It receives fresh, oxygen-rich blood coming back from the lungs.", "sphere", [5], [3, 2.5, -1.5], [4, 4, -1], RED, { opacity: 0.6 }),
    part("left-ventricle", "Left ventricle", "The strongest chamber. Its thick muscle wall pumps blood out to your entire body, from your brain to your toes.", "cone", [6.8, 8.5], [1.9, -3, -0.5], [4, -3, -1], DARK_RED, { opacity: 0.6, rotation: [180, 0, 0] }),
    part("septum", "Septum", "The muscular wall down the middle. It keeps oxygen-poor and oxygen-rich blood from mixing.", "box", [0.6, 9, 5], [0, -1.5, 0.3], [0, 0, 0], "#a61e4d"),
    part("tricuspid-valve", "Tricuspid valve", "A one-way door between the right atrium and right ventricle. Its three flaps snap shut so blood can't flow backwards. That snap is part of the 'lub' sound.", "torus", [2.6, 0.5], [-2.3, 0.4, 0.8], [-4, 0.5, 1.5], "#f8f9fa", { rotation: [90, 0, 0] }),
    part("mitral-valve", "Mitral valve", "The one-way door between the left atrium and left ventricle. It has two flaps.", "torus", [2.6, 0.5], [2.3, 0.4, -0.8], [4, 0.5, -1], "#f8f9fa", { rotation: [90, 0, 0] }),
    part("superior-vena-cava", "Superior vena cava", "The big vein bringing oxygen-poor blood back from your head and arms.", "cylinder", [2, 6], [-4.5, 6.5, 0], [-7, 6, 0], DARK_BLUE),
    part("inferior-vena-cava", "Inferior vena cava", "The big vein bringing oxygen-poor blood back from your legs and belly.", "cylinder", [2.2, 5], [-4.5, -1.5, -2.5], [-7, -4, -1], DARK_BLUE),
    part("pulmonary-trunk", "Pulmonary trunk", "The artery leaving the right ventricle. It carries oxygen-poor blood toward the lungs.", "cylinder", [2.2, 5], [-1, 5, 1.8], [-1, 6, 3], BLUE, { rotation: [0, 0, 15] }),
    part("pulmonary-arteries", "Pulmonary arteries", "The trunk splits left and right, one branch to each lung, where the blood drops off carbon dioxide and picks up oxygen.", "cylinder", [1.4, 10], [-1.3, 7.3, 1.8], [-1, 9, 4], BLUE, { rotation: [0, 0, 90] }),
    part("pulmonary-veins", "Pulmonary veins", "Bring fresh oxygen-rich blood back from the lungs into the left atrium.", "cylinder", [1.2, 5], [6, 3, -1.5], [8, 2, -1], RED, { rotation: [0, 0, 90] }),
    part("ascending-aorta", "Ascending aorta", "The body's largest artery begins here, rising out of the left ventricle.", "cylinder", [2.4, 5.5], [0.8, 5, -0.5], [1, 7, -1], RED),
    part("aortic-arch", "Aortic arch", "The aorta curves over the top like a cane handle. Arteries to the head and arms branch off here.", "cylinder", [2.4, 6], [-1.1, 8.3, -1.4], [0, 9, -2], RED, { rotation: [0, 0, 90] }),
    part("descending-aorta", "Descending aorta", "The aorta then runs down behind the heart, carrying blood to the chest, belly and legs.", "cylinder", [2.2, 11], [-3.6, 3.2, -2.5], [-1, 6, -4], RED),
    part("sa-node", "SA node (natural pacemaker)", "A tiny patch of special cells that fires an electrical pulse about once a second. Each pulse spreads through the muscle and makes the heart beat.", "sphere", [0.9], [-4.6, 4.3, 1.5], [-5, 5, 2], "#fcc419"),
  ],
  tour: [
    { title: "Two pumps in one", text: "The heart has four chambers: two atria on top that receive blood, and two ventricles below that pump it out. Blue marks oxygen-poor blood and red marks oxygen-rich blood. The heart's right side is on your left, as if you were facing the person.", focus: [] },
    { title: "Blood comes home", text: "Used blood from the body arrives through two big veins, the venae cavae, and fills the right atrium.", focus: ["superior-vena-cava", "inferior-vena-cava", "right-atrium"] },
    { title: "To the lungs", text: "The right atrium squeezes blood through the tricuspid valve into the right ventricle, which pumps it up the pulmonary trunk to the lungs to pick up oxygen.", focus: ["right-atrium", "tricuspid-valve", "right-ventricle", "pulmonary-trunk", "pulmonary-arteries"] },
    { title: "Fresh blood returns", text: "Oxygen-rich blood comes back from the lungs through the pulmonary veins into the left atrium, then through the mitral valve into the left ventricle.", focus: ["pulmonary-veins", "left-atrium", "mitral-valve", "left-ventricle"] },
    { title: "Out to the body", text: "The powerful left ventricle pushes blood up the aorta, over the arch, and down to every part of your body. Then the whole loop starts again.", focus: ["left-ventricle", "ascending-aorta", "aortic-arch", "descending-aorta"] },
    { title: "No mixing", text: "The septum keeps the two sides apart, so blood that already has oxygen never mixes with blood that needs it.", focus: ["septum"] },
    { title: "Lub-dub", text: "The valves are one-way doors. The 'lub' of a heartbeat is the tricuspid and mitral valves snapping shut, and the 'dub' is the valves at the exits closing a moment later.", focus: ["tricuspid-valve", "mitral-valve"] },
    { title: "The spark of every beat", text: "The SA node is the heart's built-in pacemaker. It fires an electrical pulse that makes the atria squeeze first and then the ventricles, about 60–100 times a minute. Press Run to watch it, slowed down.", focus: ["sa-node", "right-atrium", "left-atrium", "right-ventricle", "left-ventricle"] },
  ],
};

// One heartbeat every half turn of `a`: how strongly each step is happening, from 0 (rest) to 1.
const during = (p, from, to) => (p > from && p < to ? Math.sin((Math.PI * (p - from)) / (to - from)) ** 2 : 0);
export function beat(a) {
  const p = (a / Math.PI) % 1;
  return { spark: during(p, 0, 0.2), atria: during(p, 0.1, 0.4), ventricles: during(p, 0.35, 0.65), arteries: during(p, 0.4, 0.8) };
}

// How each part changes size; same form as ENGINE_MOTION, with `scale` along the part's own x, y, z.
const atrium = (a) => ({ scale: Array(3).fill(1 - 0.16 * beat(a).atria) });
const ventricle = (a) => ({ scale: [1 - 0.16 * beat(a).ventricles, 1 - 0.08 * beat(a).ventricles, 1 - 0.16 * beat(a).ventricles] });
const valve = (a) => ({ scale: [1 - 0.5 * beat(a).ventricles, 1 - 0.5 * beat(a).ventricles, 1] }); // shuts while the ventricles squeeze
const artery = (a) => ({ scale: [1 + 0.14 * beat(a).arteries, 1, 1 + 0.14 * beat(a).arteries] }); // bulges as the blood arrives
export const HEART_MOTION = {
  "sa-node": (a) => ({ scale: Array(3).fill(1 + 0.8 * beat(a).spark) }),
  "right-atrium": atrium,
  "left-atrium": atrium,
  "right-ventricle": ventricle,
  "left-ventricle": ventricle,
  "tricuspid-valve": valve,
  "mitral-valve": valve,
  "pulmonary-trunk": artery,
  "pulmonary-arteries": artery,
  "ascending-aorta": artery,
  "aortic-arch": artery,
  "descending-aorta": artery,
};
