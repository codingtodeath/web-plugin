import re
from typing import Any


INTERACTIVE_ROLES = {
    "button", "link", "textbox", "searchbox", "checkbox", "radio", "combobox",
    "listbox", "option", "menuitem", "menuitemcheckbox", "menuitemradio", "tab",
    "switch", "slider", "spinbutton", "treeitem",
}
ROLE_REPLACEMENTS = {
    "statictext": "text",
    "labeltext": "text",
    "inlinetextbox": "text",
    "genericcontainer": "group",
    "rootwebarea": "page",
}
RETAINED_PROPERTIES = (
    "required", "disabled", "checked", "selected", "focusable", "valuemin", "valuemax", "valuetext",
)
FOCUSABLE_FALLBACK_EXCLUDED_ROLES = {"page", "rootwebarea", "webarea", "iframe"}
TABLE_ROLES = {"table", "layouttable"}
ROW_ROLES = {"row", "layouttablerow"}
CELL_ROLES = {"cell", "gridcell", "columnheader", "rowheader", "layouttablecell"}


def _clean_text(value: Any, limit: int | None = None) -> str:
    text = str(value or "").replace("\xa0", " ")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    cleaned = re.sub(r"\s+", " ", text).strip()
    return cleaned[:limit] if limit is not None else cleaned


def _is_actionable(role: str, raw: dict[str, Any]) -> bool:
    return raw.get("actionable") is True or raw.get("dom_actionable") is True or role in INTERACTIVE_ROLES or (
        raw.get("focusable") is True
        and role not in FOCUSABLE_FALLBACK_EXCLUDED_ROLES
    )


def _normalize_node(raw: dict[str, Any]) -> dict[str, Any]:
    raw_role = _clean_text(raw.get("role"), 60).lower() or "group"
    role = ROLE_REPLACEMENTS.get(raw_role, raw_role)
    node: dict[str, Any] = {
        "role": role,
        "depth": max(0, min(64, int(raw.get("depth") or 0))),
    }
    name = _clean_text(raw.get("name"))
    description = _clean_text(raw.get("description"))
    ref = _clean_text(raw.get("ref"), 80) if _is_actionable(role, raw) else ""
    if name:
        node["name"] = name
    if description and description != name:
        node["description"] = description
    if ref:
        node["ref"] = ref
    for key in RETAINED_PROPERTIES:
        value = raw.get(key)
        if value in (None, "", []):
            continue
        if value is False and key in {"required", "disabled"}:
            continue
        node[key] = value
    if raw.get("value") not in (None, "") and role in {
        "textbox", "searchbox", "combobox", "slider", "spinbutton",
    }:
        node["value"] = _clean_text(raw["value"], 1_000)
    return node


def _subtree_end(nodes: list[dict[str, Any]], start: int) -> int:
    depth = nodes[start]["depth"]
    end = start + 1
    while end < len(nodes) and nodes[end]["depth"] > depth:
        end += 1
    return end


def _cell_text(nodes: list[dict[str, Any]], start: int, end: int) -> str:
    values: list[str] = []
    for node in nodes[start:end]:
        for key in ("name", "description"):
            value = _clean_text(node.get(key))
            if value and not any(value == previous or value in previous for previous in values):
                values.append(value)
    return " ".join(values)


def _extract_table_rows(segment: list[dict[str, Any]]) -> list[list[tuple[str, str]]]:
    rows: list[list[tuple[str, str]]] = []
    index = 1
    while index < len(segment):
        if segment[index]["role"] not in ROW_ROLES:
            index += 1
            continue
        row_end = _subtree_end(segment, index)
        cells: list[tuple[str, str]] = []
        cell_index = index + 1
        while cell_index < row_end:
            cell = segment[cell_index]
            if cell["role"] not in CELL_ROLES:
                cell_index += 1
                continue
            cell_end = min(_subtree_end(segment, cell_index), row_end)
            cells.append((cell["role"], _cell_text(segment, cell_index, cell_end)))
            cell_index = cell_end
        if cells:
            rows.append(cells)
        index = row_end
    return rows


