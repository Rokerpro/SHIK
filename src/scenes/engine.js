import { part } from "./parts.js";

// Inline 4-cylinder petrol engine. Pistons 1 & 4 are up while 2 & 3 are down, like a real crank.
const X = [-16.5, -5.5, 5.5, 16.5];
const PISTON_Y = [6, 0, 0, 6];
const UP = [1, -1, -1, 1];
const THROW = 3; // crank pin offset from the crankshaft's axis
const ROD = 14.5; // crank pin to piston pin
const ROD_MID = 7; // crank pin to the rod part's center
const ORD = ["1", "2", "3", "4"];

const pistons = X.map((x, i) =>
  part(`piston-${i + 1}`, `Piston ${ORD[i]}`, "Slides up and down inside its cylinder. The burning fuel above it shoves it down. That push is where the engine's power comes from.", "cylinder", [8, 7], [x, PISTON_Y[i], 0], [0, 16, 0], "#d1d5db"),
);
const rods = X.map((x, i) =>
  part(`rod-${i + 1}`, `Connecting rod ${ORD[i]}`, "Links the piston to the crankshaft, turning the piston's straight up-and-down motion into rotation, like your leg on a bicycle pedal.", "box", [2, 13, 2], [x, PISTON_Y[i] - 10, 0], [0, 6, 0], "#9ca3af"),
);
const pins = X.map((x, i) =>
  part(`crank-pin-${i + 1}`, `Crank pin ${ORD[i]}`, "The off-centre part of the crankshaft that the connecting rod grips. Because it sits to one side, the rod's push swings it around in a circle.", "cylinder", [5, 3], [x, -14 + UP[i] * THROW, 0], [0, -16, 0], "#6b7280", { rotation: [0, 0, 90] }),
);
const plugs = X.map((x, i) =>
  part(`plug-${i + 1}`, `Spark plug ${ORD[i]}`, "Makes a tiny lightning bolt at exactly the right moment to ignite the fuel-air mix in its cylinder.", "cylinder", [1.6, 9], [x, 24, 0], [0, 48, 6], "#e5e7eb"),
);

