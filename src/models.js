// Real artist-made models for the built-in scenes (Realistic mode), with hand-written labels and tours.
// Each part lists regexes that pick the model's pieces by name; `omit` drops pieces that only get in the way.
// `motion` makes pieces move when the model runs: [pieces, the piece they move around, (arm) => (angle) => { at, turn, scale }],
// where `arm` points from there to the piece. Earlier rules win.
// `from` is the side it's first seen from, if not the usual one.
// The model files are in public/glb/ (not models/: the Worker claims that path for its API; made smaller with glTF-Transform); credits are shown under the parts.
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { normalize, pieces, assemble, hubOf } from "./model.js";
import { beat } from "./scenes/heart.js";

const sketchfab = (name, author, url) => ({ name, author, license: "CC BY 4.0", url, site: "Sketchfab" });

const spin = (speed) => () => (a) => ({ turn: [0, speed * a, 0] }); // around the upright axis
const roll = (speed) => () => (a) => ({ turn: [0, 0, -speed * a] }); // forward, toward +x
const belted = (speed) => () => (a) => ({ turn: [speed * a, 0, 0] }); // the engine's front faces -x: clockwise seen from there
const squeeze = (step, amount) => () => (a) => ({ scale: Array(3).fill(1 - amount * beat(a)[step]) });
const GEARING = 7.1 / 2.1; // the bicycle's front gear is this many times bigger than its back gear

