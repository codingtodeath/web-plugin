import pytest
from pydantic import ValidationError

from app.models import BrowserAction
from app.observation import format_accessibility_tree, format_page_context, optimize_accessibility_nodes


def test_observation_alignment_keeps_ids_only_for_actionable_nodes() -> None:
    nodes = [
        {"role": "heading", "name": "商品", "ref": "ax-1", "depth": 1},
        {"role": "StaticText", "name": "商品", "ref": "ax-2", "depth": 2},
        {"role": "button", "name": "加入购物车", "ref": "ax-3", "depth": 2, "disabled": True},
        {"role": "img", "name": "", "depth": 2},
    ]

    optimized = optimize_accessibility_nodes(nodes)
    tree, count = format_accessibility_tree(nodes)

    assert count == len(optimized) == 2
    assert "heading [" not in tree
    assert "button [ax-3]" in tree
    assert "disabled=True" in tree


def test_focusable_native_link_with_overridden_listitem_role_keeps_ref() -> None:
    nodes = [
        {
            "role": "listitem",
            "name": "Code link",
            "ref": "ax-2",
            "depth": 2,
            "focusable": True,
            "level": 1,
        },
        {"role": "StaticText", "name": "Code", "depth": 3},
    ]

    tree, count = format_accessibility_tree(nodes)

    assert count == 2
    assert "listitem [ax-2] 'Code link'" in tree
    assert "focusable=True" in tree


def test_non_focusable_listitem_cannot_smuggle_ref_into_observation() -> None:
    tree, _ = format_accessibility_tree([
        {"role": "listitem", "name": "普通条目", "ref": "ax-8", "depth": 1},
    ])

    assert "[ax-8]" not in tree


def test_frontend_actionable_marker_preserves_future_custom_roles() -> None:
    tree, _ = format_accessibility_tree([
        {"role": "future-widget", "name": "自定义控件", "ref": "ax-81", "actionable": True, "depth": 1},
    ])

    assert "future-widget [ax-81] '自定义控件'" in tree


def test_reduced_action_space_rejects_arbitrary_navigation() -> None:
    with pytest.raises(ValidationError):
        BrowserAction.model_validate({"name": "navigate", "url": "https://example.com"})
    action = BrowserAction.model_validate({"name": "go_back", "reason": "返回结果页"})
    assert action.name == "go_back"


def test_scroll_requires_a_direction() -> None:
    with pytest.raises(ValidationError):
        BrowserAction.model_validate({"name": "scroll"})
    action = BrowserAction.model_validate({"name": "scroll", "direction": "down"})
    assert action.direction == "down"


def test_switch_tab_requires_a_tab_id() -> None:
    with pytest.raises(ValueError, match="requires tab_id"):
        BrowserAction.model_validate({"name": "switch_tab"})
    action = BrowserAction.model_validate({"name": "switch_tab", "tab_id": 42})
    assert action.tab_id == 42


def test_pet_expression_requires_a_supported_expression() -> None:
    with pytest.raises(ValueError, match="requires expression"):
        BrowserAction.model_validate({"name": "pet_expression"})
    with pytest.raises(ValidationError):
        BrowserAction.model_validate({"name": "pet_expression", "expression": "moonwalk"})
    action = BrowserAction.model_validate(
        {"name": "pet_expression", "expression": "wink", "duration_ms": 900}
    )
    assert action.expression == "wink"
    assert action.duration_ms == 900
    assert BrowserAction.model_validate(
        {"name": "pet_expression", "expression": "dance"}
    ).expression == "dance"
    for expression in (
        "relieved", "startled", "mischievous", "drowsy", "dizzy", "grateful"
    ):
        assert BrowserAction.model_validate(
            {"name": "pet_expression", "expression": expression}
        ).expression == expression


def test_soft_node_limit_never_drops_actionable_refs() -> None:
    nodes = [
        {"role": "heading", "name": f"标题 {index}", "depth": 1}
        for index in range(20)
    ] + [
        {"role": "button", "name": f"动作 {index}", "ref": f"ax-{index}", "depth": 1}
        for index in range(6)
    ]

    optimized = optimize_accessibility_nodes(nodes, max_nodes=3)

    assert len(optimized) == 6
    assert [node["ref"] for node in optimized] == [f"ax-{index}" for index in range(6)]


