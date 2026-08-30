import json

import pytest

from app.agent import (
    STREAM_SYSTEM_PROMPT,
    SYSTEM_PROMPT,
    _parse_stream_action_decision,
    parse_decision,
    validate_loop_review_decision,
)


def test_parse_answer_from_code_fence() -> None:
    decision = parse_decision(
        '```json\n{"type":"answer","page_summary":"问候页面","reason":"可以直接回答",'
        '"highlight":[],"answer":"你好"}\n```'
    )
    assert decision.type == "answer"
    assert decision.answer == "你好"


def test_parse_click_action() -> None:
    decision = parse_decision(
        '{"type":"action","page_summary":"搜索结果页","reason":"打开搜索结果",'
        '"highlight":["e3"],"action":{"name":"click","ref":"e3"}}'
    )
    assert decision.type == "action"
    assert decision.action is not None
    assert decision.action.ref == "e3"
    assert decision.action.reason == "打开搜索结果"
    assert len(decision.actions) == 1


def test_parse_five_action_batch_and_collect_all_highlights() -> None:
    actions = [
        {"name": "type", "ref": f"e{index}", "text": str(index), "press_enter": False, "reason": f"字段 {index}"}
        for index in range(1, 6)
    ]
    decision = parse_decision(
        '{"type":"action","page_summary":"表单页","reason":"填写五个字段","highlight":[],"actions":'
        + json.dumps(actions, ensure_ascii=False)
        + "}"
    )
    assert len(decision.actions) == 5
    assert decision.action == decision.actions[0]
    assert decision.highlight == ["e1", "e2", "e3", "e4", "e5"]


def test_reject_action_batch_larger_than_five() -> None:
    actions = [
        {"name": "click", "ref": f"e{index}", "reason": "点击"}
        for index in range(1, 7)
    ]
    with pytest.raises(ValueError, match="at most 5"):
        parse_decision(
            '{"type":"action","page_summary":"页面","reason":"动作过多","highlight":[],"actions":'
            + json.dumps(actions, ensure_ascii=False)
            + "}"
        )


def test_reject_type_without_text() -> None:
    with pytest.raises(ValueError):
        parse_decision(
            '{"type":"action","page_summary":"搜索页","reason":"输入查询",'
            '"highlight":["e2"],"action":{"name":"type","ref":"e2"}}'
        )


def test_parse_note_and_file_actions() -> None:
    note = parse_decision(
        '{"type":"action","page_summary":"结果页","reason":"保存长程线索",'
        '"highlight":[],"action":{"name":"note_write","key":"候选结果","content":"已找到三个候选项"}}'
    )
    assert note.action is not None
    assert note.action.name == "note_write"

    update = parse_decision(
        '{"type":"action","page_summary":"结果页","reason":"整理交付物",'
        '"highlight":[],"action":{"name":"file_update","file_id":"owned-1","content":"新版"}}'
    )
    assert update.action is not None
    assert update.action.file_mode == "overwrite"


def test_legacy_pet_action_is_migrated_out_of_browser_actions() -> None:
    decision = parse_decision(
        '{"type":"action","page_summary":"无需操作网页","reason":"响应用户互动请求",'
        '"highlight":[],"action":{"name":"pet_expression","expression":"shy","duration_ms":1400}}'
    )
    assert decision.type == "answer"
    assert decision.action is None
    assert decision.actions == []
    assert decision.pet[0].expression == "shy"
    assert decision.pet[0].duration_ms == 1400

    streamed = _parse_stream_action_decision(
        '{"page_summary":"无需操作网页","reason":"响应用户互动请求","highlight":[],'
        '"actions":[{"name":"pet_expression","expression":"wink","duration_ms":800}]}'
    )
    assert streamed.type == "answer"
    assert streamed.actions == []
    assert streamed.pet[0].expression == "wink"


