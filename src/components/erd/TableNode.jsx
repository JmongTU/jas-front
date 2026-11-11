import { memo } from "react";
import { Handle, Position } from "@xyflow/react";
import { useErd } from "@/components/erd/ErdContext.jsx";

// 입력창/버튼에 nodrag 를 붙여야 입력하려고 클릭해도 테이블이 끌려가지 않는다
function TableNode({ id, data, selected }) {
    const { updateTable, updateColumn, addColumn, removeColumn, typeListId } = useErd();

    return (
        <div
            className={"erd-table" + (selected ? " selected" : "") + (data.compare ? " cmp" : "")}
            style={data.compare ? { '--cmp': data.compare.color } : undefined}
        >
            {/* 머지 때 위치가 다른 테이블 : 어느 브랜치의 위치인지 색과 이름으로 표시 */}
            {data.compare && (
                <div className="erd-cmp-badge">
                    <span>⎇ {data.compare.label}</span>
                    <button type="button" className="nodrag nopan erd-cmp-apply" onClick={data.compare.onApply}>이 쪽 적용</button>
                </div>
            )}
            {/* 관계선 연결점 : 여기서 다른 테이블로 끌면 이 테이블이 부모, 놓은 테이블이 자식이 된다 */}
            <Handle type="source" position={Position.Left} id="l" className="erd-handle" title="끌어서 다른 테이블과 관계 연결" />
            <Handle type="source" position={Position.Right} id="r" className="erd-handle" title="끌어서 다른 테이블과 관계 연결" />

            <div className="erd-table-head">
                <input
                    className="nodrag nopan erd-in erd-table-name"
                    value={data.physicalName}
                    placeholder="테이블 물리명"
                    onChange={(e) => updateTable(id, { physicalName: e.target.value }, 'physicalName')}
                />
                <input
                    className="nodrag nopan erd-in erd-table-logical"
                    value={data.logicalName}
                    placeholder="논리명(코멘트)"
                    onChange={(e) => updateTable(id, { logicalName: e.target.value }, 'logicalName')}
                />
            </div>

            <div className="erd-col erd-col-label">
                <span className="c-chk">PK</span>
                <span className="c-name">컬럼 물리명</span>
                <span className="c-logical">논리명</span>
                <span className="c-type">타입</span>
                <span className="c-len">길이</span>
                <span className="c-chk">NN</span>
                <span className="c-chk">UQ</span>
                <span className="c-chk">AI</span>
                <span className="c-def">기본값</span>
                <span className="c-del"></span>
            </div>

            {data.columns.map((col) => (
                <div key={col.id} className={"erd-col" + (col.pk ? " is-pk" : "") + (col.fk ? " is-fk" : "")}>
                    <span className="c-chk">
                        <input type="checkbox" className="nodrag nopan" checked={col.pk} disabled={col.fk}
                               title={col.fk ? "관계(FK)로 만들어진 컬럼은 관계 속성에서 정해집니다" : undefined}
                               onChange={(e) => updateColumn(id, col.id, { pk: e.target.checked }, 'pk')} />
                    </span>
                    <input className="nodrag nopan erd-in c-name" value={col.physicalName} placeholder="column_name"
                           onChange={(e) => updateColumn(id, col.id, { physicalName: e.target.value }, 'physicalName')} />
                    <input className="nodrag nopan erd-in c-logical" value={col.logicalName} placeholder="논리명"
                           onChange={(e) => updateColumn(id, col.id, { logicalName: e.target.value }, 'logicalName')} />
                    {/* FK 컬럼의 타입/길이는 부모 키를 따라가고, PK/NN/UQ 는 관계 속성이 정한다 */}
                    <input className="nodrag nopan erd-in c-type" list={typeListId} value={col.type} placeholder="타입" disabled={col.fk}
                           onChange={(e) => updateColumn(id, col.id, { type: e.target.value.toUpperCase() }, 'type')} />
                    <input className="nodrag nopan erd-in c-len" value={col.length} placeholder="200" disabled={col.fk}
                           onChange={(e) => updateColumn(id, col.id, { length: e.target.value }, 'length')} />
                    <span className="c-chk">
                        <input type="checkbox" className="nodrag nopan" checked={col.nn} disabled={col.pk || col.fk}
                               title={col.pk ? "PK 는 항상 NOT NULL" : undefined}
                               onChange={(e) => updateColumn(id, col.id, { nn: e.target.checked }, 'nn')} />
                    </span>
                    <span className="c-chk">
                        <input type="checkbox" className="nodrag nopan" checked={col.uq} disabled={col.fk}
                               onChange={(e) => updateColumn(id, col.id, { uq: e.target.checked }, 'uq')} />
                    </span>
                    <span className="c-chk">
                        <input type="checkbox" className="nodrag nopan" checked={col.ai} disabled={col.fk}
                               onChange={(e) => updateColumn(id, col.id, { ai: e.target.checked }, 'ai')} />
                    </span>
                    <input className="nodrag nopan erd-in c-def" value={col.defaultValue} placeholder="default"
                           onChange={(e) => updateColumn(id, col.id, { defaultValue: e.target.value }, 'defaultValue')} />
                    {col.fk ? (
                        <span className="erd-fk-tag" title="관계(FK)로 만들어진 컬럼 — 관계를 삭제하면 함께 삭제됩니다">FK</span>
                    ) : (
                        <button type="button" className="nodrag nopan erd-col-del" title="컬럼 삭제"
                                onClick={() => removeColumn(id, col.id)}>×</button>
                    )}
                </div>
            ))}

            <button type="button" className="nodrag nopan erd-add-col" onClick={() => addColumn(id)}>＋ 컬럼 추가</button>
        </div>
    );
}

export default memo(TableNode);