export const MODELS = {
  heart: {
    credit: { name: "BodyParts3D", author: "DBCLS", license: "CC BY-SA 2.1 JP", url: "https://lifesciencedb.jp/bp3d/", site: "Life Science Database" },
    omit: [/Inferior_vena_cava_1/], // a long stretch of vein below the heart that shrinks everything else on screen
    motion: [
      // Everything that hangs in the ventricles moves with their walls, toward the top where the arteries leave.
      [/ventricle|leaflet/, /Right_anterior_cusp_of_pulmonary/, squeeze("ventricles", 0.07)],
      [/Wall_of_(left|right)_atrium/, /Anterior_cusp_of_aortic/, squeeze("atria", 0.06)],
      [/aorta/, /Ascending_aorta/, squeeze("arteries", -0.04)],
      [/Pulmonary_trunk/, /Pulmonary_trunk/, squeeze("arteries", -0.05)],
    ],
    title: "How the human heart works",
    summary: "A real human heart, built from medical scans. It is two pumps side by side: the right one sends tired blood to the lungs, the left one sends fresh blood to the whole body.",
    parts: [
      ["ventricles", "Ventricles", "The two big pumping chambers and the wall between them (the septum). The left one has the thickest muscle because it pushes blood to the whole body.", [/Wall_of_ventricle/]],
      ["right-atrium", "Right atrium", "The upper-right chamber. It collects oxygen-poor blood coming back from the body.", [/Wall_of_right_atrium/]],
      ["left-atrium", "Left atrium", "The upper-left chamber. It receives fresh, oxygen-rich blood back from the lungs.", [/Wall_of_left_atrium/]],
      ["tricuspid-valve", "Tricuspid valve", "Three flaps between the right atrium and right ventricle. They snap shut so blood can't flow backwards: part of the 'lub' sound.", [/leaflet_of_tricuspid/]],
      ["mitral-valve", "Mitral valve", "Two flaps between the left atrium and left ventricle, the left side's one-way door.", [/leaflet_of_mitral/]],
      ["aortic-valve", "Aortic valve", "Three small cusps at the exit of the left ventricle. They close after each beat so blood can't fall back in.", [/cusp_of_aortic/]],
      ["pulmonary-valve", "Pulmonary valve", "Three cusps at the exit of the right ventricle, guarding the way to the lungs.", [/cusp_of_pulmonary/]],
      ["papillary-muscles", "Papillary muscles", "Little muscles inside the ventricles. Through thin cords they hold the valve flaps so they don't flip backwards when the heart squeezes.", [/papillary/]],
      ["venae-cavae", "Venae cavae", "The two big veins bringing oxygen-poor blood back from the body: the superior one from the head and arms, the inferior one from the legs and belly.", [/vena_cava/]],
      ["pulmonary-trunk", "Pulmonary trunk", "The artery leaving the right ventricle. It carries oxygen-poor blood to the lungs.", [/Pulmonary_trunk/]],
      ["pulmonary-veins", "Pulmonary veins", "Four veins bringing fresh, oxygen-rich blood back from the lungs into the left atrium.", [/pulmonary_vein/]],
      ["aorta", "Aorta", "The body's biggest artery. It rises out of the left ventricle and curves over the top (the arch) to carry blood everywhere.", [/aorta/]],
      ["coronary-sinus", "Coronary sinus", "A vein on the back of the heart that collects the blood the heart muscle itself has used and returns it to the right atrium.", [/Coronary_sinus/]],
    ],
    tour: [
      ["Two pumps in one", "This heart was built from real medical scans. It has four chambers: two atria on top that receive blood and two ventricles below that pump it out.", []],
      ["Blood comes home", "Used blood from the body arrives through the two venae cavae and fills the right atrium.", ["venae-cavae", "right-atrium"]],
      ["To the lungs", "The right atrium squeezes blood through the tricuspid valve into the right ventricle, which pumps it through the pulmonary valve and up the pulmonary trunk to the lungs.", ["tricuspid-valve", "ventricles", "pulmonary-valve", "pulmonary-trunk"]],
      ["Fresh blood returns", "Oxygen-rich blood comes back through the pulmonary veins into the left atrium, then through the mitral valve into the left ventricle.", ["pulmonary-veins", "left-atrium", "mitral-valve"]],
      ["Out to the body", "The strong left ventricle pushes blood through the aortic valve into the aorta, over the arch, and on to every part of your body.", ["ventricles", "aortic-valve", "aorta"]],
      ["Keeping the doors shut", "When the ventricles squeeze, the papillary muscles pull on the valve flaps so they close tight instead of flipping back. The 'lub-dub' you hear is these valves closing. Press Run to watch it beat, slowed down.", ["papillary-muscles", "tricuspid-valve", "mitral-valve"]],
      ["Feeding the heart", "The heart muscle needs blood too. After using it, that blood drains through the coronary sinus back into the right atrium.", ["coronary-sinus"]],
    ],
  },

  engine: {
    credit: sketchfab("Blown 454 cid V8", "Jorma Rysky", "https://sketchfab.com/3d-models/blown-454-cid-v8-b7a63eeaa12d4c1d93324a4c09fc79c7"),
    from: [-0.5, 0.5, 1.3], // from the usual side, the radiator and headers hide everything that turns
    motion: [
      // A pulley half as big as the crankshaft's turns twice as fast. Measured where the belts run; all of them are inside their belt's loop.
      [/Crankshaft_Pulley/, /Crankshaft_Pulley/, belted(1)],
      [/Waterpump_Pulley/, /Waterpump_Pulley/, belted(1.27)],
      [/Alternator_Pulley/, /Alternator_Pulley/, belted(2.6)],
      [/Steering_Pump_Pulley/, /Steering_Pump_Pulley/, belted(1.8)],
      [/BlowerPuley/, /BlowerPuley/, belted(1.85)],
      [/Adjustment_Pulley/, /Adjustment_Pulley/, belted(1.8)],
      // Two electric fans, turning the way their blades push air back through the radiator.
      [/Radiator_Fan_Chevy/, /Radiator_Fan_Chevy/, belted(-3)],
      [/Radiator_fan_Chevy/, /Radiator_fan_Chevy/, belted(-3)],
    ],
    omit: [/Dragster_Fueltank/, /FuelSystem_Pipes/, /HotFoot/, /Tacho/, /Accelerator_Wire/, /Ignition_Switch/],
    title: "How a car engine works",
    summary: "A supercharged V8 drag-racing engine. Eight cylinders burn fuel and air; the explosions push pistons that turn the crankshaft, and that spin drives the car.",
    parts: [
      ["block", "Engine block", "The heavy metal core. Inside are eight cylinders in a V, where pistons are pushed down by burning fuel and turn the crankshaft.", [/454_Block/]],
      ["supercharger", "Supercharger (blower)", "A belt-driven air pump on top. It crams extra air into the engine, so more fuel can burn and the engine makes much more power.", [/Littlefield_Blower/, /BlowerPuley/, /Blower_Belt/]],
      ["intake", "Air scoop and carburetors", "Air comes in through the scoop and filters, and the carburetors mix fuel into it before it goes into the cylinders.", [/Scoop/, /AirFilter/, /Predator/, /FuelSystem/]],
      ["ignition", "Distributor and spark wires", "The coil makes a high-voltage pulse and the distributor sends it, at exactly the right moment, through the spark wires to each cylinder's spark plug.", [/Distributor/, /SparkWires/, /Coil/, /HeiModule/]],
      ["exhaust", "Exhaust headers", "Pipes that carry the burnt gases out of each cylinder after it fires.", [/Exhaust/]],
      ["crank-pulley", "Crankshaft pulley", "The end of the crankshaft sticking out of the engine. The belts wrapped around it power everything else at the front.", [/Crankshaft_Pulley/]],
      ["belts", "Belts and pulleys", "Rubber belts carry the crankshaft's spin to the water pump, alternator, power-steering pump and supercharger.", [/Alternator_Belt/, /Steering_Pump_belt/, /Adjustment_Pulley/, /Pulley/]],
      ["cooling", "Radiator, fan and water pump", "The water pump pushes coolant through the engine to soak up heat, then through the radiator, where the fan and air cool it down again.", [/Radiator/, /WaterPump/, /Transcooler/, /PipeClamp/]],
      ["alternator", "Alternator", "A small generator turned by a belt. It makes electricity to charge the battery and run the ignition.", [/Alternator/]],
      ["steering-pump", "Power-steering pump", "A belt-driven pump that makes the steering wheel easy to turn.", [/Steering_Pump/]],
      ["transmission", "Transmission", "Bolted behind the engine. It changes gears so the engine can stay in its best speed range while the car speeds up.", [/TH400/]],
      ["breather", "Breather and oil lines", "The breather tank lets pressure out of the crankcase; the oil line feeds a gauge so the driver can watch oil pressure.", [/Breather/, /OilPsi/]],
    ],
    tour: [
      ["The big picture", "This is a real V8 drag-racing engine. Fuel and air burn inside eight cylinders, and those small explosions are turned into spinning motion.", []],
      ["Where the power is made", "Inside the block, each piston goes down (sucks in fuel and air), up (squeezes it), gets pushed down by the explosion, then up again to push the exhaust out. These four strokes turn the crankshaft. This model is closed, so switch to Simple and press Run to watch the pistons.", ["block"]],
      ["Breathing in", "Air enters through the scoop, the carburetors add fuel, and the supercharger forces the mixture into the cylinders under pressure for extra power.", ["intake", "supercharger"]],
      ["The spark", "The ignition sends a spark to each cylinder at exactly the right moment, lighting the squeezed fuel and air.", ["ignition"]],
      ["Breathing out", "The burnt gases leave through the exhaust headers.", ["exhaust"]],
      ["Sharing the spin", "Belts carry the crankshaft's spin to the supercharger, water pump, alternator and power-steering pump. Press Run to see it: the smaller the pulley, the faster it turns.", ["crank-pulley", "belts", "alternator", "steering-pump"]],
      ["Keeping cool", "Burning fuel makes a lot of heat. Coolant carries it from the block to the radiator, where the fan blows it away.", ["cooling"]],
      ["To the wheels", "Finally the transmission picks a gear and sends the spin on toward the wheels.", ["transmission"]],
    ],
  },

  drone: {
    credit: sketchfab("Fpv Racing Drone Quadcopter", "eagleanurag", "https://sketchfab.com/3d-models/fpv-racing-drone-quadcopter-fa8b1ca2695e4022a9b4c70401f04b05"),
    motion: [
      [/polySurface271_/, /polySurface271_/, spin(-3)], // front right and back left: clockwise from above
      [/polySurface273_/, /polySurface273_/, spin(-3)],
      [/polySurface270_/, /polySurface270_/, spin(3)],
      [/polySurface272_/, /polySurface272_/, spin(3)],
    ],
    title: "How a quadcopter drone works",
    summary: "A real FPV racing drone. Four motors spin four propellers, and a tiny computer changes their speeds hundreds of times a second to keep it steady and steer it.",
    parts: [
      ["frame", "Carbon-fiber frame", "The light, stiff body. Its four arms hold the motors far apart so the drone can tilt in any direction.", [/polySurface194_mycheckered/, /polySurface194_genblack/]],
      ["standoffs", "Standoffs", "Little posts that hold the top and bottom plates apart, making room for the electronics in between.", [/polySurface194_(pilars|Mocor)/, /polySurface215/]],
      ["propellers", "Propellers", "Spinning blades that push air down. Opposite corners spin the same way and neighbors spin opposite ways, so the drone doesn't twirl.", [/wing_back_3/]],
      ["motors", "Brushless motors", "Four fast electric motors, one under each propeller. Changing their speeds is the only way the drone steers.", [/wing7/, /pasted__polySurface71/]],
      ["flight-controller", "Flight controller", "The drone's brain. A gyroscope and accelerometer feel every tilt, and its processor adjusts each motor's speed hundreds of times a second.", [/curve6/]],
      ["power-wiring", "Power board and motor wires", "Spread battery power to the four motor controllers (ESCs) and run the wires out along the arms to each motor.", [/polySurface269/]],
      ["receiver", "Radio receiver", "Picks up the pilot's stick commands from the handheld controller.", [/pCube9/, /pCube10/, /pCube20/, /pCube22/]],
      ["camera", "FPV camera", "A small camera on the nose. Its live video lets the pilot fly as if sitting in the cockpit.", [/polySurface225/, /pCylinder18/, /polySurface104/]],
      ["battery", "Battery", "A lithium-polymer pack strapped on top. It can deliver a huge current for a few minutes of very fast flight.", [/pPlane4/]],
      ["antenna", "Video antenna", "A round antenna that sends the camera's video to the pilot's goggles.", [/pCylinder31_(antena|gen_white)/]],
    ],
    tour: [
      ["Four spinning propellers", "This is a real FPV racing drone. It has no wings and no rudder: it flies only by changing how fast each of its four propellers spins.", ["propellers"]],
      ["Motors and frame", "Each propeller sits on its own brushless motor, held at the end of a carbon-fiber arm.", ["motors", "frame"]],
      ["No spinning in circles", "Two propellers spin clockwise and two counter-clockwise. Their twisting forces cancel out, so the body doesn't spin. Press Run to see which way each one turns.", ["propellers"]],
      ["The brain", "The flight controller feels every tiny tilt and corrects it by speeding up or slowing down motors, hundreds of times a second.", ["flight-controller"]],
      ["Steering", "To fly forward, the back motors speed up so the drone tips its nose down. To turn, one pair of propellers speeds up and the other slows down.", ["motors", "flight-controller"]],
      ["Power", "The battery feeds a power board, which sends current along the arms to each motor.", ["battery", "power-wiring"]],
      ["Talking to the pilot", "The receiver gets the pilot's commands, while the camera and antenna send live video back to the pilot's goggles.", ["receiver", "camera", "antenna"]],
    ],
  },

  bicycle: {
    credit: sketchfab("Old Bicycle", "Tidominer", "https://sketchfab.com/3d-models/old-bicycle-17ab00cb733443a2b552a2b620a68087"),
    motion: [
      // The pedals go around with the cranks but stay level, as they do under a foot.
      [/(Left|Right)-Pedal/, /Center-Gear_/, ({ x, y }) => (a) => ({ at: [x * Math.cos(a) + y * Math.sin(a) - x, y * Math.cos(a) - x * Math.sin(a) - y, 0] })],
      [/Bicycle-Pedals|Center-Gear/, /Center-Gear_/, roll(1)],
      [/Back-(Tire|Spokes|Gear)/, /Back-Tire_/, roll(GEARING)],
      [/Front-(Tire|Spokes)/, /Front-Tire_/, roll(GEARING)],
    ],
    title: "How a bicycle works",
    summary: "A classic bicycle. Your legs turn the pedals, a chain carries that turning to the back wheel, and the bike rolls forward.",
    parts: [
      ["frame", "Frame", "The steel skeleton that holds everything together and carries your weight.", [/Bicycle-Body_Bicycle-(Body|Iron)/]],
      ["front-wheel", "Front wheel", "Rolls and steers. Thin spokes pulled tight hold the rim perfectly round while weighing very little.", [/Front-Tire|Front-Spokes/]],
      ["rear-wheel", "Rear wheel", "The driven wheel: the chain turns it, and it pushes the bike forward.", [/Back-Tire|Back-Spokes/]],
      ["pedals", "Pedals and cranks", "Your feet push the pedals around in a circle, turning the cranks and the front gear.", [/Pedal/]],
      ["chainring", "Front gear (chainring)", "The big toothed wheel turned by the pedals. It pulls the chain.", [/Center-Gear/]],
      ["chain", "Chain", "A loop of linked rollers that carries your pedaling from the front gear to the back gear.", [/Chain/]],
      ["rear-sprocket", "Rear gear (sprocket)", "The small toothed wheel on the back hub. Because it's smaller than the front gear, one turn of the pedals turns the wheel more than once.", [/Back-Gear/]],
      ["handlebars", "Handlebars", "Turn the front wheel to steer, and give your hands something to lean on.", [/HandleBars|Hub/]],
      ["seat", "Saddle", "Holds you up. The springs underneath soak up bumps.", [/Seat/]],
      ["rack", "Rear rack", "A carrier over the back wheel for bags or a passenger.", [/Tark/]],
    ],
    tour: [
      ["A simple machine", "A bicycle turns the up-and-down push of your legs into forward motion, using a few very old ideas: the wheel, the lever and the gear.", []],
      ["Pushing the pedals", "Your feet push the pedals around. The cranks act as levers that turn the front gear.", ["pedals", "chainring"]],
      ["The chain", "The chain wraps around both gears and carries the turning from the front gear to the back.", ["chainring", "chain", "rear-sprocket"]],
      ["Gearing up", "The back gear is smaller than the front one, so each turn of the pedals spins the rear wheel more than once. You trade a bit of effort for speed. Press Run to compare them.", ["chainring", "rear-sprocket", "rear-wheel"]],
      ["Wheels", "The rear wheel pushes the bike forward while the front wheel follows and steers. Tight spokes keep both strong and light.", ["rear-wheel", "front-wheel"]],
      ["Steering and balance", "Turning the handlebars points the front wheel. Moving bikes stay upright mostly because you keep steering a little under your center of balance.", ["handlebars", "front-wheel"]],
      ["Holding it all together", "The frame links every part and carries your weight from the saddle down to the wheels.", ["frame", "seat"]],
    ],
  },
};

