import pytest

from app.planner import _extract_plan


def test_planner_parses_verifiable_steps() -> None:
    plan = _extract_plan(
        '{"summary":"先定位再汇总","steps":['
        '{"id":"locate","title":"定位资料","outcome":"取得三个相关来源"},'
        '{"id":"summarize","title":"汇总结论","outcome":"形成带来源的结论"}]}'
    )
    assert plan.summary == "先定位再汇总"
    assert [step.id for step in plan.steps] == ["locate", "summarize"]


def test_planner_rejects_duplicate_step_ids() -> None:
    with pytest.raises(ValueError, match="必须唯一"):
        _extract_plan(
            '{"summary":"重复步骤","steps":['
            '{"id":"same","title":"第一步","outcome":"成果一"},'
            '{"id":"same","title":"第二步","outcome":"成果二"}]}'
        )
