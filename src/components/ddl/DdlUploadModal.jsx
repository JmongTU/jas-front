import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/InputForm.jsx";
import apiCall from "@/js/api-call.js";
import { parseDdl } from "@/js/ddl/parse.js";
import { planImport } from "@/js/ddl/import.js";
import { DDL_DIALECTS } from "@/js/ddl/generate.js";
import { fileStamp } from "@/js/ddl/definitionExcel.js";

const STATUS = {
    NEW: { label: '신규', className: 'new' },
    CHANGED: { label: '변경', className: 'changed' },
    SAME: { label: '동일', className: 'same' },
};

// 파일 글자 깨짐 방지 : UTF-8 로 읽어 보고 안 되면 한글 Windows 에서 많이 쓰는 EUC-KR(CP949) 로 읽는다
function decodeBuffer(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
        return new TextDecoder('euc-kr').decode(buffer);
    }
}

/**
 * DDL 업로드 : DDL(.sql 파일 / 붙여넣기)을 읽어서 테이블 · 컬럼 · 관계로 바꿔 ERD 에 반영한다
 *   1) 파일을 올리거나 붙여넣고 "분석하기" → 신규 / 변경 / 동일 테이블과 만들어질 관계를 미리 보여 준다
 *   2) 이미 있는 테이블은 건너뛰거나 DDL 내용으로 덮어쓸 수 있다
 *   3) 반영은 커밋으로 남는다. 기본은 현재 브랜치에서 갈라진 새 브랜치에 저장해서, 확인한 뒤 머지할 수 있게 한다
 */
