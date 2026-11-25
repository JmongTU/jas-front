import { useMemo, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import ErdDiffCanvas from "@/components/erd/ErdDiffCanvas.jsx";
import { markView } from "@/js/erd/diff.js";

const KIND_LABEL = { TABLE: '테이블', RELATION: '관계', SUBJECT: '주제 영역' };
const STATE_LABEL = { ADD: '추가', MODIFY: '수정', MOVE: '이동', DELETE: '삭제' };
const STATE_ORDER = { ADD: 0, MODIFY: 1, DELETE: 2, MOVE: 3 };

function Pane({ title, view, emptyText }) {
    return (
        <div className="erd-conflict-side compare">
            <div className="erd-conflict-side-head"><strong>{title}</strong></div>
            <div className="erd-conflict-side-body">
                {!view && <p className="erd-conflict-gone">{emptyText}</p>}
                {view && (
                    <>
                        {view.fields.map((f) => (
                            <div key={f.label} className={"erd-conflict-field" + (f.changed ? " changed" : "")}>
                                <span className="lb">{f.label}</span>
                                <span className="val">{f.label === '색' && f.value && <i className="erd-conflict-swatch" style={{ background: f.value }} />}{f.value || '-'}</span>
                            </div>
                        ))}
                        {view.itemsLabel && <div className="erd-conflict-items-title">{view.itemsLabel} {view.items.length}개</div>}
                        {view.itemsLabel && view.items.length === 0 && <div className="erd-conflict-item none">없음</div>}
                        {view.items.map((i) => (
                            <div key={i.key} className={"erd-conflict-item " + i.mark}>
                                <span className="mk">{i.mark === 'added' ? '+' : i.mark === 'removed' ? '-' : i.mark === 'changed' ? '~' : ''}</span>
                                <span className="tx">{i.text}</span>
                            </div>
                        ))}
                    </>
                )}
            </div>
        </div>
    );
}

const label = (commit) => `v${commit.version}${commit.memo ? ` · ${commit.memo}` : ''}`;

/**
 * 두 커밋 비교 : 이전(from) → 이후(to) 사이에 달라진 테이블 / 관계 / 주제 영역을 보여 준다 (읽기 전용)
 *   왼쪽 목록에서 항목을 고르면 오른쪽에 이전 / 이후 내용을 나란히 보여 주고, 달라진 줄에 색을 입힌다
 */
export default function ErdCompareModal({ from, to, note, changes, fromSnapshot, toSnapshot, loading, onClose }) {
    const [selectedKey, setSelectedKey] = useState(null);
    const [kindFilter, setKindFilter] = useState('ALL');
    const [view, setView] = useState('erd');          // 'erd' = 두 ERD 를 나란히, 'detail' = 항목별 상세(컬럼 목록) 비교
    const [focus, setFocus] = useState(null);          // ERD 보기에서 목록에서 고른 항목으로 이동시키는 신호

    const sorted = useMemo(
        () => [...(changes ?? [])].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]),
        [changes],
    );
    const visible = kindFilter === 'ALL' ? sorted : sorted.filter((c) => c.kind === kindFilter);
    const selected = visible.find((c) => `${c.kind}:${c.id}` === selectedKey) ?? visible[0] ?? null;

    const count = (predicate) => (changes ?? []).filter(predicate).length;
    const kinds = ['TABLE', 'RELATION', 'SUBJECT'].filter((kind) => count((c) => c.kind === kind) > 0);

    const fromView = selected ? markView(selected.fromView, selected.toView, 'from') : null;
    const toView = selected ? markView(selected.toView, selected.fromView, 'to') : null;

    return (
        <div className="erd-confirm-backdrop conflict">
            <div className="erd-conflict" role="dialog" aria-label="커밋 비교">
                <div className="erd-conflict-head">
                    <strong>커밋 비교</strong>
                    <span className="route">{label(from)} → {label(to)}</span>
                    {!loading && (
                        <span className="erd-compare-summary">
                            {['ADD', 'MODIFY', 'MOVE', 'DELETE'].map((state) => (
                                count((c) => c.state === state) > 0 && (
                                    <em key={state} className={"erd-compare-chip " + state}>{STATE_LABEL[state]} {count((c) => c.state === state)}</em>
                                )
                            ))}
                        </span>
                    )}
                    <div className="erd-compare-tabs">
                        <button type="button" className={view === 'erd' ? "on" : ""} onClick={() => setView('erd')}>ERD 보기</button>
                        <button type="button" className={view === 'detail' ? "on" : ""} onClick={() => setView('detail')}>상세 보기</button>
                    </div>
                    <button type="button" className="erd-col-del erd-compare-close" title="닫기" onClick={onClose}>×</button>
                </div>

                {loading && <div className="erd-compare-empty">비교하는 중입니다…</div>}
                {!loading && sorted.length === 0 && <div className="erd-compare-empty">두 커밋의 내용이 같습니다.</div>}

                {!loading && sorted.length > 0 && (
                    <div className="erd-conflict-body">
                        <div className="erd-compare-left">
                            {kinds.length > 1 && (
                                <div className="erd-compare-filter">
                                    {['ALL', ...kinds].map((kind) => (
                                        <button key={kind} type="button" className={kindFilter === kind ? "on" : ""} onClick={() => setKindFilter(kind)}>
                                            {kind === 'ALL' ? `전체 ${sorted.length}` : `${KIND_LABEL[kind]} ${count((c) => c.kind === kind)}`}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <ul className="erd-conflict-list erd-compare-list">
                                {visible.map((c) => (
                                    <li
                                        key={`${c.kind}:${c.id}`}
                                        className={c === selected ? "selected" : ""}
                                        onClick={() => {
                                            setSelectedKey(`${c.kind}:${c.id}`);
                                            setFocus({ id: c.id, n: Date.now() });
                                        }}
                                    >
                                        <span className="kind">{KIND_LABEL[c.kind]}</span>
                                        <span className="nm" title={c.name}>{c.name}</span>
                                        <span className={"erd-compare-state " + c.state}>{STATE_LABEL[c.state]}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {view === 'erd' && fromSnapshot && toSnapshot && (
                            <div className="erd-conflict-detail erd-compare-erd">
                                <ErdDiffCanvas
                                    fromSnapshot={fromSnapshot}
                                    toSnapshot={toSnapshot}
                                    changes={sorted}
                                    fromLabel={`이전 · ${label(from)}`}
                                    toLabel={`이후 · ${label(to)}`}
                                    focus={focus}
                                />
                                {note && <p className="erd-conflict-guide">{note}</p>}
                            </div>
                        )}

                        {view === 'detail' && selected && (
                            <div className="erd-conflict-detail">
                                <p className="erd-conflict-guide">
                                    {selected.state === 'MOVE'
                                        ? "내용은 같고 위치(크기 / 연결점)만 바뀐 항목입니다."
                                        : "표시된 줄이 두 커밋 사이에 달라진 부분입니다."}
                                    {note && <> {note}</>}
                                </p>
                                <div className="erd-compare-cols">
                                    <Pane title={`이전 · ${label(from)}`} view={fromView} emptyText="이 커밋에는 없었습니다." />
                                    <Pane title={`이후 · ${label(to)}`} view={toView} emptyText="이 커밋에서 삭제되었습니다." />
                                </div>
                            </div>
                        )}
                    </div>
                )}

                <div className="erd-conflict-foot">
                    <span className="spacer" />
                    <Button className="erd-btn" onClick={onClose}>닫기</Button>
                </div>
            </div>
        </div>
    );
}
