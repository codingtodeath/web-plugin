(function exposeMarkdownList(scope) {
  function marker(line) {
    const ordered = String(line || "").match(/^(\s*)(\d+)\.\s+(.+)$/);
    if (ordered) {
      return {
        ordered: true,
        indent: ordered[1].length,
        number: Number(ordered[2]),
        content: ordered[3],
      };
    }
    const unordered = String(line || "").match(/^(\s*)[-*]\s+(.+)$/);
    if (!unordered) return null;
    return {
      ordered: false,
      indent: unordered[1].length,
      number: null,
      content: unordered[2],
    };
  }

  function parseListAt(lines, startIndex) {
    const first = marker(lines[startIndex]);
    if (!first) return null;
    const items = [];
    let index = startIndex;

    while (index < lines.length) {
      const current = marker(lines[index]);
      if (!current || current.ordered !== first.ordered) break;
      const parts = [current.content.trim()];
      const item = { number: current.number, content: "" };
      index += 1;

      while (index < lines.length) {
        const line = String(lines[index] || "");
        const nextMarker = marker(line);
        if (nextMarker?.ordered === first.ordered) break;

        if (!line.trim()) {
          let lookahead = index + 1;
          while (lookahead < lines.length && !String(lines[lookahead] || "").trim()) {
            lookahead += 1;
          }
          const following = marker(lines[lookahead]);
          if (following?.ordered === first.ordered) {
            index = lookahead;
            break;
          }
          index = lookahead;
          item.content = parts.join(" ");
          items.push(item);
          return { ordered: first.ordered, start: first.number, items, nextIndex: index };
        }

        const continuation = line.match(/^(\s+)(.+)$/);
        if (!continuation || continuation[1].length <= current.indent) {
          item.content = parts.join(" ");
          items.push(item);
          return { ordered: first.ordered, start: first.number, items, nextIndex: index };
        }
        parts.push(continuation[2].trim());
        index += 1;
      }

      item.content = parts.join(" ");
      items.push(item);
    }

    return {
      ordered: first.ordered,
      start: first.number,
      items,
      nextIndex: index,
    };
  }

  const api = { marker, parseListAt };
  scope.SuperWebMarkdownList = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
}(typeof self !== "undefined" ? self : globalThis));