export default function DdlUploadModal({ projectId, graph, onClose, onApplied }) {
    const fileRef = useRef(null);
    const hasErd = !!graph?.erdId;

    const [text, setText] = useState('');
    const [fileName, setFileName] = useState('');
    const [dialect, setDialect] = useState(String(graph?.dbmsCd ?? 'POSTGRESQL').toUpperCase() === 'MYSQL' ? 'MYSQL' : 'POSTGRESQL');
    const [parsed, setParsed] = useState(null);
    const [overwrite, setOverwrite] = useState(false);
    const [mode, setMode] = useState('branch');                      // 'branch' = 새 브랜치로, 'direct' = 현재 브랜치에 바로
    const [branchNm, setBranchNm] = useState(`ddl-import-${fileStamp()}`);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    // 읽은 DDL 을 지금 ERD 에 합친 결과 (옵션을 바꿀 때마다 바로 다시 계산한다)
    const plan = useMemo(() => (parsed ? planImport(graph ?? { tables: [], relations: [], subjects: [] }, parsed, { overwrite }) : null), [graph, parsed, overwrite]);

    function onFile(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            setText(decodeBuffer(reader.result));
            setFileName(file.name);
            setParsed(null);
            setError('');
        };
        reader.readAsArrayBuffer(file);
        e.target.value = '';
    }

    function analyze() {
        setError('');
        if (!text.trim()) {
            setError('DDL 을 붙여넣거나 파일을 올려 주세요.');
            return;
        }
        const result = parseDdl(text);
        if (result.tables.length === 0) {
            setParsed(null);
            setError('읽을 수 있는 CREATE TABLE 구문이 없습니다. DDL 내용을 확인해 주세요.');
            return;
        }
        setParsed(result);
    }

    function apply() {
        if (!plan) return;
        const changes = plan.summary.newTables + plan.summary.appliedChanges + plan.summary.newRelations;
        if (changes === 0) {
            setError('반영할 변경이 없습니다. (모두 이미 ERD 에 있는 내용입니다)');
            return;
        }

        const direct = !hasErd || mode === 'direct';
        if (!direct && !branchNm.trim()) {
            setError('새 브랜치 이름을 입력해 주세요.');
            return;
        }

        const memo = `DDL 가져오기${fileName ? ` (${fileName})` : ''} : 테이블 +${plan.summary.newTables}${plan.summary.appliedChanges ? ` ~${plan.summary.appliedChanges}` : ''}, 관계 +${plan.summary.newRelations}`;
        const body = (extra) => ({
            projectId,
            dbmsCd: graph?.dbmsCd ?? dialect,
            subjects: plan.subjects,
            tables: plan.tables,
            relations: plan.relations,
            memo,
            ...extra,
        });
        const fail = (err) => {
            setBusy(false);
            setError(err?.message || 'ERD 에 반영하지 못했습니다.');
        };

        setBusy(true);
        setError('');

        if (!hasErd) {
            // 이 프로젝트의 첫 ERD : main 브랜치가 만들어진다
            apiCall.post('/erd', body({}), () => {
                setBusy(false);
                onApplied(null, `ERD 를 만들었습니다. (테이블 ${plan.summary.newTables}개)`);
            }, fail);
        } else if (direct) {
            apiCall.post('/erd', body({ branchId: graph.branchId, headCommitId: graph.headCommitId }), () => {
                setBusy(false);
                onApplied(null, `'${graph.branchNm}' 브랜치에 반영했습니다.`);
            }, fail);
        } else {
            // 지금 브랜치의 끝 커밋에서 새 브랜치를 만들고, 거기에 저장한다
            apiCall.post('/erd/branch', { projectId, branchNm: branchNm.trim(), commitId: graph.headCommitId }, (branch) => {
                apiCall.post('/erd', body({ branchId: branch.branchId, headCommitId: branch.headCommitId }), () => {
                    setBusy(false);
                    onApplied(branch.branchId, `'${branch.branchNm}' 브랜치를 만들어 반영했습니다. ERD 화면에서 확인한 뒤 머지할 수 있습니다.`);
                }, fail);
            }, fail);
        }
    }

    const s = plan?.summary;

    return (
        <div className="ddl-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div className="ddl-modal wide" role="dialog" aria-label="DDL 업로드">
                <div className="ddl-modal-head">
                    <h2>DDL 업로드</h2>
                    <button type="button" className="ddl-modal-x" title="닫기" disabled={busy} onClick={onClose}>×</button>
                </div>

                <div className="ddl-modal-body">
                    {/* ───────── 1. DDL 입력 ───────── */}
                    <div className="ddl-upload-input">
                        <div className="ddl-options">
                            <input ref={fileRef} type="file" accept=".sql,.ddl,.txt,text/plain" hidden onChange={onFile} />
                            <Button variant="reset" disabled={busy} onClick={() => fileRef.current?.click()}>📂 파일 선택</Button>
                            <span className="ddl-file-name">{fileName || '선택한 파일 없음'}</span>
                            {!hasErd && (
                                <label>
                                    DB
                                    <select className="ddl-select" value={dialect} onChange={(e) => setDialect(e.target.value)}>
                                        {DDL_DIALECTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                                    </select>
                                </label>
                            )}
                        </div>
                        <textarea
                            className="ddl-preview small"
                            value={text}
                            placeholder={"CREATE TABLE T_USER (\n    USER_ID BIGINT NOT NULL,\n    USER_NM VARCHAR(50),\n    PRIMARY KEY (USER_ID)\n);\n\n여기에 DDL 을 붙여넣거나 위에서 .sql 파일을 선택하세요."}
                            spellCheck={false}
                            disabled={busy}
                            onChange={(e) => { setText(e.target.value); setParsed(null); }}
                        />
                        <div className="ddl-actions-row">
                            <Button variant="search" disabled={busy} onClick={analyze}>분석하기</Button>
                            <span className="ddl-hint">CREATE TABLE · ALTER TABLE ADD (PK/FK/UNIQUE) · COMMENT ON 을 읽습니다.</span>
                        </div>
                    </div>

                    {error && <p className="ddl-error">{error}</p>}

                    {/* ───────── 2. 미리보기 ───────── */}
                    {plan && (
                        <div className="ddl-plan">
                            <div className="ddl-summary">
                                <span className="ddl-chip">신규 테이블 {s.newTables}</span>
                                <span className="ddl-chip warn">변경 {s.changedTables}</span>
                                <span className="ddl-chip muted">동일 {s.sameTables}</span>
                                <span className="ddl-chip">새 관계 {s.newRelations}</span>
                            </div>

                            <div className="card board-card ddl-plan-table">
                                <table className="board-table ddl-table">
                                    <thead><tr><th>상태</th><th>테이블명</th><th className="num">컬럼</th><th>내용</th></tr></thead>
                                    <tbody>
                                        {plan.items.map((item) => (
                                            <tr key={item.name}>
                                                <td><span className={`ddl-status ${STATUS[item.status].className}`}>{STATUS[item.status].label}</span></td>
                                                <td className="mono"><b>{item.name}</b></td>
                                                <td className="num">{item.columnCount}</td>
                                                <td className="dim">
                                                    {item.status === 'CHANGED' ? `${item.detail} ${overwrite ? '(덮어쓰기)' : '(건너뜀)'}` : item.status === 'SAME' ? 'ERD 에 이미 같은 내용이 있습니다' : ''}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {s.changedTables > 0 && (
                                <label className="check ddl-overwrite">
                                    <input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                                    이미 있는 테이블({s.changedTables}개)을 DDL 내용으로 덮어쓰기 <span className="dim">(테이블 위치 · 주제 영역은 그대로, DDL 에 없는 컬럼은 삭제)</span>
                                </label>
                            )}

                            {plan.warnings.length > 0 && (
                                <ul className="ddl-warnings">
                                    {plan.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}
                                </ul>
                            )}

                            {/* ───────── 3. 반영 방식 ───────── */}
                            <div className="ddl-apply">
                                {hasErd ? (
                                    <>
                                        <label className="radio">
                                            <input type="radio" name="ddl-mode" checked={mode === 'branch'} onChange={() => setMode('branch')} />
                                            새 브랜치로 만들어 반영 <span className="dim">(권장 · 기존 ERD 는 그대로 두고, ERD 화면에서 확인한 뒤 머지)</span>
                                        </label>
                                        {mode === 'branch' && (
                                            <input className="ddl-branch-input" value={branchNm} maxLength={50} placeholder="새 브랜치 이름" onChange={(e) => setBranchNm(e.target.value)} />
                                        )}
                                        <label className="radio">
                                            <input type="radio" name="ddl-mode" checked={mode === 'direct'} onChange={() => setMode('direct')} />
                                            현재 브랜치('{graph.branchNm}')에 바로 반영
                                        </label>
                                    </>
                                ) : (
                                    <p className="dim">이 프로젝트에는 아직 ERD 가 없어서, 읽은 내용으로 새 ERD 를 만듭니다.</p>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="ddl-modal-foot">
                    <span className="ddl-modal-info">{plan ? `테이블 ${s.newTables + s.appliedChanges}개 · 관계 ${s.newRelations}개를 반영합니다` : ''}</span>
                    <Button variant="search" validate={[hasErd ? 'U' : 'C']} disabled={!plan || busy} onClick={apply}>{busy ? '반영 중…' : 'ERD 에 반영'}</Button>
                    <Button variant="reset" disabled={busy} onClick={onClose}>닫기</Button>
                </div>
            </div>
        </div>
    );
}
