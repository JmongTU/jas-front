import { useEffect, useImperativeHandle, useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import StdBadge from "@/components/std/StdBadge.jsx"
import { dmnLabel } from "@/js/std-domain.js"

/* =========================================================
   표준용어 관리 > 코드 관리 탭 : 코드성 용어의 코드값 (jas-back sql/05_code_val.sql)
   위 목록은 선택한 프로젝트 자체 표준 용어 중 도메인 분류어가 CD 이거나 영문약어가 _CD 로 끝나는 용어,
   행을 누르면 아래에서 그 용어의 코드값을 보고, 표준관리자는 고쳐서 저장한다 (저장은 목록을 통째로 바꾼다)
   ========================================================= */

const TERM_HEADERS = [
    { title: '표준용어명', field: 'termNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    { title: '도메인', field: 'dmnAbbr', render: (row) => row.dmnAbbr ? `${row.dmnAbbr} (${dmnLabel(row)})` : '-' },
    { title: '데이터 타입', field: 'dataType', render: (row) => <span className="std-abbr">{row.dataType || '-'}</span> },
    { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
    { title: '코드값 수', field: 'codeCnt', className: 'center' },
];

const emptyRow = () => ({ _key: crypto.randomUUID(), codeVl: '', codeNm: '', codeDc: '', useYn: 'Y' });
const toRows = (list) => list.map((v) => ({ _key: crypto.randomUUID(), codeVl: v.codeVl, codeNm: v.codeNm, codeDc: v.codeDc ?? '', useYn: v.useYn }));
const snapshot = (rows) => JSON.stringify(rows.map(({ _key, ...rest }) => rest));

export default function CodeValPanel({ keyword, isManager, onLoad, ref }) {
    const gridRef = useRef(null);
    const [term, setTerm] = useState(null);         // 선택한 코드성 용어
    const [rows, setRows] = useState([]);
    const [origin, setOrigin] = useState('[]');     // 불러온 값 (바뀌었는지 비교)
    const [saving, setSaving] = useState(false);

    const dirty = term != null && snapshot(rows) !== origin;

    useImperativeHandle(ref, () => ({
        doSearch() {
            if (dirty && !confirm('저장하지 않은 코드값이 있습니다. 다시 조회하면 사라집니다. 계속할까요?')) return;
            setTerm(null);
            gridRef.current.doSearch();
        },
    }));

    // 다른 화면으로 나갈 때도 알려 준다
    useEffect(() => {
        if (!dirty) return undefined;
        const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    function load(target) {
        apiCall.get('/std/code-val', { termId: target.termId }, (list) => {
            const next = toRows(list);
            setTerm(target);
            setRows(next);
            setOrigin(snapshot(next));
        }, (err) => alert(err?.message || '코드값을 불러오지 못했습니다.'));
    }

    function selectTerm(row) {
        if (term?.termId === row.termId) return;
        if (dirty && !confirm('저장하지 않은 코드값이 있습니다. 다른 용어로 바꿀까요?')) return;
        load(row);
    }

    const update = (key, field, value) => setRows((prev) => prev.map((r) => (r._key === key ? { ...r, [field]: value } : r)));
    const remove = (key) => setRows((prev) => prev.filter((r) => r._key !== key));
    const move = (index, step) => setRows((prev) => {
        const target = index + step;
        if (target < 0 || target >= prev.length) return prev;
        const next = [...prev];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
    });

    function save() {
        const items = rows.map(({ codeVl, codeNm, codeDc, useYn }) => ({ codeVl: codeVl.trim(), codeNm: codeNm.trim(), codeDc: codeDc.trim(), useYn }));
        const blank = items.findIndex((i) => !i.codeVl || !i.codeNm);
        if (blank >= 0) {
            alert(`${blank + 1}행 : 코드값과 코드명을 입력해 주세요.`);
            return;
        }
        setSaving(true);
        apiCall.post('/std/code-val', { termId: term.termId, items }, () => {
            setSaving(false);
            alert(`'${term.termNm}' 코드값 ${items.length}건을 저장했습니다.`);
            load(term);
            gridRef.current.doSearch({ keepPage: true });
        }, (err) => {
            setSaving(false);
            alert(err?.message || '저장하지 못했습니다.');
        });
    }

    function revert() {
        if (!confirm('고친 내용을 버리고 저장된 코드값으로 되돌릴까요?')) return;
        load(term);
    }

    return (
        <>
            <Grid
                headers={TERM_HEADERS}
                apiUrl="/std/code-term"
                param={{ keyword }}
                pagination={10}
                ref={gridRef}
                rowClick={selectTerm}
                onLoad={onLoad}
            />

            {!term && <p className="std-sub code-val-guide">목록에서 용어를 누르면 그 용어의 코드값을 아래에 표시합니다. 도메인이 CD(코드)이거나 영문약어가 _CD 로 끝나는 자체 표준 용어만 나옵니다.</p>}

            {term && (
                <div className="code-val">
                    <div className="hist-summary-title">
                        {term.termNm} <span className="std-abbr">{term.engAbbrNm}</span> 코드값
                        <span className="std-sub">{rows.length}건{dirty && ' · 저장하지 않은 변경 있음'}</span>
                        {isManager && (
                            <span className="code-val-btns">
                                <button type="button" className="chat-btn" onClick={() => setRows((prev) => [...prev, emptyRow()])}>+ 행 추가</button>
                                <button type="button" className="chat-btn" disabled={!dirty || saving} onClick={revert}>되돌리기</button>
                                <button type="button" className="chat-btn primary" disabled={!dirty || saving} onClick={save}>{saving ? '저장 중…' : '저장'}</button>
                            </span>
                        )}
                    </div>
                    <div className="card board-card">
                        <table className="board-table">
                            <thead>
                                <tr>
                                    <th className="center">순서</th><th>코드값<span className="req">*</span></th><th>코드명<span className="req">*</span></th>
                                    <th>설명</th><th className="center">사용</th>{isManager && <th className="center">관리</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.length === 0 && (
                                    <tr><td colSpan={isManager ? 6 : 5} className="empty">
                                        등록된 코드값이 없습니다.{isManager && ' [+ 행 추가]로 등록하세요.'}
                                    </td></tr>
                                )}
                                {rows.map((r, i) => (
                                    <tr key={r._key} className={r.useYn === 'N' ? 'code-val-unused' : undefined}>
                                        <td className="center">{i + 1}</td>
                                        {isManager ? <>
                                            <td><input className="form-input std-abbr" value={r.codeVl} maxLength={50} placeholder="예) 01"
                                                       onChange={(e) => update(r._key, 'codeVl', e.target.value)}/></td>
                                            <td><input className="form-input" value={r.codeNm} maxLength={200} placeholder="예) 일반"
                                                       onChange={(e) => update(r._key, 'codeNm', e.target.value)}/></td>
                                            <td><input className="form-input" value={r.codeDc} maxLength={1000}
                                                       onChange={(e) => update(r._key, 'codeDc', e.target.value)}/></td>
                                            <td className="center">
                                                <input type="checkbox" checked={r.useYn === 'Y'} aria-label="사용"
                                                       onChange={(e) => update(r._key, 'useYn', e.target.checked ? 'Y' : 'N')}/>
                                            </td>
                                            <td className="center">
                                                <span className="std-row-btns">
                                                    <button type="button" className="chat-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="위로">↑</button>
                                                    <button type="button" className="chat-btn" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="아래로">↓</button>
                                                    <button type="button" className="chat-btn danger" onClick={() => remove(r._key)}>삭제</button>
                                                </span>
                                            </td>
                                        </> : <>
                                            <td className="std-abbr">{r.codeVl}</td>
                                            <td>{r.codeNm}</td>
                                            <td>{r.codeDc || '-'}</td>
                                            <td className="center">{r.useYn === 'Y' ? '●' : ''}</td>
                                        </>}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {!isManager && <p className="std-sub code-val-guide">코드값은 이 프로젝트의 표준관리자와 DB관리자만 고칠 수 있습니다.</p>}
                </div>
            )}
        </>
    );
}
