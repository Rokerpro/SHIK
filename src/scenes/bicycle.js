import { part, tube } from "./parts.js";

// Side view in the x-y plane, front wheel at +x. The drivetrain is on the +z (right) side.
const REAR = [-52, 34];
const FRONT = [52, 34];
const BB = [-8, 28]; // bottom bracket: where the cranks turn
const SEAT_TOP = [-20, 82];
const SEAT_JOIN = [-18, 76]; // where top tube and seat stays meet the seat tube
const HEAD_TOP = [38, 80];
const HEAD_BOTTOM = [42, 64];
const STEM_TOP = [36, 90];
const FRAME = "#0d9488";
const PEDAL = [0, 13];
const RING = 10; // chainring radius
const COG = 5; // rear sprocket radius
const TOP = [[REAR[0], REAR[1] + COG], [BB[0], BB[1] + RING]]; // the chain's two straight runs, in its direction of travel
const BOTTOM = [[BB[0], BB[1] - RING], [REAR[0], REAR[1] - COG]];

// Where the master link is after the chain has moved `d` cm: along the top, around the chainring, back, around the sprocket.
function onChain(d) {
  const run = ([a, b]) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [length, (s) => [a[0] + ((b[0] - a[0]) * s) / length, a[1] + ((b[1] - a[1]) * s) / length]];
  };
  const around = ([x, y], r, side) => [Math.PI * r, (s) => [x + side * r * Math.sin(s / r), y + side * r * Math.cos(s / r)]];
  const path = [run(TOP), around(BB, RING, 1), run(BOTTOM), around(REAR, COG, -1)];
  d %= path.reduce((sum, [length]) => sum + length, 0);
  for (const [length, at] of path) {
    if (d <= length) return at(d);
    d -= length;
  }
  return TOP[0]; // rounding at the very end of the loop
}
const LINK_START = 22; // halfway along the top run

const TIRE_TXT = "Rubber filled with air. It grips the road and soaks up small bumps.";

const wheel = (side, [x, y], sign) => [
  part(`${side}-tire`, `${side === "rear" ? "Rear" : "Front"} tire`, TIRE_TXT, "torus", [68, 3.5], [x, y, 0], [sign * 30, 0, -20], "#1f2937"),
  part(`${side}-rim`, `${side === "rear" ? "Rear" : "Front"} rim`, "The metal hoop the tire sits on. On rim-brake bikes, the brake pads squeeze its sides.", "torus", [62, 1.5], [x, y, 0], [sign * 30, 0, 0], "#9ca3af"),
  part(`${side}-spokes`, `${side === "rear" ? "Rear" : "Front"} spokes`, "Thin steel wires pulled tight between the hub and the rim. The wheel actually hangs from the spokes above the hub, like a bridge on cables.", "cylinder", [60, 0.3], [x, y, 0], [sign * 30, 0, 10], "#d1d5db", { opacity: 0.3, rotation: [90, 0, 0] }),
];

