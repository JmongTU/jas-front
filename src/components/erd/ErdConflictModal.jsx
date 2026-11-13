import { useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import { SUBJECT_COLORS } from "@/js/erd/const.js";

const KIND_LABEL = { TABLE: '테이블', RELATION: '관계', SUBJECT: '주제 영역' };
const STATE_LABEL = { ADD: '추가', MODIFY: '수정', DELETE: '삭제' };

// 테이블 필드(서버가 내려 준 label) → 테이블 속성
const FIELD_KEY = { '테이블명': 'tableNm', '논리명': 'tableLgcNm', '설명': 'tableDc', '이름': 'subjectNm', '색': 'color' };
const FLAGS = [['pkYn', 'PK'], ['nnYn', 'NN'], ['uqYn', 'UQ'], ['aiYn', 'AI']];

const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

// 내용을 객체로 들고 있는 충돌(테이블 / 주제 영역). 관계는 어느 쪽을 쓸지만 고른다
const hasData = (conflict) => conflict.kind !== 'RELATION';

/**
 * 어느 쪽 내용이 공통 조상(base)에서 어떻게 달라졌는지 줄마다 표시한다
 *   fields : 값이 base 와 다르면 changed
 *   items  : base 에 없던 줄은 added, 내용이 바뀐 줄은 changed, base 에는 있는데 없어진 줄은 removed 로 따로 모은다
 */
function diffView(view, base) {
    if (!view) return null;

    const baseFields = new Map((base?.fields ?? []).map((f) => [f.label, f.value]));
    const baseItems = new Map((base?.items ?? []).map((i) => [i.key, i.text]));
    const keys = new Set(view.items.map((i) => i.key));

    return {
        fields: view.fields.map((f) => ({ ...f, changed: !!base && baseFields.get(f.label) !== f.value })),
        itemsLabel: view.itemsLabel,
        items: view.items.map((i) => ({
            ...i,
            mark: !base || !baseItems.has(i.key) ? 'added' : baseItems.get(i.key) !== i.text ? 'changed' : '',
        })),
        removed: (base?.items ?? []).filter((i) => !keys.has(i.key)),
    };
}

// 읽기만 하는 내용 줄들 (관계 결과 미리보기)
function ViewRows({ view }) {
    return (
        <>
            {view.fields.map((f) => (
                <div key={f.label} className="erd-conflict-field">
                    <span className="lb">{f.label}</span>
                    <span className="val">{f.value || '-'}</span>
                </div>
            ))}
            <div className="erd-conflict-items-title">{view.itemsLabel} {view.items.length}개</div>
            {view.items.map((i) => (
                <div key={i.key} className="erd-conflict-item"><span className="mk" /><span className="tx">{i.text}</span></div>
            ))}
        </>
    );
}

/**
 * 양쪽 중 한쪽(현재 브랜치 / 합쳐 들어오는 브랜치) : 공통 조상 대비 달라진 줄 표시 + 줄마다 "가운데 수정 칸으로 가져오기" 버튼
 *   테이블 충돌에서만 줄 단위로 가져올 수 있다 (관계는 통째로 적용만)
 */
function Side({ side, branchName, state, view, base, canPickRows, onPickField, onPickItem, onApplyAll, disabled }) {
    const diff = diffView(view, base);
    const arrow = side === 'OURS' ? '›' : '‹';
    const pickTitle = "가운데 수정 칸으로 가져오기";

    return (
        <div className={"erd-conflict-side " + (side === 'OURS' ? 'left' : 'right')}>
            <div className="erd-conflict-side-head">
                <strong className="erd-conflict-branch" title={`'${branchName}' 브랜치`}>⎇ {branchName}</strong>
                <span className={"erd-conflict-state " + (state ?? '')}>{STATE_LABEL[state] ?? ''}</span>
            </div>

            <div className="erd-conflict-side-body">
                {!diff && <p className="erd-conflict-gone">이 쪽에서는 삭제되었습니다.</p>}
                {diff && (
                    <>
                        {diff.fields.map((f) => (
                            <div key={f.label} className={"erd-conflict-field" + (f.changed ? " changed" : "")}>
                                {canPickRows && FIELD_KEY[f.label] && (
                                    <button type="button" className="erd-conflict-arrow" disabled={disabled} title={pickTitle} onClick={() => onPickField(f.label)}>{arrow}</button>
                                )}
                                <span className="lb">{f.label}</span>
                                <span className="val">{f.label === '색' && f.value && <i className="erd-conflict-swatch" style={{ background: f.value }} />}{f.value || '-'}</span>
                            </div>
                        ))}

                        {diff.itemsLabel && <div className="erd-conflict-items-title">{diff.itemsLabel} {diff.items.length}개</div>}
                        {diff.itemsLabel && diff.items.length === 0 && diff.removed.length === 0 && <div className="erd-conflict-item none">없음</div>}
                        {diff.items.map((i) => (
                            <div key={i.key} className={"erd-conflict-item " + i.mark}>
                                {canPickRows && (
                                    <button type="button" className="erd-conflict-arrow" disabled={disabled} title={pickTitle} onClick={() => onPickItem(i.key)}>{arrow}</button>
                                )}
                                <span className="mk">{i.mark === 'added' ? '+' : i.mark === 'changed' ? '~' : ''}</span>
                                <span className="tx">{i.text}</span>
                            </div>
                        ))}
                        {diff.removed.map((i) => (
                            <div key={i.key} className="erd-conflict-item removed" title="공통 조상에는 있었지만 이 쪽에서 지운 항목">
                                <span className="mk">-</span>
                                <span className="tx">{i.text}</span>
                            </div>
                        ))}
                    </>
                )}
            </div>

            <Button className="erd-btn erd-conflict-pick" disabled={disabled} onClick={onApplyAll}>
                {side === 'OURS' ? `'${branchName}' 전체 적용 ›` : `‹ '${branchName}' 전체 적용`}
            </Button>
        </div>
    );
}

/**
 * 가운데 "수정" 칸 : 최종으로 반영될 내용. 양쪽에서 가져오거나 직접 고칠 수 있고, 아래 "반영" 을 누르기 전에는 아무 데도 적용되지 않는다
 */
function ResultPane({ conflict, draft, oursName, theirsName, disabled, onField, onColumn, onRemoveColumn }) {
    const isTable = conflict.kind === 'TABLE';
    const isSubject = conflict.kind === 'SUBJECT';
    const table = draft?.table;
    const relationView = draft ? (draft.source === 'THEIRS' ? conflict.theirsView : conflict.oursView) : null;

    return (
        <div className={"erd-conflict-side result" + (draft ? " done" : "")}>
            <div className="erd-conflict-side-head">
                <strong>수정 (최종 결과)</strong>
                <span className={"erd-conflict-state result " + (draft?.source ?? '')}>{draft ? (draft.source === 'CUSTOM' ? '직접 수정함' : `'${draft.source === 'OURS' ? oursName : theirsName}' 그대로`) : '아직 정하지 않음'}</span>
            </div>

            <div className="erd-conflict-side-body">
                {!draft && (
                    <p className="erd-conflict-hint">
                        {isTable
                            ? "양옆의 › ‹ 로 줄마다 가져오거나, 아래 '전체 적용' 으로 한쪽을 통째로 가져온 뒤 여기서 고치세요."
                            : isSubject
                                ? "양옆의 › ‹ 로 이름 / 색을 하나씩 가져오거나, 아래 '전체 적용' 으로 한쪽을 가져온 뒤 여기서 고치세요."
                                : "양옆 아래의 '전체 적용' 으로 쓸 쪽을 고르세요."}
                    </p>
                )}

                {draft && isTable && !table && <p className="erd-conflict-gone">삭제됨 — 이 테이블은 결과에서 빠집니다.<br />컬럼을 가져오면 다시 만들어집니다.</p>}

                {draft && isTable && table && (
                    <>
                        <label className="erd-conflict-edit-row">
                            <span className="lb">테이블명</span>
                            <input className="erd-in" value={table.tableNm ?? ''} disabled={disabled} onChange={(e) => onField('tableNm', e.target.value)} />
                        </label>
                        <label className="erd-conflict-edit-row">
                            <span className="lb">논리명</span>
                            <input className="erd-in" value={table.tableLgcNm ?? ''} disabled={disabled} onChange={(e) => onField('tableLgcNm', e.target.value)} />
                        </label>

                        <div className="erd-conflict-items-title">컬럼 {(table.columns ?? []).length}개</div>
                        {(table.columns ?? []).length === 0 && <div className="erd-conflict-item none">없음 — 양옆에서 컬럼을 가져오세요.</div>}
                        {(table.columns ?? []).map((column) => (
                            <div key={column.columnId} className="erd-conflict-col">
                                <div className="erd-conflict-col-main">
                                    <input
                                        className="erd-in c-name" value={column.columnNm ?? ''} placeholder="컬럼명" disabled={disabled}
                                        onChange={(e) => onColumn(column.columnId, { columnNm: e.target.value })}
                                    />
                                    <input
                                        className="erd-in c-type" value={column.dataType ?? ''} placeholder="타입" disabled={disabled}
                                        onChange={(e) => onColumn(column.columnId, { dataType: e.target.value })}
                                    />
                                    <input
                                        className="erd-in c-len" value={column.dataLen ?? ''} placeholder="길이" disabled={disabled}
                                        onChange={(e) => onColumn(column.columnId, { dataLen: e.target.value })}
                                    />
                                    <button type="button" className="erd-col-del" disabled={disabled} title="이 컬럼 빼기" onClick={() => onRemoveColumn(column.columnId)}>×</button>
                                </div>
                                <div className="erd-conflict-col-flags">
                                    {FLAGS.map(([key, label]) => (
                                        <button
                                            key={key} type="button" disabled={disabled}
                                            className={"erd-conflict-flag" + (column[key] === 'Y' ? " on" : "")}
                                            onClick={() => onColumn(column.columnId, { [key]: column[key] === 'Y' ? 'N' : 'Y' })}
                                        >{label}</button>
                                    ))}
                                    {column.fkYn === 'Y' && <span className="erd-conflict-flag fk">FK</span>}
                                </div>
                            </div>
                        ))}
                    </>
                )}

                {draft && isSubject && table && (
                    <>
                        <label className="erd-conflict-edit-row">
                            <span className="lb">이름</span>
                            <input className="erd-in" value={table.subjectNm ?? ''} disabled={disabled} onChange={(e) => onField('subjectNm', e.target.value)} />
                        </label>
                        <div className="erd-conflict-edit-row">
                            <span className="lb">색</span>
                            <div className="erd-conflict-palette">
                                {SUBJECT_COLORS.map((color) => (
                                    <button
                                        key={color} type="button" disabled={disabled} title={color}
                                        className={color === table.color ? "on" : ""} style={{ background: color }}
                                        onClick={() => onField('color', color)}
                                    />
                                ))}
                            </div>
                        </div>
                    </>
                )}

                {draft && !isTable && !isSubject && (relationView ? <ViewRows view={relationView} /> : <p className="erd-conflict-gone">삭제됨 — 이 관계는 결과에서 빠집니다.</p>)}
            </div>
        </div>
    );
}

/**
 * 머지 충돌 해결
 *   - 왼쪽 목록에서 충돌 항목(테이블 / 관계)을 고르면, 현재 브랜치 | 수정 | 합쳐 들어오는 브랜치 를 나란히 보여 준다
 *   - "전체 적용" 은 그 쪽 내용을 가운데 수정 칸에 통째로 채워 넣을 뿐이고, › ‹ 로 줄(컬럼) 단위로 가져오거나 가운데 칸에서 직접 고칠 수도 있다
 *   - 모든 항목을 정하고 "반영" 을 눌러야 합친 결과가 화면에 올라간다 (취소하면 아무것도 바뀌지 않는다)
 *   draft : { source : 'OURS' | 'THEIRS' | 'CUSTOM', table : 테이블 객체 | null }  (관계는 source 만 쓴다)
 */
export default function ErdConflictModal({ conflicts, oursName, theirsName, busy, onConfirm, onCancel }) {
    const [selectedId, setSelectedId] = useState(conflicts[0]?.id ?? null);
    const [drafts, setDrafts] = useState({});

    const selected = conflicts.find((c) => c.id === selectedId) ?? conflicts[0];
    const resolved = conflicts.filter((c) => drafts[c.id]).length;
    const allResolved = resolved === conflicts.length;

    const dataOf = (c, side) => (side === 'OURS' ? c.oursData : c.theirsData);

    const setDraft = (id, draft) => setDrafts((cur) => ({ ...cur, [id]: draft }));

    // 한쪽을 통째로 가져온다 (삭제한 쪽이면 table 이 null = 결과에서 삭제)
    const applyAll = (c, side) => setDraft(c.id, { source: side, table: hasData(c) ? clone(dataOf(c, side) ?? null) : null });

    // 가운데 칸을 고친다 : 아직 정하지 않았으면 내 것을 바탕으로, 삭제 상태면 남은 쪽 테이블의 머리 정보에 컬럼 없이 시작한다
    const edit = (c, change) => {
        const draft = drafts[c.id];
        let table;
        if (draft?.table) table = clone(draft.table);
        else if (!draft && c.oursData) table = clone(c.oursData);
        else table = c.kind === 'TABLE' ? { ...clone(c.oursData ?? c.theirsData), columns: [] } : clone(c.oursData ?? c.theirsData);

        change(table);
        setDraft(c.id, { source: 'CUSTOM', table });
    };

    const pickField = (c, side, label) => {
        const source = dataOf(c, side);
        const key = FIELD_KEY[label];
        if (source && key) edit(c, (table) => { table[key] = source[key] ?? ''; });
    };

    const pickColumn = (c, side, columnId) => {
        const column = (dataOf(c, side)?.columns ?? []).find((col) => col.columnId === columnId);
        if (!column) return;
        edit(c, (table) => {
            const index = table.columns.findIndex((col) => col.columnId === columnId);
            if (index >= 0) table.columns[index] = clone(column);   // 같은 컬럼은 그 자리에서 바꾼다
            else table.columns.push(clone(column));
        });
    };

    const changeColumn = (c, columnId, patch) => edit(c, (table) => {
        table.columns = table.columns.map((col) => (col.columnId === columnId ? { ...col, ...patch } : col));
    });

    const removeColumn = (c, columnId) => edit(c, (table) => {
        table.columns = table.columns.filter((col) => col.columnId !== columnId);
    });

    // 정한 결과에 비어 있는 이름이 있으면 반영하지 않는다
    const invalid = conflicts.some((c) => {
        const table = drafts[c.id]?.table;
        if (!table) return false;
        if (c.kind === 'SUBJECT') return !(table.subjectNm ?? '').trim();
        return !(table.tableNm ?? '').trim() || (table.columns ?? []).some((col) => !(col.columnNm ?? '').trim());
    });

    const confirm = () => {
        const resolutions = {};
        conflicts.forEach((c) => {
            const draft = drafts[c.id];
            resolutions[c.id] = draft.source === 'CUSTOM' ? draft.table : draft.source;
        });
        onConfirm(resolutions);
    };

    return (
        <div className="erd-confirm-backdrop conflict">
            <div className="erd-conflict" role="dialog" aria-label="충돌 해결">
                <div className="erd-conflict-head">
                    <strong>충돌 해결</strong>
                    <span className="route">'{theirsName}' → '{oursName}'</span>
                    <span className={"count" + (allResolved ? " done" : "")}>{conflicts.length}건 중 {resolved}건 정함</span>
                </div>

                <div className="erd-conflict-body">
                    <ul className="erd-conflict-list">
                        {conflicts.map((c) => (
                            <li
                                key={c.id}
                                className={(c.id === selected?.id ? "selected " : "") + (drafts[c.id] ? "resolved" : "")}
                                onClick={() => setSelectedId(c.id)}
                            >
                                <span className="kind">{KIND_LABEL[c.kind] ?? c.kind}</span>
                                <span className="nm" title={c.name}>{c.name}</span>
                                <span className="st">{drafts[c.id] ? (drafts[c.id].source === 'CUSTOM' ? '수정' : drafts[c.id].source === 'OURS' ? oursName : theirsName) : '미정'}</span>
                            </li>
                        ))}
                    </ul>

                    {selected && (
                        <div className="erd-conflict-detail">
                            <p className="erd-conflict-guide">
                                같은 {KIND_LABEL[selected.kind] ?? '항목'}을(를) 양쪽에서 다르게 고쳤습니다. 가운데 <b>수정</b> 칸이 최종 결과이고, 아래 <b>반영</b>을 눌러야 적용됩니다. 표시된 줄이 공통 조상 대비 달라진 부분입니다.
                            </p>
                            <div className="erd-conflict-cols">
                                <Side
                                    side="OURS"
                                    branchName={oursName}
                                    state={selected.ours}
                                    view={selected.oursView}
                                    base={selected.baseView}
                                    canPickRows={hasData(selected)}
                                    disabled={busy}
                                    onPickField={(label) => pickField(selected, 'OURS', label)}
                                    onPickItem={(key) => pickColumn(selected, 'OURS', key)}
                                    onApplyAll={() => applyAll(selected, 'OURS')}
                                />
                                <ResultPane
                                    conflict={selected}
                                    draft={drafts[selected.id]}
                                    oursName={oursName}
                                    theirsName={theirsName}
                                    disabled={busy}
                                    onField={(key, value) => edit(selected, (table) => { table[key] = value; })}
                                    onColumn={(columnId, patch) => changeColumn(selected, columnId, patch)}
                                    onRemoveColumn={(columnId) => removeColumn(selected, columnId)}
                                />
                                <Side
                                    side="THEIRS"
                                    branchName={theirsName}
                                    state={selected.theirs}
                                    view={selected.theirsView}
                                    base={selected.baseView}
                                    canPickRows={hasData(selected)}
                                    disabled={busy}
                                    onPickField={(label) => pickField(selected, 'THEIRS', label)}
                                    onPickItem={(key) => pickColumn(selected, 'THEIRS', key)}
                                    onApplyAll={() => applyAll(selected, 'THEIRS')}
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div className="erd-conflict-foot">
                    <Button className="erd-btn" disabled={busy} onClick={() => setDrafts(Object.fromEntries(conflicts.map((c) => [c.id, { source: 'OURS', table: hasData(c) ? clone(c.oursData ?? null) : null }])))}>모두 '{oursName}' 적용</Button>
                    <Button className="erd-btn" disabled={busy} onClick={() => setDrafts(Object.fromEntries(conflicts.map((c) => [c.id, { source: 'THEIRS', table: hasData(c) ? clone(c.theirsData ?? null) : null }])))}>모두 '{theirsName}' 적용</Button>
                    <span className="spacer" />
                    <Button className="erd-btn" disabled={busy} onClick={onCancel}>취소</Button>
                    <Button
                        className="erd-btn erd-btn-save"
                        disabled={busy || !allResolved || invalid}
                        title={!allResolved ? "모든 충돌을 정해야 반영할 수 있습니다" : invalid ? "이름이 비어 있는 곳이 있습니다" : "수정 칸의 내용대로 합친 결과를 화면에 올립니다 (저장해야 기록)"}
                        onClick={confirm}
                    >반영</Button>
                </div>
            </div>
        </div>
    );
}
