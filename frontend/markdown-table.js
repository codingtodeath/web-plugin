(function exposeMarkdownTable(scope) {
  function isEscaped(text, index) {
    let slashes = 0;
    for (let cursor = index - 1; cursor >= 0 && text[cursor] === "\\"; cursor -= 1) slashes += 1;
    return slashes % 2 === 1;
  }

  function splitTableRow(value) {
    const text = String(value || "").trim();
    if (!text) return [];
    let start = text.startsWith("|") ? 1 : 0;
    let end = text.length;
    if (end > start && text[end - 1] === "|" && !isEscaped(text, end - 1)) end -= 1;

    const cells = [];
    let cell = "";
    let inCode = false;
    for (let index = start; index < end; index += 1) {
      const char = text[index];
      if (char === "\\" && text[index + 1] === "|") {
        cell += "|";
        index += 1;
      } else if (char === "`") {
        inCode = !inCode;
        cell += char;
      } else if (char === "|" && !inCode && !isEscaped(text, index)) {
        cells.push(cell.trim());
        cell = "";
      } else {
        cell += char;
      }
    }
    cells.push(cell.trim());
    return cells;
  }

  function parseDelimiterRow(value) {
    const cells = splitTableRow(value);
    if (!cells.length || cells.some((cell) => !/^:?-{3,}:?$/.test(cell.replace(/\s+/g, "")))) return null;
    return cells.map((cell) => {
      const compact = cell.replace(/\s+/g, "");
      if (compact.startsWith(":") && compact.endsWith(":")) return "center";
      if (compact.endsWith(":")) return "right";
      return "left";
    });
  }

  function parseTableAt(lines, startIndex) {
    const headerLine = String(lines[startIndex] || "");
    const delimiterLine = String(lines[startIndex + 1] || "");
    if (!headerLine.includes("|") || !delimiterLine.includes("|")) return null;
    const header = splitTableRow(headerLine);
    const alignments = parseDelimiterRow(delimiterLine);
    if (!header.length || !alignments || alignments.length !== header.length) return null;

    const rows = [];
    let index = startIndex + 2;
    while (index < lines.length) {
      const line = String(lines[index] || "");
      if (!line.trim() || !line.includes("|")) break;
      const cells = splitTableRow(line).slice(0, header.length);
      while (cells.length < header.length) cells.push("");
      rows.push(cells);
      index += 1;
    }
    return { header, alignments, rows, nextIndex: index };
  }

  const api = { parseDelimiterRow, parseTableAt, splitTableRow };
  scope.SuperWebMarkdownTable = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof window !== "undefined" ? window : globalThis));
