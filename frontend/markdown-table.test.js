const assert = require("node:assert/strict");
const { parseTableAt, splitTableRow } = require("./markdown-table.js");

function testStandardTableAndAlignment() {
  const lines = [
    "| 区域 | 奖励 | 数量 |",
    "| :--- | :---: | ---: |",
    "| 泪水之城 | **苍白矿石** | 2 |",
    "| 爱之塔 | `地图` | 1 |",
    "后续正文",
  ];
  const table = parseTableAt(lines, 0);
  assert.deepEqual(table.header, ["区域", "奖励", "数量"]);
  assert.deepEqual(table.alignments, ["left", "center", "right"]);
  assert.deepEqual(table.rows[0], ["泪水之城", "**苍白矿石**", "2"]);
  assert.equal(table.nextIndex, 4);
}

function testEscapedAndCodePipesStayInsideCell() {
  assert.deepEqual(
    splitTableRow("| A\\|B | `x|y` | C |"),
    ["A|B", "`x|y`", "C"],
  );
}

function testIncompleteStreamingTableIsNotParsedEarly() {
  assert.equal(parseTableAt(["| A | B |", "| -- | --- |"], 0), null);
}

testStandardTableAndAlignment();
testEscapedAndCodePipesStayInsideCell();
testIncompleteStreamingTableIsNotParsedEarly();
console.log("markdown table tests passed");