def _markdown_cell(value: str) -> str:
    return _clean_text(value).replace("|", "\\|") or " "


def _rows_to_markdown(rows: list[list[tuple[str, str]]], *, layout: bool) -> str:
    if not rows:
        return ""
    if (
        len(rows) > 1
        and all(len(row) == 2 and row[0][0] == "rowheader" for row in rows)
    ):
        rows = [
            [("columnheader", row[0][1]) for row in rows],
            [("cell", row[1][1]) for row in rows],
        ]

    width = max(len(row) for row in rows)
    values = [[_markdown_cell(cell[1]) for cell in row] + [" "] * (width - len(row)) for row in rows]
    lines = ["| " + " | ".join(row) + " |" for row in values]
    has_header = not layout and any(role == "columnheader" for role, _ in rows[0])
    if has_header and len(lines) > 1:
        lines.insert(1, "| " + " | ".join(["---"] * width) + " |")
    return "\n".join(lines)


def _collapse_tables(nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    collapsed: list[dict[str, Any]] = []
    index = 0
    while index < len(nodes):
        table = nodes[index]
        if table["role"] not in TABLE_ROLES:
            collapsed.append(table)
            index += 1
            continue

        end = _subtree_end(nodes, index)
        segment = nodes[index:end]
        markdown = _rows_to_markdown(
            _extract_table_rows(segment),
            layout=table["role"] == "layouttable",
        )
        if not markdown:
            collapsed.extend(segment)
            index = end
            continue

        collapsed.append({
            "role": "table",
            "depth": table["depth"],
            **({"name": table["name"]} if table.get("name") else {}),
        })
        collapsed.append({
            "role": "table_markdown",
            "depth": table["depth"] + 1,
            "name": markdown,
        })

        # Markdown carries the table's readable values; actionable descendants stay
        # addressable so compacting a table never removes buttons, links or controls.
        for descendant in segment[1:]:
            if descendant.get("ref"):
                collapsed.append({**descendant, "depth": table["depth"] + 1})
        index = end
    return collapsed


def _collapse_description_lists(nodes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    collapsed: list[dict[str, Any]] = []
    index = 0
    while index < len(nodes):
        root = nodes[index]
        if root["role"] != "descriptionlist":
            collapsed.append(root)
            index += 1
            continue

        end = _subtree_end(nodes, index)
        segment = nodes[index:end]
        entries: list[tuple[str, list[str]]] = []
        current_term = ""
        current_details: list[str] = []
        cursor = 1
        while cursor < len(segment):
            item = segment[cursor]
            if item["role"] not in {"descriptionlistterm", "descriptionlistdetail"}:
                cursor += 1
                continue
            item_end = _subtree_end(segment, cursor)
            value = _cell_text(segment, cursor, item_end)
            if item["role"] == "descriptionlistterm":
                if current_term:
                    entries.append((current_term, current_details))
                current_term, current_details = value, []
            elif current_term and value:
                current_details.append(value)
            cursor = item_end
        if current_term:
            entries.append((current_term, current_details))

        if not entries:
            collapsed.extend(segment)
            index = end
            continue
        collapsed.append({"role": "description_list", "depth": root["depth"]})
        for term, details in entries:
            name = f"{term}: {'; '.join(details)}" if details else term
            collapsed.append({"role": "text", "depth": root["depth"] + 1, "name": name})
        for descendant in segment[1:]:
            if descendant.get("ref"):
                collapsed.append({**descendant, "depth": root["depth"] + 1})
        index = end
    return collapsed


def optimize_accessibility_nodes(
    nodes: list[dict[str, Any]],
    *,
    max_nodes: int = 1_000,
) -> list[dict[str, Any]]:
    normalized = [_normalize_node(raw) for raw in nodes]
    normalized = _collapse_tables(normalized)
    normalized = _collapse_description_lists(normalized)
    optimized: list[dict[str, Any]] = []
    recent_text: list[tuple[int, str]] = []

    for node in normalized:
        role = node["role"]
        name = node.get("name", "")
        description = node.get("description", "")
        depth = node["depth"]
        ref = node.get("ref", "")

        if role == "img" and not name and not description and not ref:
            continue
        if not name and not description and not ref and role in {"group", "text", "paragraph"}:
            continue
        if role == "text" and name and not ref:
            if any(previous_name == name and abs(previous_depth - depth) <= 1 for previous_depth, previous_name in recent_text[-4:]):
                continue
        if name and role not in INTERACTIVE_ROLES and role != "table_markdown":
            recent_text.append((depth, name))

        if (
            role == "text"
            and not ref
            and optimized
            and not optimized[-1].get("ref")
            and optimized[-1].get("role") == "text"
            and optimized[-1].get("depth") == depth
        ):
            combined = f"{optimized[-1].get('name', '')} {name}".strip()
            if len(combined) <= 1_000:
                optimized[-1]["name"] = combined
                continue

        optimized.append(node)

    if len(optimized) <= max_nodes:
        return optimized

    # max_nodes is a soft cap. Every actionable ref is mandatory. Remaining
    # slots are filled with nearby context, structural landmarks, then ordinary
    # semantic text, while the final output keeps the original document order.
    mandatory = {index for index, node in enumerate(optimized) if node.get("ref")}
    selected = set(mandatory)
    remaining = max(0, max_nodes - len(selected))
    if remaining:
        near_actions = {
            nearby
            for action_index in mandatory
            for nearby in range(max(0, action_index - 1), min(len(optimized), action_index + 2))
        }
        context_roles = {
            "page", "dialog", "alert", "status", "heading", "form", "navigation",
            "main", "table", "table_markdown", "caption", "list", "listbox",
        }
        priorities: list[list[int]] = [[], [], []]
        for index, node in enumerate(optimized):
            if index in selected:
                continue
            if index in near_actions:
                priorities[0].append(index)
            elif node["role"] in context_roles:
                priorities[1].append(index)
            else:
                priorities[2].append(index)
        for priority in priorities:
            for index in priority:
                if remaining <= 0:
                    break
                selected.add(index)
                remaining -= 1
            if remaining <= 0:
                break
    return [node for index, node in enumerate(optimized) if index in selected]


def format_accessibility_tree(nodes: list[dict[str, Any]], *, max_nodes: int = 1_000) -> tuple[str, int]:
    optimized = optimize_accessibility_nodes(nodes, max_nodes=max_nodes)
    lines: list[str] = []
    for node in optimized:
        indent = "  " * min(node["depth"], 8)
        if node["role"] == "table_markdown":
            lines.extend(f"{indent}{line}" for line in node["name"].splitlines())
            continue
        role = node["role"]
        ref = f" [{node['ref']}]" if node.get("ref") else ""
        name = f" {node['name']!r}" if node.get("name") else ""
        description = f" — {node['description']}" if node.get("description") else ""
        properties = []
        for key in (*RETAINED_PROPERTIES, "value"):
            if key in node:
                properties.append(f"{key}={node[key]!r}")
        suffix = f" ({', '.join(properties)})" if properties else ""
        lines.append(f"{indent}{role}{ref}{name}{description}{suffix}")
    return "\n".join(lines) or "（当前页面没有可用的语义节点）", len(optimized)


def format_page_context(page: dict[str, Any], *, max_nodes: int = 1_000) -> tuple[dict[str, Any], int]:
    raw_nodes = page.get("nodes") or []
    tree, node_count = format_accessibility_tree(raw_nodes, max_nodes=max_nodes)
    return {
        "tab_id": page.get("tab_id"),
        "url": page.get("url", ""),
        "title": page.get("title", ""),
        "viewport": page.get("viewport") or {},
        "full_page": True,
        "accessibility_tree": tree,
        "semantic_node_count": node_count,
        "truncated": bool(page.get("truncated")) or (len(raw_nodes) > max_nodes and node_count >= max_nodes),
        "source": "aligned_full_accessibility_tree",
    }, node_count