export const ENGINE = {
  title: "How a car engine works",
  summary: "A petrol engine turns thousands of small, controlled explosions per minute into the spinning motion that drives the wheels.",
  parts: [
    part("block", "Engine block", "The heavy metal body with four round holes (cylinders) bored through it. Everything else bolts onto it. Coolant flows through channels inside it.", "box", [50, 30, 25], [0, 0, 0], [0, 0, 0], "#6b7280", { opacity: 0.3 }),
    ...pistons,
    ...rods,
    part("crankshaft", "Crankshaft", "A long zig-zag shaft at the bottom. The four connecting rods push on it in turn, spinning it. Its rotation finally goes to the gearbox and wheels.", "cylinder", [4, 56], [0, -14, 0], [0, -16, 0], "#4b5563", { rotation: [0, 0, 90] }),
    ...pins,
    part("flywheel", "Flywheel", "A heavy disc on the end of the crankshaft. Its momentum smooths out the separate pushes from each cylinder so the engine spins evenly.", "cylinder", [28, 3], [-27.5, -14, 0], [-18, -16, 0], "#1f2937", { rotation: [0, 0, 90] }),
    part("oil-pan", "Oil pan", "The tray under the engine that holds the oil. A pump sends the oil to every moving part so metal never grinds on metal.", "box", [46, 8, 22], [0, -19, 0], [0, -34, 0], "#374151"),
    part("head", "Cylinder head", "Caps the top of the cylinders. It holds the valves, the spark plugs and the camshaft, and it contains the small chambers where the fuel actually burns.", "box", [50, 10, 25], [0, 20, 0], [0, 28, 0], "#9ca3af", { opacity: 0.45 }),
    part("camshaft", "Camshaft", "A shaft with egg-shaped bumps (cams). As it turns, the bumps push the valves open at just the right moments to let air in and exhaust out.", "cylinder", [3, 48], [0, 22, -5], [0, 40, -4], "#78716c", { rotation: [0, 0, 90] }),
    ...plugs,
    part("valve-cover", "Valve cover", "A lid over the top of the engine that keeps oil in and dirt out.", "box", [48, 5, 22], [0, 27.5, 0], [0, 60, 0], "#b91c1c"),
    part("timing-belt", "Timing belt", "Connects the crankshaft to the camshaft so the valves stay perfectly in step with the pistons. If it snaps, the engine stops.", "box", [2, 42, 8], [26, 4, 0], [18, 0, 0], "#111827"),
    part("intake", "Intake manifold", "Pipes that share incoming air (mixed with fuel) between the four cylinders.", "box", [40, 6, 6], [0, 18, -15.5], [0, 10, -22], "#a8a29e"),
    part("exhaust", "Exhaust manifold", "Collects the hot burned gases from each cylinder and sends them to the exhaust pipe.", "box", [40, 6, 6], [0, 18, 15.5], [0, 10, 22], "#9a3412"),
  ],
  tour: [
    { title: "The big picture", text: "An engine is an air pump that burns fuel. Air and fuel go in, a spark ignites them, and the explosion pushes a piston. Slide the explode slider to see the layers: head on top, block in the middle, crankshaft and oil at the bottom.", focus: [] },
    { title: "Cylinders and pistons", text: "The block has four cylinders, each with a piston that slides up and down. Two are up while the other two are down, so the engine stays balanced.", focus: ["block", "piston-1", "piston-2", "piston-3", "piston-4"] },
    { title: "Suck, squeeze, bang, blow", text: "Each cylinder repeats four strokes. The piston goes down to suck in air and fuel, comes up to squeeze it, the spark plug fires (bang!) to drive it down, and it comes up again to blow out the exhaust.", focus: ["piston-1", "plug-1", "intake", "exhaust"] },
    { title: "From up-down to round-and-round", text: "Connecting rods turn each piston's push into a twist on the crankshaft. The flywheel keeps it spinning smoothly between pushes. In Simple mode, press Run to watch it turn.", focus: ["rod-1", "rod-2", "rod-3", "rod-4", "crank-pin-1", "crank-pin-2", "crank-pin-3", "crank-pin-4", "crankshaft", "flywheel"] },
    { title: "Perfect timing", text: "The camshaft opens the valves, and the timing belt ties it to the crankshaft so the valves and pistons never get out of step. The camshaft turns once for every two turns of the crank.", focus: ["camshaft", "timing-belt", "crankshaft", "head"] },
    { title: "Breathing in and out", text: "The intake manifold feeds fresh air to all four cylinders; the exhaust manifold carries the burned gas away.", focus: ["intake", "exhaust"] },
    { title: "Spark", text: "Each spark plug fires once every two crank turns, in the order 1-3-4-2 to keep the shaking even.", focus: ["plug-1", "plug-2", "plug-3", "plug-4"] },
    { title: "Keeping it alive", text: "Oil from the oil pan coats every moving part, and the valve cover keeps it in. Without oil an engine would destroy itself in minutes.", focus: ["oil-pan", "valve-cover"] },
  ],
};

// Where each moving part is when the crank has turned by `a` radians: `at` is the offset from its resting
// position, `turn` the extra rotation, both along the scene's x, y, z.
const cylinderMotion = (i) => {
  const pin = (a) => [UP[i] * THROW * Math.cos(a), UP[i] * THROW * Math.sin(a)]; // y, z from the shaft's axis
  const tilt = (a) => Math.asin(-pin(a)[1] / ROD);
  return {
    [`crank-pin-${i + 1}`]: (a) => ({ at: [0, pin(a)[0] - UP[i] * THROW, pin(a)[1]] }),
    [`rod-${i + 1}`]: (a) => ({
      at: [0, pin(a)[0] + ROD_MID * Math.cos(tilt(a)) - UP[i] * THROW - ROD_MID, pin(a)[1] + ROD_MID * Math.sin(tilt(a))],
      turn: [tilt(a), 0, 0],
    }),
    [`piston-${i + 1}`]: (a) => ({ at: [0, pin(a)[0] + ROD * Math.cos(tilt(a)) - UP[i] * THROW - ROD, 0] }),
  };
};
export const ENGINE_MOTION = {
  ...Object.assign({}, ...X.map((_, i) => cylinderMotion(i))),
  crankshaft: (a) => ({ turn: [a, 0, 0] }),
  flywheel: (a) => ({ turn: [a, 0, 0] }),
  camshaft: (a) => ({ turn: [a / 2, 0, 0] }), // one turn for every two of the crank
};
