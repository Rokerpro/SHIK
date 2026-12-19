import { test } from "node:test";
import assert from "node:assert/strict";
import { makeQuiz, hintOut } from "./quiz.js";

const parts = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Part ${i}`, description: i === 3 ? "" : `Does thing ${i}` }));

test("8 questions, each with the right answer among 4 different options", () => {
  const q = makeQuiz(parts);
  assert.equal(q.length, 8);
  for (const { part, options } of q) {
    assert.equal(options.length, 4);
    assert.ok(options.includes(part));
    assert.equal(new Set(options).size, 4);
    assert.ok(part.description); // never ask about a part with nothing to describe
  }
});

test("small scenes: fewer options, duplicate names collapse, hint leaves 2", () => {
  const q = makeQuiz([parts[0], parts[1], { ...parts[1], id: "dup" }]);
  assert.equal(q.length, 2);
  assert.equal(q[0].options.length, 2);
  assert.deepEqual(hintOut(q[0]), []);
  assert.equal(hintOut(makeQuiz(parts)[0]).length, 2);
  assert.deepEqual(makeQuiz([parts[0]]), []);
});