def test_unnamed_focusable_image_ref_is_preserved() -> None:
    tree, count = format_accessibility_tree([
        {"role": "img", "name": "", "ref": "ax-88", "focusable": True, "depth": 1},
    ])

    assert count == 1
    assert "img [ax-88]" in tree


def test_dom_actionable_custom_role_keeps_ref() -> None:
    tree, count = format_accessibility_tree([
        {"role": "generic", "name": "打开菜单", "ref": "ax-77", "dom_actionable": True, "depth": 1},
    ])

    assert count == 1
    assert "generic [ax-77] '打开菜单'" in tree


def test_compression_never_drops_custom_actionable_refs() -> None:
    nodes = [
        {"role": "table", "depth": 0},
        {"role": "row", "depth": 1},
        {"role": "cell", "name": "操作", "depth": 2},
        {"role": "generic", "name": "展开", "ref": "ax-501", "dom_actionable": True, "depth": 3},
        {"role": "StaticText", "name": "重复", "ref": "ax-502", "dom_actionable": True, "depth": 1},
        {"role": "StaticText", "name": "重复", "depth": 1},
    ]

    tree, _ = format_accessibility_tree(nodes)

    assert "generic [ax-501] '展开'" in tree
    assert "text [ax-502] '重复'" in tree


def test_semantic_table_is_compacted_to_markdown_and_keeps_controls() -> None:
    nodes = [
        {"role": "table", "name": "价格", "depth": 1},
        {"role": "row", "depth": 2},
        {"role": "columnheader", "name": "商品", "depth": 3},
        {"role": "columnheader", "name": "价格", "depth": 3},
        {"role": "row", "depth": 2},
        {"role": "cell", "name": "咖啡", "depth": 3},
        {"role": "cell", "name": "¥20", "depth": 3},
        {"role": "button", "name": "购买", "ref": "ax-9", "depth": 4},
    ]

    tree, count = format_accessibility_tree(nodes)

    assert "| 商品 | 价格 |" in tree
    assert "| --- | --- |" in tree
    assert "| 咖啡 | ¥20 购买 |" in tree
    assert "button [ax-9] '购买'" in tree
    assert count == 3


def test_row_header_table_is_transposed_like_agent_occam() -> None:
    nodes = [
        {"role": "table", "depth": 0},
        {"role": "row", "depth": 1},
        {"role": "rowheader", "name": "姓名", "depth": 2},
        {"role": "cell", "name": "小明", "depth": 2},
        {"role": "row", "depth": 1},
        {"role": "rowheader", "name": "年龄", "depth": 2},
        {"role": "cell", "name": "18", "depth": 2},
    ]

    page, _ = format_page_context({"nodes": nodes, "url": "https://example.com"})

    assert "| 姓名 | 年龄 |" in page["accessibility_tree"]
    assert "| 小明 | 18 |" in page["accessibility_tree"]
    assert page["full_page"] is True
    assert page["source"] == "aligned_full_accessibility_tree"


def test_description_list_terms_and_details_are_merged() -> None:
    nodes = [
        {"role": "DescriptionList", "depth": 0},
        {"role": "DescriptionListTerm", "name": "作者", "depth": 1},
        {"role": "DescriptionListDetail", "name": "小明", "depth": 1},
        {"role": "DescriptionListDetail", "name": "编辑", "depth": 1},
        {"role": "DescriptionListTerm", "name": "主页", "depth": 1},
        {"role": "DescriptionListDetail", "depth": 1},
        {"role": "link", "name": "示例站点", "ref": "ax-12", "depth": 2},
    ]

    tree, count = format_accessibility_tree(nodes)

    assert "作者: 小明; 编辑" in tree
    assert "主页: 示例站点" in tree
    assert "link [ax-12] '示例站点'" in tree
    assert count == 3


def test_long_article_text_is_not_truncated_per_node() -> None:
    article = "长文章正文" * 2_000
    tree, count = format_accessibility_tree([
        {"role": "paragraph", "name": article, "depth": 2},
    ])

    assert count == 1
    assert article in tree
