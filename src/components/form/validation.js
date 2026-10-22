import { useEffect, useRef, useState } from "react";

/**
 * 필수값 검사
 *   인풋(Input, Select, Textarea, DatePicker)에 panel 과 required 를 주면,
 *   같은 panel 로 등록된 인풋 중 required 인 것을 validatePanel(panel) 이 한 번에 검사한다.
 *
 *   <Input id="projectNm" panel="project" required />
 *   <Select id="statusCd" panel="project" required />
 *
 *   function save() {
 *       if (!validatePanel("project")) return;   // 비어 있으면 알림 + 첫 번째 빈 칸으로 포커스, 빈 칸은 빨간 테두리
 *       ...
 *   }
 */

const panels = new Map();   // panel → Set<{ id, getValue, setInvalid }>

function isEmpty(value) {
    return value === undefined || value === null || String(value).trim() === "";
}

// 인풋 컴포넌트에서 사용 : panel 에 등록하고, 검사 실패 표시(invalid)를 돌려준다
export function useRequired({ panel, required, id, value }) {
    const [invalid, setInvalid] = useState(false);
    const valueRef = useRef(value);
    valueRef.current = value;   // 검사 시점의 최신 값을 읽기 위해 매 렌더마다 갱신

    useEffect(() => {
        if (!panel || !required) return;

        const entry = { id, getValue: () => valueRef.current, setInvalid };
        if (!panels.has(panel)) panels.set(panel, new Set());
        panels.get(panel).add(entry);

        return () => {
            panels.get(panel)?.delete(entry);
            if (panels.get(panel)?.size === 0) panels.delete(panel);
        };
    }, [panel, required, id]);

    return { invalid, clearInvalid: () => setInvalid(false) };
}

// 같은 panel 의 필수 인풋이 모두 채워져 있으면 true
export function validatePanel(panel, message = "필수값을 입력해주세요.") {
    const entries = [...(panels.get(panel) ?? [])];
    const emptyEntries = entries.filter((entry) => isEmpty(entry.getValue()));

    entries.forEach((entry) => entry.setInvalid(emptyEntries.includes(entry)));

    if (emptyEntries.length === 0) {
        return true;
    }

    // 화면에서 가장 위에 있는 빈 칸으로 포커스
    const elements = emptyEntries
        .map((entry) => entry.id && document.getElementById(entry.id))
        .filter(Boolean)
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

    alert(message);
    elements[0]?.focus();
    return false;
}