export const BICYCLE = {
  title: "How a bicycle works",
  summary: "A bicycle turns the push of your legs into forward motion with almost no waste. It's one of the most efficient machines ever invented.",
  parts: [
    ...wheel("rear", REAR, -1),
    ...wheel("front", FRONT, 1),
    tube("seat-tube", "Seat tube", "Runs from the pedals up to the saddle. It's part of the frame's main triangle.", BB, SEAT_TOP, 0, 3.5, [0, 0, 0], FRAME),
    tube("top-tube", "Top tube", "The top of the main triangle, connecting the seat to the steering.", SEAT_JOIN, HEAD_TOP, 0, 3, [0, 0, 0], FRAME),
    tube("down-tube", "Down tube", "The thickest tube. It takes the biggest forces, from your pedaling and from the front wheel hitting bumps.", BB, HEAD_BOTTOM, 0, 4, [0, 0, 0], FRAME),
    tube("head-tube", "Head tube", "A short tube with bearings inside, which lets the fork and handlebars turn.", HEAD_BOTTOM, HEAD_TOP, 0, 4.5, [0, 0, 0], FRAME),
    tube("chainstays", "Chainstays", "Connect the pedals to the rear wheel, forming the bottom of the rear triangle.", REAR, BB, 0, 2, [0, 0, 0], FRAME),
    tube("seatstays", "Seat stays", "Connect the rear wheel to the top of the seat tube, closing the rear triangle.", REAR, SEAT_JOIN, 0, 1.8, [0, 0, 0], FRAME),
    tube("fork", "Fork", "Holds the front wheel and turns with the handlebars. Its slight forward curve makes the bike steer itself straight.", HEAD_BOTTOM, FRONT, 0, 2.8, [20, -10, 0], "#64748b"),
    tube("stem", "Stem", "Clamps the handlebars to the fork's steering tube.", HEAD_TOP, STEM_TOP, 0, 2.5, [8, 18, 0], "#334155"),
    part("handlebar", "Handlebar", "You steer by turning it. Its width gives you leverage, and it holds the brake levers.", "cylinder", [2.5, 50], [...STEM_TOP, 0], [8, 26, 0], "#334155", { rotation: [90, 0, 0] }),
    tube("seat-post", "Seat post", "Slides into the seat tube so you can set the saddle to your height.", SEAT_TOP, [-23, 92], 0, 2.7, [0, 20, 0], "#334155"),
    part("saddle", "Saddle", "Where you sit. It carries most of your weight while you pedal.", "box", [26, 5, 14], [-24, 94.5, 0], [0, 30, 0], "#111827"),
    part("chainring", "Chainring", "The big toothed wheel turned by the pedals. It pulls the chain.", "cylinder", [20, 0.6], [...BB, 5], [0, 0, 22], "#6b7280", { rotation: [90, 0, 0] }),
    tube("crank", "Crank arm", "A lever from the center of the chainring to the pedal. A longer lever means more turning force for the same push.", BB, PEDAL, 6.5, 2.5, [0, 0, 30], "#94a3b8"),
    part("pedal", "Pedal", "Where your foot pushes. Your legs are strongest pushing down on the front half of each turn.", "box", [8, 2, 7], [...PEDAL, 10.5], [0, 0, 40], "#111827"),
    tube("chain-top", "Chain (top run)", "Links of steel that carry your pedaling force back to the rear wheel. Only the top run is pulled tight.", TOP[1], TOP[0], 5, 0.8, [0, 0, 15], "#475569"),
    tube("chain-bottom", "Chain (bottom run)", "The slack return run of the chain on its way back to the chainring.", ...BOTTOM, 5, 0.8, [0, 0, 15], "#475569"),
    part("master-link", "Master link", "The one link made to open by hand, so the chain can come off for cleaning. Follow it to see which way the chain travels.", "sphere", [2.2], [...onChain(LINK_START), 5], [0, 0, 15], "#facc15"),
    part("cassette", "Rear sprockets (gears)", "A stack of toothed wheels of different sizes on the rear wheel. Moving the chain to a bigger one makes climbing easier; a smaller one makes you faster on the flat.", "cylinder", [10, 3], [...REAR, 5], [-30, 0, 25], "#6b7280", { rotation: [90, 0, 0] }),
    part("brake", "Front brake", "When you squeeze the lever, a cable pulls two pads against the rim. Friction turns your speed into heat.", "box", [3, 3, 6], [44, 63, 0], [25, 10, 10], "#dc2626"),
  ],
  tour: [
    { title: "A machine you power", text: "A bicycle has three jobs: hold you up (the frame), turn your legs' pushing into rolling (the drivetrain), and let you steer and stop. Slide the explode slider to see each group.", focus: [] },
    { title: "Triangles are strong", text: "The frame is two triangles. A triangle can't change shape unless a tube bends or breaks, so a frame of thin tubes can carry a heavy rider.", focus: ["seat-tube", "top-tube", "down-tube", "head-tube", "chainstays", "seatstays"] },
    { title: "Wheels on wires", text: "A wheel is a light rim held by tight spokes. The hub actually hangs from the spokes above it, which is why a wheel can be so light and still strong.", focus: ["rear-rim", "rear-spokes", "rear-tire", "front-rim", "front-spokes", "front-tire"] },
    { title: "Push, pull, roll", text: "Your foot pushes the pedal, the crank turns the chainring, the chain pulls the rear sprocket, and the rear wheel turns. Each part passes the force to the next. In Simple mode, press Run and follow the yellow link.", focus: ["pedal", "crank", "chainring", "chain-top", "chain-bottom", "master-link", "cassette"] },
    { title: "Gears", text: "If the chainring has 40 teeth and the rear sprocket 20, one pedal turn spins the wheel twice. A bigger rear sprocket gives fewer wheel turns per pedal turn: slower, but much easier uphill.", focus: ["chainring", "cassette"] },
    { title: "Steering", text: "The handlebar, stem and fork all turn together inside the head tube. The fork is angled forward, which helps the bike keep itself upright and straight.", focus: ["handlebar", "stem", "fork", "head-tube"] },
    { title: "Stopping", text: "The brake squeezes pads against the rim. Friction changes your motion into heat. The front brake does most of the stopping, because braking shifts your weight forward.", focus: ["brake", "front-rim"] },
    { title: "Fitting the rider", text: "The seat post slides up or down so your leg is almost straight at the bottom of each pedal stroke. That's where your legs give the most power.", focus: ["saddle", "seat-post"] },
  ],
};

// How each moving part moves when the crank has turned by `a`; same form as ENGINE_MOTION. Forward is +x, so turns are negative.
const swing = ([x, y], a) => {
  const [dx, dy] = [x - BB[0], y - BB[1]];
  return [dx * Math.cos(a) + dy * Math.sin(a) - dx, dy * Math.cos(a) - dx * Math.sin(a) - dy, 0];
};
const wheelTurn = (a) => ({ turn: [0, 0, (-a * RING) / COG] });
export const BICYCLE_MOTION = {
  chainring: (a) => ({ turn: [0, 0, -a] }),
  crank: (a) => ({ at: swing([(BB[0] + PEDAL[0]) / 2, (BB[1] + PEDAL[1]) / 2], a), turn: [0, 0, -a] }),
  pedal: (a) => ({ at: swing(PEDAL, a) }), // stays level under the foot
  "master-link": (a) => {
    const [from, to] = [onChain(LINK_START), onChain(LINK_START + a * RING)];
    return { at: [to[0] - from[0], to[1] - from[1], 0] };
  },
  cassette: wheelTurn,
  "rear-spokes": wheelTurn, // tires and rims turn too, but a plain ring looks the same at every angle
  "front-spokes": wheelTurn,
};