def test_pet_cues_are_independent_from_the_five_browser_action_limit() -> None:
    pet = [
        {"expression": expression, "duration_ms": 1000}
        for expression in [
            "shy", "wave", "hug", "cat", "cry", "smug", "celebrate",
            "relieved", "startled", "mischievous", "drowsy", "dizzy", "grateful",
        ]
    ]
    decision = parse_decision(json.dumps({
        "type": "answer",
        "page_summary": "无需操作网页",
        "reason": "按顺序展示表情",
        "highlight": [],
        "pet": pet,
        "answer": "开始展示。",
    }, ensure_ascii=False))
    assert decision.actions == []
    assert [cue.expression for cue in decision.pet] == [
        "shy", "wave", "hug", "cat", "cry", "smug", "celebrate",
        "relieved", "startled", "mischievous", "drowsy", "dizzy", "grateful",
    ]


def test_browser_action_can_carry_a_pet_cue() -> None:
    decision = parse_decision(
        '{"type":"action","page_summary":"表单","reason":"继续填写","highlight":["e2"],'
        '"actions":[{"name":"type","ref":"e2","text":"内容","press_enter":false,'
        '"pet":{"expression":"determined","duration_ms":900}}]}'
    )
    assert decision.action is not None
    assert decision.action.name == "type"
    assert decision.action.pet is not None
    assert decision.action.pet.expression == "determined"


def test_pet_cue_can_carry_a_short_generated_caption() -> None:
    decision = parse_decision(
        '{"type":"answer","page_summary":"已找到结果","reason":"可以回答",'
        '"highlight":[],"pet":[{"expression":"happy","duration_ms":900,'
        '"caption":"找到啦","reason":"分享进展"}],"answer":"完成"}'
    )
    assert decision.pet[0].caption == "找到啦"
    for prompt in (SYSTEM_PROMPT, STREAM_SYSTEM_PROMPT):
        assert "pet.caption" in prompt
        assert "内置短句随机轮换" in prompt


def test_action_decision_can_carry_non_terminal_prelude_pet_cues() -> None:
    payload = {
        "type": "action",
        "page_summary": "搜索首页",
        "reason": "先挥手再搜索",
        "highlight": ["e2"],
        "pet": [{"expression": "wave", "duration_ms": 1000}],
        "actions": [{
            "name": "type",
            "ref": "e2",
            "text": "Hollow Knight",
            "press_enter": True,
        }],
    }
    for decision in (
        parse_decision(json.dumps(payload, ensure_ascii=False)),
        _parse_stream_action_decision(json.dumps(
            {key: value for key, value in payload.items() if key != "type"},
            ensure_ascii=False,
        )),
    ):
        assert decision.type == "action"
        assert len(decision.actions) == 1
        assert decision.pet[0].expression == "wave"
        assert decision.pet[0].duration_ms == 1000


def test_explicit_pet_requests_are_page_independent() -> None:
    for prompt in (SYSTEM_PROMPT, STREAM_SYSTEM_PROMPT):
        assert "独立于浏览器动作" in prompt
        assert "不得" in prompt and "pet_expression" in prompt
        assert "不占 actions 的 1–5 个限额" in prompt
        assert "约一秒" in prompt and "1000" in prompt
        assert "同时包含表情与网页或工作区操作" in prompt
        assert "必须返回 action 决策" in prompt or "必须使用 ACTION" in prompt
        assert "不会结束任务" in prompt
        assert "ANSWER 是终止性决策" in prompt
        assert "不得用 ANSWER 承诺" in prompt or "不得在 ANSWER 中承诺" in prompt


def test_loop_review_accepts_only_explicit_verdicts() -> None:
    loop = parse_decision(
        '{"type":"answer","page_summary":"循环复核","reason":"页面未变化",'
        '"highlight":[],"answer":" loop "}'
    )
    assert validate_loop_review_decision(loop).answer == "LOOP"

    invalid = parse_decision(
        '{"type":"answer","page_summary":"循环复核","reason":"不明确",'
        '"highlight":[],"answer":"可能是"}'
    )
    with pytest.raises(ValueError):
        validate_loop_review_decision(invalid)
