import { memo } from "react";
import { NodeResizer } from "@xyflow/react";
import { useErd } from "@/components/erd/ErdContext.jsx";
import { SUBJECT_COLORS } from "@/js/erd/const.js";

function withAlpha(hex, alpha) {
    const value = hex.replace('#', '');
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * 주제 영역 : 관련 테이블을 묶는 배경색 박스
 *   - 제목 줄을 잡고 끌면 박스와 그 안의 테이블이 같이 움직이고, 선택하면 가장자리로 크기를 바꿀 수 있다
 *   - 박스 안쪽 빈 곳은 이벤트를 받지 않는다 (CSS) : 그 위에서도 화면 이동 / 테이블 선택이 그대로 된다
 */
function SubjectNode({ id, data, selected }) {
    const { updateSubject, removeSubject, beginEdit } = useErd();

    return (
        <>
            <NodeResizer
                isVisible={selected}
                minWidth={240}
                minHeight={160}
                onResizeStart={beginEdit}
                lineClassName="erd-resize-line"
                handleClassName="erd-resize-handle"
            />
            <div
                className={"erd-subject" + (selected ? " selected" : "") + (data.compare ? " cmp" : "")}
                style={{ background: withAlpha(data.color, 0.13), borderColor: withAlpha(data.color, 0.9), ...(data.compare ? { '--cmp': data.compare.color } : {}) }}
            >
                {/* 머지 때 양쪽이 다르게 바꾼 주제 영역 : 어느 브랜치 것인지 색과 이름으로 표시 */}
                {data.compare && (
                    <div className="erd-cmp-badge">
                        <span>⎇ {data.compare.label}</span>
                        <button type="button" className="nodrag nopan erd-cmp-apply" onClick={data.compare.onApply}>이 쪽 적용</button>
                    </div>
                )}
                <div className="erd-subject-head" style={{ background: withAlpha(data.color, 0.38) }}>
                    <input
                        className="nodrag nopan erd-in erd-subject-name"
                        value={data.name}
                        placeholder="주제 영역 이름"
                        onChange={(e) => updateSubject(id, { name: e.target.value }, 'name')}
                    />
                    <div className="erd-swatches nodrag nopan">
                        {SUBJECT_COLORS.map((color) => (
                            <button
                                key={color}
                                type="button"
                                title="색 변경"
                                className={color === data.color ? "on" : ""}
                                style={{ background: color }}
                                onClick={() => updateSubject(id, { color }, 'color')}
                            />
                        ))}
                    </div>
                    <button
                        type="button"
                        className="nodrag nopan erd-col-del"
                        title="주제 영역 삭제 (안의 테이블은 그대로 남습니다)"
                        onClick={() => removeSubject(id)}
                    >×</button>
                </div>
            </div>
        </>
    );
}

export default memo(SubjectNode);
