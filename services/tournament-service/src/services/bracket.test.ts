import assert from "node:assert/strict";
import { generateBracket, seedOrder, advance } from "./bracket";

assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);

// 3 teams -> size 4: seed 1 gets a bye and is already in the final.
const b3 = generateBracket(["A", "B", "C"]);
assert.equal(b3.length, 3);
assert.equal(b3.find((m) => m.round === 1 && m.position === 0)!.isBye, true);
assert.equal(b3.find((m) => m.round === 2)!.teamAId, "A");

// 5 teams -> size 8: three byes (seeds 1,2,3), only 4v5 is a real round-1 match.
const b5 = generateBracket(["A", "B", "C", "D", "E"]);
assert.equal(b5.filter((m) => m.round === 1 && !m.isBye).length, 1);
assert.equal(b5.filter((m) => m.round === 1 && m.isBye).length, 3);

// 8 teams: 4+2+1 matches, seeds 1 and 2 are in opposite halves.
const b8 = generateBracket(["1", "2", "3", "4", "5", "6", "7", "8"]);
assert.equal(b8.length, 7);
const semi = [b8.find((m) => m.round === 1 && m.position === 0)!, b8.find((m) => m.round === 1 && m.position === 2)!];
assert.ok(semi[0].teamAId === "1" && semi[1].teamAId === "2");

// advance moves the winner into the right slot.
const f = advance(b8, b8.find((m) => m.round === 1 && m.position === 1)!, "4")!;
assert.equal(f.round, 2);
assert.equal(f.teamBId, "4");

assert.throws(() => generateBracket(["A"]));
console.log("bracket: all tests passed");
