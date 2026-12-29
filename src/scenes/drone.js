import { part } from "./parts.js";

// X-frame quadcopter, ~35 cm across. Front is +z (the camera side), so the drone's own right is -x.
const CORNERS = [
  { id: "fr", name: "front-right", x: -1, z: 1, spin: "clockwise" },
  { id: "fl", name: "front-left", x: 1, z: 1, spin: "counter-clockwise" },
  { id: "br", name: "back-right", x: -1, z: -1, spin: "counter-clockwise" },
  { id: "bl", name: "back-left", x: 1, z: -1, spin: "clockwise" },
];
const R = 9.9; // motor offset along x and z (about 14 cm from the center)

const motors = CORNERS.map((c) =>
  part(`motor-${c.id}`, `Motor (${c.name})`, `A brushless electric motor spinning ${c.spin} at up to 20,000 RPM. Magnets and coils push against each other to turn it, with no brushes to wear out.`, "cylinder", [3, 2.5], [c.x * R, 2, c.z * R], [c.x * 3, 6, c.z * 3], "#9ca3af"),
);
const props = CORNERS.map((c) =>
  part(`prop-${c.id}`, `Propeller (${c.name})`, `Shown as a blurred disc, the way it looks when it spins. The angled blades push air down, and that pushes the drone up. It spins ${c.spin}.`, "cylinder", [13, 0.2], [c.x * R, 3.6, c.z * R], [c.x * 3, 13, c.z * 3], c.z > 0 ? "#fca5a5" : "#93c5fd", { opacity: 0.35 }),
);

export const DRONE = {
  title: "How a quadcopter drone flies",
  summary: "A quadcopter has no wings, no rudder and no moving control surfaces. It steers just by changing how fast each of its four propellers spins.",
  parts: [
    part("body", "Body", "The central shell that protects the electronics and holds everything together.", "box", [10, 3, 14], [0, 0, 0], [0, 0, 0], "#111827", { opacity: 0.35 }),
    part("arm-a", "Arm (front-right to back-left)", "One of the two crossing carbon-fiber arms that hold the motors far apart. Longer arms mean more stability.", "box", [28, 1.5, 2.5], [0, 0, 0], [0, -3, 0], "#374151", { rotation: [0, 45, 0] }),
    part("arm-b", "Arm (front-left to back-right)", "The other crossing arm. Carbon fiber is very stiff and very light.", "box", [28, 1.5, 2.5], [0, 0, 0], [0, -3, 0], "#374151", { rotation: [0, -45, 0] }),
    ...motors,
    ...props,
    part("battery", "Battery (LiPo)", "A lithium-polymer battery. It can dump a huge amount of power quickly, which the motors need, but it only lasts about 20–30 minutes of flight.", "box", [7, 2.5, 9], [0, 2.75, 0], [0, 14, 0], "#facc15"),
    part("flight-controller", "Flight controller", "The brain. Hundreds of times a second it reads its motion sensors (gyroscope and accelerometer) and adjusts each motor's speed to keep the drone level.", "box", [3.6, 0.3, 3.6], [0, 0.4, 0], [0, 8, 0], "#15803d"),
    part("esc", "ESC (speed controllers)", "Electronic speed controllers. They take orders from the flight controller and feed each motor exactly the power it asks for.", "box", [4.5, 0.4, 4.5], [0, -0.7, 0], [0, -8, 0], "#1d4ed8"),
    part("gps-mast", "GPS mast", "Lifts the GPS away from the electronics, whose electrical noise would confuse it.", "cylinder", [0.4, 5], [0, 4, -6], [0, 16, -4], "#6b7280"),
    part("gps", "GPS module", "Listens to satellites to know exactly where the drone is, so it can hover in place or fly home on its own.", "cylinder", [3.5, 1], [0, 7, -6], [0, 22, -4], "#e5e7eb"),
    part("camera", "Camera", "Records video and shows the pilot what the drone sees.", "box", [3, 3, 3], [0, -0.5, 8.5], [0, 0, 8], "#1f2937"),
    part("lens", "Camera lens", "Focuses light onto the camera's sensor.", "cylinder", [1.8, 1], [0, -0.5, 10.5], [0, 0, 12], "#0ea5e9", { rotation: [90, 0, 0] }),
    part("leg-left", "Landing leg (left)", "Keeps the camera and body off the ground when landing.", "box", [0.8, 5, 10], [4, -4, 0], [6, -8, 0], "#4b5563"),
    part("leg-right", "Landing leg (right)", "The matching leg on the other side.", "box", [0.8, 5, 10], [-4, -4, 0], [-6, -8, 0], "#4b5563"),
  ],
  tour: [
    { title: "Four propellers, no wings", text: "Everything a quadcopter does, from hovering and climbing to turning and flying forward, comes from changing the speeds of four propellers. Red discs are the front, blue are the back.", focus: [] },
    { title: "The X frame", text: "Two crossing arms hold the motors at the corners. Spreading the motors apart gives each one leverage to tilt the drone.", focus: ["body", "arm-a", "arm-b"] },
    { title: "Thrust", text: "Each motor spins a propeller that pushes air down. If the four pushes together beat gravity, the drone rises; if they equal it, it hovers.", focus: ["motor-fr", "motor-fl", "motor-br", "motor-bl", "prop-fr", "prop-fl", "prop-br", "prop-bl"] },
    { title: "Why it doesn't spin around", text: "Each spinning propeller tries to twist the drone the opposite way. Diagonal pairs spin in opposite directions, so the twists cancel. Speed up one pair and slow the other, and the drone turns on the spot. In Simple mode, press Run to see which way each one turns.", focus: ["prop-fr", "prop-bl", "motor-fr", "motor-bl"] },
    { title: "Steering by tilting", text: "To fly forward, the back motors speed up and the front ones slow down. The drone tips its nose down and part of its thrust now pushes it forward.", focus: ["prop-br", "prop-bl", "prop-fr", "prop-fl"] },
    { title: "The brain", text: "No human could balance four motors by hand. The flight controller does it hundreds of times per second, and the GPS tells it where it is in the world.", focus: ["flight-controller", "gps", "gps-mast"] },
    { title: "Power", text: "The battery feeds the ESCs, which turn the flight controller's commands into exact power for each motor.", focus: ["battery", "esc"] },
    { title: "Eyes", text: "The camera at the front records video, and many drones stream it live to the pilot's screen or goggles.", focus: ["camera", "lens"] },
  ],
};

// How each moving part turns; same form as ENGINE_MOTION. Slowed down a lot, so the eye can follow the direction.
export const DRONE_MOTION = Object.fromEntries(
  CORNERS.flatMap((c) => {
    const spin = (a) => ({ turn: [0, (c.spin === "clockwise" ? -3 : 3) * a, 0] }); // as seen from above
    return [[`motor-${c.id}`, spin], [`prop-${c.id}`, spin]];
  }),
);
