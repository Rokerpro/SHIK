# SHIK

See how things work, in 3D. Explore an explodable 3D model with clickable, labeled parts and a guided tour. Soon you'll be able to type any topic and generate one with your own Claude API key.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm test
```

## Phases

- [x] **1. 3D viewer + demo:** a hand-built laptop you can rotate, explode with a slider, click for part info, and take a guided tour. No key needed.
- [x] **2. Bring your own key + generate:** paste an Anthropic API key (stored only in your browser) and type any topic to get a generated 3D scene.
- [x] **Built-in scenes (free, no key):** laptop, car engine, human heart, quadcopter drone, bicycle. Hand-written with Claude Code; shareable links like `#engine`.
- [ ] **3. Polish + deploy:** loading and error states, example topics, mobile layout, GitHub Pages.
- [ ] **4. Photo input:** snap a textbook diagram and get it in 3D.
- [ ] **5. Detailed mode:** Claude writes Three.js code that runs in a sandbox, for richer models.

## How it works

A scene is JSON: parts made of simple shapes (box, cylinder, sphere, cone, torus), each with a size, position, rotation, color, an `explode` offset and a description, plus tour steps that point at part ids. `src/sanitize.js` checks every scene before it's rendered. `src/viewer.js` renders it with Three.js.