const cache = {};

// Loads, labels and caches a built-in model. Returns { scene, builders, credit }.
export function loadModel(key) {
  return (cache[key] ??= (async () => {
    const m = MODELS[key];
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`./glb/${key}.glb`);
    const list = pieces(normalize(gltf.scene), 200);
    const { scene, builders } = assemble(list, planFor(m, list.map((p) => p.name)), { moves: movesFor(m, list) });
    return { scene, builders, credit: m.credit, from: m.from };
  })().catch((e) => {
    delete cache[key]; // try again next time
    throw e;
  }));
}

// Turns a model's motion rules into assemble()'s `moves`.
function movesFor(m, list) {
  const moves = {};
  for (const [which, around, make] of m.motion ?? []) {
    const hub = hubOf(list.find((p) => around.test(p.name)));
    for (const p of list) if (which.test(p.name)) moves[p.index] ??= { hub, move: make(hubOf(p).sub(hub)) };
  }
  return moves;
}

// Turns a model's regex plan into assemble()'s plan of piece indexes. Earlier parts win a shared piece.
export function planFor(m, names) {
  const hits = (res) => names.flatMap((n, i) => (res.some((r) => r.test(n)) ? [i] : []));
  return {
    title: m.title,
    summary: m.summary,
    omit: hits(m.omit ?? []),
    parts: m.parts.map(([id, name, description, res]) => ({ id, name, description, pieces: hits(res) })),
    tour: m.tour.map(([title, text, focus]) => ({ title, text, focus })),
  };
}
