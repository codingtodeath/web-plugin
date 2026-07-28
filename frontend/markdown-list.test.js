const assert = require("node:assert/strict");
const { parseListAt } = require("./markdown-list.js");

function testOrderedListKeepsIndentedExplanationsAndBlankLines() {
  const lines = [
    "1. **信息筛选差异**  ",
    "   第一项的详细说明。",
    "",
    "2. **平台生态**  ",
    "   第二项的详细说明。",
    "",
    "3. **传播壁垒**",
    "   第三项的详细说明。",
    "",
    "**总结：** 后续正文",
  ];
  const list = parseListAt(lines, 0);
  assert.equal(list.ordered, true);
  assert.equal(list.start, 1);
  assert.deepEqual(list.items.map((item) => item.number), [1, 2, 3]);
  assert.deepEqual(list.items.map((item) => item.content), [
    "**信息筛选差异** 第一项的详细说明。",
    "**平台生态** 第二项的详细说明。",
    "**传播壁垒** 第三项的详细说明。",
  ]);
  assert.equal(list.nextIndex, 9);
}

function testSourceNumberingIsPreserved() {
  const list = parseListAt(["4. fourth", "6. sixth", "paragraph"], 0);
  assert.equal(list.start, 4);
  assert.deepEqual(list.items.map((item) => item.number), [4, 6]);
  assert.equal(list.nextIndex, 2);
}

function testUnorderedListStillParses() {
  const list = parseListAt(["- alpha", "  detail", "* beta", ""], 0);
  assert.equal(list.ordered, false);
  assert.deepEqual(list.items.map((item) => item.content), ["alpha detail", "beta"]);
}

testOrderedListKeepsIndentedExplanationsAndBlankLines();
testSourceNumberingIsPreserved();
testUnorderedListStillParses();
console.log("markdown list tests passed");
