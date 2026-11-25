import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import { columnStatus, searchTerms, termTypeLabel } from "@/js/erd/standard.js";

const SHOW_MAX = 200;   // 한 번에 보여 줄 용어 수 (더 있으면 검색해서 좁힌다)

/**
 * 컬럼 물리명을 눌렀을 때 뜨는 창
 *   - 표준에서 선택 : 용어명 · 영문약어 · 구성 단어로 검색해서 고르면 물리명 · 논리명 · 타입 · 길이가 채워진다
 *   - 직접 입력     : 물리명 · 논리명 · 타입 · 길이를 직접 쓴다. 표준에 없는 이름이거나 타입이 다르면 main 에는 저장할 수 없다
 *   FK 컬럼의 타입 · 길이는 부모 키를 따라가므로 바꾸지 않는다
 */
export default function StdColumnModal({ std, tableName, column, typeListId, onPickTerm, onApply, onClose }) {
    const [mode, setMode] = useState('std');           // 'std' | 'manual'
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const [form, setForm] = useState(() => ({
        physicalName: column.physicalName, logicalName: column.logicalName, type: column.type, length: column.length,
    }));
    const [error, setError] = useState('');
    const listRef = useRef(null);

    const items = useMemo(() => searchTerms(std, query, SHOW_MAX), [std, query]);
    const currentName = String(column.physicalName ?? '').trim().toUpperCase();
    const typed = columnStatus({ ...column, ...form }, std);

    // 키보드로 고를 때 선택한 줄이 보이도록
    useEffect(() => { listRef.current?.querySelector('tr.active')?.scrollIntoView({ block: 'nearest' }); }, [active]);

    function onSearchKey(e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing && items[active]) { e.preventDefault(); onPickTerm(items[active]); }
    }
    const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setError(''); };
    function submit(e) {
        e.preventDefault();
        if (!form.physicalName.trim()) { setError('물리명을 입력해 주세요.'); return; }
        onApply({
            physicalName: form.physicalName.trim(), logicalName: form.logicalName,
            ...(column.fk ? {} : { type: form.type.trim().toUpperCase(), length: form.length.trim() }),
        });
    }

    return (
        <div className="erd-confirm-backdrop" onClick={onClose}>
            <div className="erd-std-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                <div className="erd-std-modal-head">
                    <b>{mode === 'std' ? '표준에서 선택' : '직접 입력'}</b>
                    <span>{tableName || '(테이블)'}{column.physicalName ? ` · ${column.physicalName}` : ' · 새 컬럼'}</span>
                    <button type="button" title="닫기" onClick={onClose}>×</button>
                </div>

                {mode === 'std' ? (
                    <>
                        <input
                            className="erd-in erd-std-search" value={query} autoFocus placeholder="용어명(한글) 또는 영문약어로 검색"
                            onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onSearchKey}
                        />
                        <div className="erd-std-table" ref={listRef}>
                            <table>
                                <thead><tr><th>용어명</th><th>물리명</th><th>타입</th><th>도메인</th></tr></thead>
                                <tbody>
                                    {items.map((term, i) => (
                                        <tr
                                            key={term.termId}
                                            className={(i === active ? 'active' : '') + (String(term.engAbbrNm).toUpperCase() === currentName ? ' current' : '')}
                                            onMouseEnter={() => setActive(i)} onClick={() => onPickTerm(term)}
                                        >
                                            <td>{term.termNm}{term.prvcYn === 'Y' && <em>개인정보</em>}{term.sttsCd === 'DEPRECATED' && <em>폐기예정</em>}</td>
                                            <td className="mono">{term.engAbbrNm}</td>
                                            <td className="mono">{termTypeLabel(term) || '-'}</td>
                                            <td>{term.dmnNm || '-'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {items.length === 0 && <div className="erd-std-empty">검색 결과가 없습니다. 아래의 "직접 입력" 을 이용해 주세요.</div>}
                        </div>
                        <div className="erd-std-modal-foot">
                            <span>{items.length === SHOW_MAX ? `${SHOW_MAX}건까지 보입니다. 검색해서 좁혀 주세요.` : `${items.length}건`}</span>
                            <Button className="erd-btn" onClick={() => setMode('manual')}>직접 입력</Button>
                            <Button className="erd-btn" onClick={onClose}>취소</Button>
                        </div>
                    </>
                ) : (
                    <form onSubmit={submit}>
                        <div className="erd-std-form">
                            <label><span>물리명</span><input className="erd-in" value={form.physicalName} autoFocus placeholder="column_name" onChange={set('physicalName')} /></label>
                            <label><span>논리명</span><input className="erd-in" value={form.logicalName} placeholder="논리명" onChange={set('logicalName')} /></label>
                            <label><span>타입</span><input className="erd-in" list={typeListId} value={form.type} placeholder="타입" disabled={column.fk} onChange={set('type')} /></label>
                            <label><span>길이</span><input className="erd-in" value={form.length} placeholder="200" disabled={column.fk} onChange={set('length')} /></label>
                        </div>
                        {column.fk && <p className="erd-std-form-note">FK 컬럼의 타입 · 길이는 부모 키를 따라갑니다.</p>}
                        {typed.status === 'NONSTD' && <p className="erd-std-form-note warn">표준에 없는 이름입니다. main 에는 저장할 수 없습니다.</p>}
                        {typed.status === 'MISMATCH' && <p className="erd-std-form-note warn">타입이 표준과 다릅니다 (표준 {typed.expected}). main 에는 저장할 수 없습니다.</p>}
                        {error && <p className="erd-std-form-note warn">{error}</p>}
                        <div className="erd-std-modal-foot">
                            <Button className="erd-btn erd-std-back" onClick={() => setMode('std')}>← 표준에서 선택</Button>
                            <button type="submit" className="erd-btn erd-btn-save">적용</button>
                            <Button className="erd-btn" onClick={onClose}>취소</Button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
