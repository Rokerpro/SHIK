# SHIK

Learn how things work in 3D. Type a topic ("how a laptop is built") and get an interactive, explodable 3D model with labeled parts and a guided tour. Bring your own AI API key.

## Status

Planning. The current code is a v0 text/photo lesson prototype (`server.js`, `lesson.js`, `index.html`) and will be replaced by the 3D version.

## MVP plan (draft)

1. **Generate and explore:** a topic becomes a 3D scene that you can rotate, explode or assemble with a slider, and click a part to see what it does.
2. **Guided tour:** 4–8 steps where the camera flies to each part with a short explanation.

- **3D:** the AI returns a JSON scene (primitive shapes, positions, labels, tour steps), rendered with Three.js.
- **Bring your own key:** the key is stored only in the browser (localStorage), which calls the provider directly. No backend: it's a static site.
- **Stack:** Vite, plain JS, Three.js.

**Later:** photo input, quiz, follow-up questions, share scenes, detailed mode (AI-written Three.js in a sandbox).

## Run the v0 prototype

```bash
npm install
ANTHROPIC_API_KEY=... npm start   # http://localhost:3000
npm test
```
