// Hand-built scene so the site works with no API key. Units: cm, y up.
const P = (id, name, description, shape, size, position, explode, color, extra = {}) => ({
  id, name, description, shape,
  size: { x: size[0], y: size[1], z: size[2] ?? size[0] },
  position: { x: position[0], y: position[1], z: position[2] },
  rotation: { x: 0, y: 0, z: 0 },
  explode: { x: explode[0], y: explode[1], z: explode[2] },
  color, opacity: 1, ...extra,
});
const rot = (x, y, z) => ({ rotation: { x, y, z } });

export const LAPTOP = {
  title: "How a laptop is built",
  summary: "A laptop packs a whole desktop computer into a thin sandwich: a base full of electronics, a keyboard deck on top, and a hinged screen.",
  parts: [
    P("bottom-cover", "Bottom cover", "The aluminum or plastic shell that holds everything and protects it. Its vents let hot air out.", "box", [32, 0.4, 22], [0, 0.2, 0], [0, -12, 0], "#8b9099", { opacity: 0.35 }),
    P("mainboard", "Motherboard", "The big circuit board everything plugs into. Its copper traces carry power and data between the chips.", "box", [20, 0.15, 12], [0, 0.6, -4], [0, -3, 0], "#2f7d4f"),
    P("cpu", "CPU (processor)", "The brain: it runs your programs by doing billions of simple calculations every second. It gets hot, so it needs cooling.", "box", [2.6, 0.25, 2.6], [-3, 0.8, -5], [0, 5, 0], "#c9ccd1"),
    P("heat-pipe", "Heat pipe", "A sealed copper tube with a little liquid inside. The liquid boils at the hot CPU and condenses at the fan, carrying heat away fast.", "cylinder", [0.7, 11], [2.5, 1.1, -5], [0, 7, 0], "#c87533", rot(0, 0, 90)),
    P("fan", "Cooling fan", "Blows air across the fins at the end of the heat pipe and pushes the heat out through the vents.", "cylinder", [6, 0.8], [8.5, 1.0, -5], [5, 7, 0], "#3a3d42"),
    P("ram", "RAM", "Short-term memory. It holds the programs and files you have open right now, and it's wiped when the power goes off.", "box", [6.7, 0.2, 3], [-7, 0.8, 0], [-5, 5, 0], "#1d4ed8"),
    P("ssd", "SSD (storage)", "Long-term memory. Flash chips keep your files, apps and operating system even when the laptop is off.", "box", [8, 0.2, 2.2], [3, 0.8, 0], [4, 5, 0], "#111827"),
    P("battery", "Battery", "Lithium-ion cells under the palm rest store energy so the laptop runs without a cable. It's the heaviest part.", "box", [26, 0.8, 7], [0, 0.8, 6.5], [0, -4, 7], "#4b5563"),
    P("speaker-left", "Left speaker", "A tiny magnet and coil push a thin membrane back and forth to make sound.", "box", [3, 0.6, 5], [-14, 0.7, 5], [-8, -2, 0], "#6b7280"),
    P("speaker-right", "Right speaker", "Paired with the left speaker for stereo sound.", "box", [3, 0.6, 5], [14, 0.7, 5], [8, -2, 0], "#6b7280"),
    P("top-case", "Top case (palm rest)", "The upper shell. It holds the keyboard and trackpad and closes the base.", "box", [32, 0.3, 22], [0, 1.65, 0], [0, 10, 0], "#a3a8b0", { opacity: 0.3 }),
    P("keyboard", "Keyboard", "Each key presses two thin layers together to close a circuit, and the computer reads which key it was.", "box", [28, 0.25, 10], [0, 1.95, -3.5], [0, 15, 0], "#1f2937"),
    P("trackpad", "Trackpad", "A grid of electrodes senses the tiny electrical charge in your finger to track where it moves.", "box", [11, 0.1, 7], [0, 1.85, 6.5], [0, 13, 4], "#d1d5db"),
    P("display", "Display panel", "Millions of pixels, each made of red, green and blue sub-pixels, that combine to make every color you see.", "box", [31, 20, 0.3], [0, 12.2, -10.8], [0, 4, 4], "#0f172a"),
    P("lid", "Lid back cover", "The shell behind the screen. The hinge at its base lets it open and close.", "box", [32, 21.5, 0.3], [0, 12.6, -11.2], [0, 0, -9], "#8b9099", { opacity: 0.35 }),
    P("webcam", "Webcam", "A tiny camera above the screen for video calls.", "cylinder", [0.6, 0.3], [0, 22.6, -10.6], [0, 6, 6], "#020617", rot(90, 0, 0)),
  ],
  tour: [
    { title: "The big picture", text: "A laptop is a sandwich. The base holds the computer itself, the top case adds the keyboard and trackpad, and the lid holds the screen. Drag the explode slider to pull it apart.", focus: [] },
    { title: "The brain", text: "The CPU sits on the motherboard and does the actual computing. The motherboard is the city map that connects every other part to it.", focus: ["cpu", "mainboard"] },
    { title: "Memory and storage", text: "RAM is fast, temporary workspace for what's open right now. The SSD is the slower, permanent shelf where your files live when the power is off.", focus: ["ram", "ssd"] },
    { title: "Keeping cool", text: "The CPU turns electricity into heat. The heat pipe carries that heat to the fan, which blows it out of the vents. Without this, the CPU would slow itself down to avoid damage.", focus: ["heat-pipe", "fan", "cpu"] },
    { title: "Power", text: "The battery takes up most of the space under your palms. It feeds everything when you're unplugged and charges whenever the cable is in.", focus: ["battery"] },
    { title: "Input", text: "The keyboard and trackpad sit in the top case. Both turn your fingers into electrical signals the motherboard can read.", focus: ["keyboard", "trackpad", "top-case"] },
    { title: "Output", text: "The display panel shows the picture and the speakers make the sound. The webcam rides along at the top of the lid.", focus: ["display", "webcam", "speaker-left", "speaker-right"] },
  ],
};
