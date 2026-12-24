import test from "node:test";
import assert from "node:assert/strict";
import { displayPosition, formatPosition, smoothPositionSegment } from "../lib/position-display.mjs";

test("default allocation rounds to 10-point tiers; precise preserves the input", () => {
  for (const [value, rounded] of [[0,0],[4.99,0],[5,10],[84.99,80],[85,90],[95,100],[100,100]]) {
    assert.equal(displayPosition(value, "rounded"), rounded);
    assert.equal(displayPosition(value, "precise"), value);
  }
  assert.equal(formatPosition(90, "rounded"), "90%");
  assert.equal(formatPosition(88.645, "precise"), "88.6%");
});

test("transitions preserve endpoints, have horizontal tangents, and stay between tiers", () => {
  for (const [y0,y1] of [[20,80],[80,20],[30,30]]) {
    assert.deepEqual(smoothPositionSegment(30,y0,60,y1),[40,y0,50,y1,60,y1]);
    const [, c1, , c2, , end] = smoothPositionSegment(30,y0,60,y1);
    for (let i=1; i<100; i++) {
      const t = i / 100, u = 1 - t;
      const y = u**3*y0 + 3*u*u*t*c1 + 3*u*t*t*c2 + t**3*end;
      assert.ok(y >= Math.min(y0,y1)-1e-12 && y <= Math.max(y0,y1)+1e-12);
    }
  }
});
