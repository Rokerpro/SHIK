import test from "node:test";
import assert from "node:assert/strict";
import { questionText, buildingTitle } from "./text.js";

test("quiz questions read naturally for noun and verb descriptions", () => {
  assert.equal(questionText("A small generator turned by a belt. It makes electricity."), "Which part is highlighted? It is a small generator turned by a belt.");
  assert.equal(questionText("Rolls and steers."), "Which part is highlighted? Rolls and steers.");
  assert.equal(questionText("Another pump."), "Which part is highlighted? Another pump.");
});

test("building heading drops articles and avoids questions", () => {
  assert.equal(buildingTitle("an espresso machine"), "Building your espresso machine");
  assert.equal(buildingTitle("How does a heart work?"), "Building your model");
  assert.equal(buildingTitle(""), "Building your model");
});
