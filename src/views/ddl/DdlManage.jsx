import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import "@/css/ddl.css";
import apiCall from "@/js/api-call.js";
import storeProject from "@/js/store/store-project.js";
import { Button, Input, Select, FormProvider } from "@/components/InputForm.jsx";
import DdlExtractModal from "@/components/ddl/DdlExtractModal.jsx";
import DdlUploadModal from "@/components/ddl/DdlUploadModal.jsx";

const PAGE_SIZE = 15;

const TABS = [
    { key: 'TABLE', label: '테이블' },
    { key: 'COLUMN', label: '컬럼' },
    { key: 'RELATION', label: '관계' },
];

const NO_SUBJECT = '__NONE__';   // 주제 영역이 없는 테이블

const yn = (value) => value === 'Y';
const text = (value) => (value == null ? '' : String(value));
const typeOf = (column) => `${text(column.dataType)}${text(column.dataLen) ? `(${text(column.dataLen)})` : ''}`;
const cardinalityLabel = { '1:1': '1 : 1', '1:N': '1 : N', 'N:M': 'N : M' };

// 한 줄에 표시하는 O / - 배지
function Flag({ on, kind }) {
    return <span className={"ddl-flag" + (on ? (kind ? ` ${kind}` : " on") : "")}>{on ? (kind === 'pk' ? 'PK' : kind === 'fk' ? 'FK' : 'Y') : '-'}</span>;
}

// 간단한 페이지 이동 (검색 결과가 한 페이지를 넘을 때)
function Pager({ total, page, setPage }) {
    const totalPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (totalPage <= 1) return null;

    // 현재 페이지 앞뒤 2개만 번호로 보여 준다
    const from = Math.max(1, Math.min(page - 2, totalPage - 4));
    const to = Math.min(totalPage, from + 4);
    const numbers = [];
    for (let n = from; n <= to; n += 1) numbers.push(n);

    return (
        <div className="pagination">
            <button className="pg-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
            {numbers.map((n) => (
                <button key={n} className={"pg-btn" + (n === page ? " active" : "")} onClick={() => setPage(n)}>{n}</button>
            ))}
            <button className="pg-btn" disabled={page === totalPage} onClick={() => setPage(page + 1)}>›</button>
        </div>
    );
}

/**
 * 테이블 · 컬럼 · 관계 관리 : ERD 에서 만든 테이블 / 컬럼 / 관계를 목록으로 확인한다 (보기 전용)
 *   - 위쪽에서 브랜치를 고르면 그 브랜치의 최신 내용을 본다 (기본은 main)
 *   - 테이블 탭에서 행을 누르면 그 테이블의 컬럼과 관계를 아래에 자세히 보여 준다
 *   - 컬럼 / 관계 탭의 테이블 이름을 누르면 그 테이블의 상세로 이동한다
 *   위쪽 버튼 : 테이블 정의서 / 컬럼 정의서(엑셀) · DDL 추출(.sql) · DDL 업로드(읽어서 ERD 에 반영)
 *   데이터는 ERD 화면과 같은 API(GET /erd, GET /erd/history)로 읽는다. 목록 자체의 수정은 ERD 화면에서 한다.
 */
export default function DdlManage() {
    const navigate = useNavigate();
    const projectId = storeProject.useSelectedProjectId();

    const [branches, setBranches] = useState([]);
    const [branchId, setBranchId] = useState('');          // '' = main
    const [graph, setGraph] = useState(null);              // { erdId, branchNm, subjects, tables, relations } | null (저장된 ERD 없음)
    const [loading, setLoading] = useState(false);

    const [tab, setTab] = useState('TABLE');
    const [param, setParam] = useState({ keyword: '', subjectId: '' });     // 입력 중인 검색 조건
    const [applied, setApplied] = useState({ keyword: '', subjectId: '' }); // 검색을 누른 조건
    const [page, setPage] = useState({ TABLE: 1, COLUMN: 1, RELATION: 1 });
    const [selectedTableId, setSelectedTableId] = useState(null);

    const [extractOpen, setExtractOpen] = useState(false);     // DDL 추출 창
    const [uploadOpen, setUploadOpen] = useState(false);       // DDL 업로드 창
    const [exporting, setExporting] = useState(false);         // 엑셀 만드는 중
    const [notice, setNotice] = useState(null);                // { message, type }
    const noticeTimerRef = useRef(null);

    const reqRef = useRef(0);   // 응답이 늦게 와도 마지막 요청 것만 쓴다

    function showNotice(message, type = 'success') {
        clearTimeout(noticeTimerRef.current);
        setNotice({ message, type });
        noticeTimerRef.current = setTimeout(() => setNotice(null), 6000);
    }
    useEffect(() => () => clearTimeout(noticeTimerRef.current), []);

    // ───────── 불러오기 ─────────
    const loadGraph = useCallback((targetProjectId, targetBranchId) => {
        reqRef.current += 1;
        const req = reqRef.current;
        setLoading(true);

        // 브랜치가 main 이면 branchId 를 보내지 않는다 (null 이 문자열로 가지 않도록)
        const params = targetBranchId ? { projectId: targetProjectId, branchId: targetBranchId } : { projectId: targetProjectId };
        apiCall.get('/erd', params,
            (res) => {
                if (req !== reqRef.current) return;
                setLoading(false);
                setGraph(res?.erdId ? res : null);
                setSelectedTableId(null);
                setPage({ TABLE: 1, COLUMN: 1, RELATION: 1 });
            },
            (err) => {
                if (req !== reqRef.current) return;
                setLoading(false);
                setGraph(null);
                alert(err?.message || 'ERD 를 불러오는 중 에러가 발생하였습니다.');
            },
        );
    }, []);

    useEffect(() => {
        setBranches([]);
        setBranchId('');
        setGraph(null);
        setSelectedTableId(null);
        if (projectId == null) {
            reqRef.current += 1;
            setLoading(false);
            return;
        }

        loadGraph(projectId, '');
        apiCall.get('/erd/history', { projectId },
            (res) => setBranches(res?.branches ?? []),
            () => setBranches([]),
        );
    }, [projectId, loadGraph]);

    function changeBranch(e) {
        const next = e.target.value;
        setBranchId(next);
        loadGraph(projectId, next);
    }

    // ───────── 화면용 데이터 ─────────
    const model = useMemo(() => {
        if (!graph) return null;

        const subjects = graph.subjects ?? [];
        const subjectNm = new Map(subjects.map((s) => [s.subjectId, s.subjectNm]));
        const tables = graph.tables ?? [];
        const relations = graph.relations ?? [];
        const tableById = new Map(tables.map((t) => [t.tableId, t]));
        const columnName = (tableId, columnId) => (tableById.get(tableId)?.columns ?? []).find((c) => c.columnId === columnId)?.columnNm ?? '(없음)';

        const tableRows = tables.map((t) => ({
            tableId: t.tableId,
            subjectId: t.subjectId ?? null,
            subjectNm: t.subjectId ? (subjectNm.get(t.subjectId) ?? '') : '',
            tableNm: text(t.tableNm),
            tableLgcNm: text(t.tableLgcNm),
            tableDc: text(t.tableDc),
            columnCnt: (t.columns ?? []).length,
            pkColumns: (t.columns ?? []).filter((c) => yn(c.pkYn)).map((c) => c.columnNm).join(', '),
            parentCnt: relations.filter((r) => r.childTableId === t.tableId).length,   // 이 테이블이 자식인 관계 = 부모 테이블 수
            childCnt: relations.filter((r) => r.parentTableId === t.tableId).length,
            parents: relations.filter((r) => r.childTableId === t.tableId).map((r) => text(tableById.get(r.parentTableId)?.tableNm)),
            children: relations.filter((r) => r.parentTableId === t.tableId).map((r) => text(tableById.get(r.childTableId)?.tableNm)),
        }));

        const columnRows = tables.flatMap((t) => (t.columns ?? []).map((c, index) => ({
            key: `${t.tableId}:${c.columnId}`,
            tableId: t.tableId,
            subjectId: t.subjectId ?? null,
            tableNm: text(t.tableNm),
            tableLgcNm: text(t.tableLgcNm),
            no: index + 1,
            columnNm: text(c.columnNm),
            columnLgcNm: text(c.columnLgcNm),
            columnDc: text(c.columnDc),
            type: typeOf(c),
            dataType: text(c.dataType),
            dataLen: text(c.dataLen),
            pk: yn(c.pkYn), nn: yn(c.nnYn), uq: yn(c.uqYn), ai: yn(c.aiYn), fk: yn(c.fkYn),
            defaultVal: text(c.defaultVal),
        })));

        const relationRows = relations.map((r) => {
            const parent = tableById.get(r.parentTableId);
            const child = tableById.get(r.childTableId);
            return {
                relId: r.relId,
                parentTableId: r.parentTableId,
                childTableId: r.childTableId,
                parentNm: text(parent?.tableNm),
                childNm: text(child?.tableNm),
                parentSubjectId: parent?.subjectId ?? null,
                childSubjectId: child?.subjectId ?? null,
                identifying: yn(r.identifyingYn),
                cardinality: r.cardinalityCd ?? '1:N',
                parentOptional: yn(r.parentOptionalYn),
                pairs: (r.columns ?? []).map((m) => `${columnName(r.parentTableId, m.parentColumnId)} → ${columnName(r.childTableId, m.childColumnId)}`),
            };
        });

        return { subjects, tableById, tableRows, columnRows, relationRows };
    }, [graph]);

    // ───────── 검색 조건 ─────────
    const keyword = applied.keyword.trim().toLowerCase();
    const match = (...values) => !keyword || values.some((v) => text(v).toLowerCase().includes(keyword));
    const inSubject = (subjectId) => !applied.subjectId
        || (applied.subjectId === NO_SUBJECT ? !subjectId : subjectId === applied.subjectId);

    const rows = useMemo(() => {
        if (!model) return { TABLE: [], COLUMN: [], RELATION: [] };
        return {
            TABLE: model.tableRows.filter((t) => inSubject(t.subjectId) && match(t.tableNm, t.tableLgcNm, t.tableDc, t.pkColumns)),
            COLUMN: model.columnRows.filter((c) => inSubject(c.subjectId) && match(c.tableNm, c.tableLgcNm, c.columnNm, c.columnLgcNm, c.type, c.columnDc)),
            RELATION: model.relationRows.filter((r) => (inSubject(r.parentSubjectId) || inSubject(r.childSubjectId))
                && match(r.parentNm, r.childNm, r.pairs.join(' '))),
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [model, applied]);

    function search() {
        setApplied({ ...param });
        setPage({ TABLE: 1, COLUMN: 1, RELATION: 1 });
    }

    function reset() {
        const empty = { keyword: '', subjectId: '' };
        setParam(empty);
        setApplied(empty);
        setPage({ TABLE: 1, COLUMN: 1, RELATION: 1 });
    }

    // ───────── 정의서(엑셀) 내려받기 : 지금 검색 결과 전체를 담는다 ─────────
    async function exportDefinition(kind) {
        const list = kind === 'TABLE' ? rows.TABLE : rows.COLUMN;
        if (list.length === 0) {
            showNotice('내려받을 내용이 없습니다.', 'error');
            return;
        }

        setExporting(true);
        try {
            const excel = await import('@/js/ddl/definitionExcel.js');
            const meta = { rows: list, projectNm: storeProject.getSelectedProject()?.projectNm, branchNm: graph?.branchNm };
            if (kind === 'TABLE') await excel.downloadTableDefinition(meta);
            else await excel.downloadColumnDefinition(meta);
            showNotice(`${kind === 'TABLE' ? '테이블' : '컬럼'} 정의서를 내려받았습니다. (${list.length}건)`);
        } catch (err) {
            showNotice(err?.message || '정의서를 만들지 못했습니다.', 'error');
        } finally {
            setExporting(false);
        }
    }

    // DDL 업로드로 ERD 가 바뀐 뒤 : 브랜치 목록과 내용을 다시 읽는다 (새 브랜치를 만들었으면 그 브랜치를 보여 준다)
    function onUploadApplied(newBranchId, message) {
        setUploadOpen(false);
        showNotice(message);
        apiCall.get('/erd/history', { projectId },
            (res) => setBranches(res?.branches ?? []),
            () => {},
        );
        const target = newBranchId ?? branchId;
        setBranchId(newBranchId ?? branchId);
        loadGraph(projectId, target);
    }

    // 컬럼 / 관계 탭의 테이블 이름 → 테이블 탭의 상세로
    function goTable(tableId) {
        setTab('TABLE');
        setSelectedTableId(tableId);
        setApplied({ keyword: '', subjectId: '' });
        setParam({ keyword: '', subjectId: '' });
    }

    const pageOf = (key) => Math.min(page[key], Math.max(1, Math.ceil(rows[key].length / PAGE_SIZE)));
    const slice = (key) => rows[key].slice((pageOf(key) - 1) * PAGE_SIZE, pageOf(key) * PAGE_SIZE);
    const setTabPage = (key) => (n) => setPage((prev) => ({ ...prev, [key]: n }));

    const selectedTable = model && selectedTableId ? model.tableById.get(selectedTableId) : null;

    const subjectOptions = [
        ...(model?.subjects ?? []).map((s) => ({ value: s.subjectId, label: s.subjectNm })),
        { value: NO_SUBJECT, label: '(주제 영역 없음)' },
    ];
    const branchOptions = branches.map((b) => ({ value: b.mainYn === 'Y' ? '' : b.branchId, label: `${b.branchNm}${b.mainYn === 'Y' ? ' (기본)' : ''}` }));

    // ───────── 화면 ─────────
    return (
        <div className="main">
            <div className="content">

                <div className="board-title">
                    <h1>테이블 · 컬럼 · 관계 관리</h1>
                    <p>ERD 에서 만든 테이블 / 컬럼 / 관계를 확인합니다. 수정은 ERD 화면에서 합니다.</p>
                </div>

                {projectId == null && <div className="card ddl-empty">상단에서 프로젝트를 선택해 주세요.</div>}

                {projectId != null && (
                    <>
                        {/* ───────── 요약 + 브랜치 ───────── */}
                        <div className="ddl-summary">
                            {model && (
                                <>
                                    <span className="ddl-chip">테이블 {model.tableRows.length}</span>
                                    <span className="ddl-chip">컬럼 {model.columnRows.length}</span>
                                    <span className="ddl-chip">관계 {model.relationRows.length}</span>
                                    <span className="ddl-chip muted">주제 영역 {model.subjects.length}</span>
                                </>
                            )}
                            <label className="ddl-branch">
                                브랜치
                                <Select value={branchId} options={branchOptions} disabled={loading || branches.length === 0} onChange={changeBranch} />
                            </label>
                        </div>

                        {/* ───────── 검색조건 ───────── */}
                        <div className="board-search">
                            <FormProvider data={param} setData={setParam}>
                                <div className="search-row" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) search(); }}>
                                    <div>
                                        <label className="search-label">검색어</label>
                                        <Input id="keyword" placeholder="테이블명 / 컬럼명 / 논리명" />
                                    </div>
                                    <div>
                                        <label className="search-label">주제 영역</label>
                                        <Select id="subjectId" options={subjectOptions} placeholder="전체" />
                                    </div>
                                </div>
                            </FormProvider>
                        </div>

                        {notice && <div className={"ddl-notice " + notice.type}>{notice.message}</div>}

                        <div className="board-buttons">
                            <div className="btn-left">
                                <Button variant="reset" onClick={() => navigate('/erd/ErdEditor')}>ERD 열기</Button>
                                <Button variant="reset" validate={['R']} disabled={!model || exporting} title="지금 검색 결과의 테이블을 엑셀로 내려받습니다" onClick={() => exportDefinition('TABLE')}>📊 테이블 정의서</Button>
                                <Button variant="reset" validate={['R']} disabled={!model || exporting} title="지금 검색 결과의 컬럼을 엑셀로 내려받습니다" onClick={() => exportDefinition('COLUMN')}>📊 컬럼 정의서</Button>
                                <Button variant="reset" validate={['R']} disabled={!model} onClick={() => setExtractOpen(true)}>⬇ DDL 추출</Button>
                                <Button variant="reset" validate={['C', 'U']} disabled={loading} onClick={() => setUploadOpen(true)}>⬆ DDL 업로드</Button>
                            </div>
                            <div className="btn-right">
                                <Button variant="search" validate={['R']} onClick={search}>🔍 검색</Button>
                                <Button variant="reset" validate={['R']} onClick={reset}>초기화</Button>
                            </div>
                        </div>

                        {loading && <div className="card ddl-empty">불러오는 중입니다…</div>}

                        {!loading && !model && (
                            <div className="card ddl-empty">
                                저장된 ERD 가 없습니다.<br />ERD 화면에서 테이블을 만들어 저장하거나, DDL 을 업로드해서 만들 수 있습니다.
                                <div className="ddl-empty-actions">
                                    <Button variant="search" onClick={() => navigate('/erd/ErdEditor')}>ERD 열기</Button>
                                    <Button variant="reset" validate={['C']} onClick={() => setUploadOpen(true)}>⬆ DDL 업로드로 만들기</Button>
                                </div>
                            </div>
                        )}

                        {!loading && model && (
                            <>
                                {/* ───────── 탭 ───────── */}
                                <div className="ddl-tabs">
                                    {TABS.map((t) => (
                                        <button key={t.key} type="button" className={"ddl-tab" + (tab === t.key ? " on" : "")} onClick={() => setTab(t.key)}>
                                            {t.label}<em>{rows[t.key].length}</em>
                                        </button>
                                    ))}
                                </div>

                                {/* ───────── 테이블 ───────── */}
                                {tab === 'TABLE' && (
                                    <>
                                        <div className="card board-card">
                                            <table className="board-table ddl-table">
                                                <thead>
                                                    <tr>
                                                        <th>주제 영역</th>
                                                        <th>테이블명</th>
                                                        <th>논리명</th>
                                                        <th>PK</th>
                                                        <th className="num">컬럼</th>
                                                        <th className="num">부모</th>
                                                        <th className="num">자식</th>
                                                        <th>설명</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {rows.TABLE.length === 0 && <tr><td colSpan={8} className="empty">검색 결과가 없습니다.</td></tr>}
                                                    {slice('TABLE').map((t) => (
                                                        <tr
                                                            key={t.tableId}
                                                            className={"clickable" + (t.tableId === selectedTableId ? " selected" : "")}
                                                            onClick={() => setSelectedTableId(t.tableId === selectedTableId ? null : t.tableId)}
                                                        >
                                                            <td className={t.subjectNm ? "" : "dim"}>{t.subjectNm || '-'}</td>
                                                            <td className="mono"><b>{t.tableNm}</b></td>
                                                            <td>{t.tableLgcNm || <span className="dim">-</span>}</td>
                                                            <td className="mono">{t.pkColumns || <span className="dim">-</span>}</td>
                                                            <td className="num">{t.columnCnt}</td>
                                                            <td className="num">{t.parentCnt}</td>
                                                            <td className="num">{t.childCnt}</td>
                                                            <td>{t.tableDc || <span className="dim">-</span>}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <Pager total={rows.TABLE.length} page={pageOf('TABLE')} setPage={setTabPage('TABLE')} />

                                        {/* 선택한 테이블의 컬럼 / 관계 */}
                                        {selectedTable && (
                                            <div className="card ddl-detail">
                                                <div className="ddl-detail-head">
                                                    <h3 className="mono">{selectedTable.tableNm}</h3>
                                                    <span>{selectedTable.tableLgcNm}</span>
                                                </div>

                                                <h4>컬럼 {(selectedTable.columns ?? []).length}개</h4>
                                                <div className="card board-card">
                                                    <table className="board-table ddl-table">
                                                        <thead>
                                                            <tr>
                                                                <th className="num">#</th><th>컬럼명</th><th>논리명</th><th>타입</th>
                                                                <th className="center">PK</th><th className="center">FK</th><th className="center">NN</th>
                                                                <th className="center">UQ</th><th className="center">AI</th><th>기본값</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {(selectedTable.columns ?? []).length === 0 && <tr><td colSpan={10} className="empty">컬럼이 없습니다.</td></tr>}
                                                            {(selectedTable.columns ?? []).map((c, index) => (
                                                                <tr key={c.columnId}>
                                                                    <td className="num dim">{index + 1}</td>
                                                                    <td className="mono"><b>{text(c.columnNm)}</b></td>
                                                                    <td>{text(c.columnLgcNm) || <span className="dim">-</span>}</td>
                                                                    <td className="mono">{typeOf(c)}</td>
                                                                    <td className="center"><Flag on={yn(c.pkYn)} kind="pk" /></td>
                                                                    <td className="center"><Flag on={yn(c.fkYn)} kind="fk" /></td>
                                                                    <td className="center"><Flag on={yn(c.nnYn)} /></td>
                                                                    <td className="center"><Flag on={yn(c.uqYn)} /></td>
                                                                    <td className="center"><Flag on={yn(c.aiYn)} /></td>
                                                                    <td className="mono">{text(c.defaultVal) || <span className="dim">-</span>}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>

                                                <h4>관계</h4>
                                                <div className="card board-card">
                                                    <table className="board-table ddl-table">
                                                        <thead>
                                                            <tr><th>구분</th><th>상대 테이블</th><th>관계</th><th>종류</th><th>연결 컬럼</th></tr>
                                                        </thead>
                                                        <tbody>
                                                            {model.relationRows.filter((r) => r.parentTableId === selectedTableId || r.childTableId === selectedTableId).length === 0
                                                                && <tr><td colSpan={5} className="empty">이 테이블과 연결된 관계가 없습니다.</td></tr>}
                                                            {model.relationRows
                                                                .filter((r) => r.parentTableId === selectedTableId || r.childTableId === selectedTableId)
                                                                .map((r) => {
                                                                    const asParent = r.parentTableId === selectedTableId;
                                                                    const otherId = asParent ? r.childTableId : r.parentTableId;
                                                                    return (
                                                                        <tr key={r.relId}>
                                                                            <td>{asParent ? '부모 (이 테이블 → 자식)' : '자식 (부모 → 이 테이블)'}</td>
                                                                            <td className="mono"><button type="button" className="ddl-link" onClick={() => goTable(otherId)}>{asParent ? r.childNm : r.parentNm}</button></td>
                                                                            <td>{cardinalityLabel[r.cardinality] ?? r.cardinality}</td>
                                                                            <td>{r.identifying ? '식별' : '비식별'}{r.parentOptional ? ' · 부모 선택' : ''}</td>
                                                                            <td className="mono"><div className="ddl-rel-cols">{r.pairs.map((p) => <span key={p}>{p}</span>)}</div></td>
                                                                        </tr>
                                                                    );
                                                                })}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* ───────── 컬럼 ───────── */}
                                {tab === 'COLUMN' && (
                                    <>
                                        <div className="card board-card">
                                            <table className="board-table ddl-table">
                                                <thead>
                                                    <tr>
                                                        <th>테이블명</th><th className="num">#</th><th>컬럼명</th><th>논리명</th><th>타입</th>
                                                        <th className="center">PK</th><th className="center">FK</th><th className="center">NN</th>
                                                        <th className="center">UQ</th><th className="center">AI</th><th>기본값</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {rows.COLUMN.length === 0 && <tr><td colSpan={11} className="empty">검색 결과가 없습니다.</td></tr>}
                                                    {slice('COLUMN').map((c) => (
                                                        <tr key={c.key}>
                                                            <td className="mono"><button type="button" className="ddl-link" onClick={() => goTable(c.tableId)}>{c.tableNm}</button></td>
                                                            <td className="num dim">{c.no}</td>
                                                            <td className="mono"><b>{c.columnNm}</b></td>
                                                            <td>{c.columnLgcNm || <span className="dim">-</span>}</td>
                                                            <td className="mono">{c.type}</td>
                                                            <td className="center"><Flag on={c.pk} kind="pk" /></td>
                                                            <td className="center"><Flag on={c.fk} kind="fk" /></td>
                                                            <td className="center"><Flag on={c.nn} /></td>
                                                            <td className="center"><Flag on={c.uq} /></td>
                                                            <td className="center"><Flag on={c.ai} /></td>
                                                            <td className="mono">{c.defaultVal || <span className="dim">-</span>}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <Pager total={rows.COLUMN.length} page={pageOf('COLUMN')} setPage={setTabPage('COLUMN')} />
                                    </>
                                )}

                                {/* ───────── 관계 ───────── */}
                                {tab === 'RELATION' && (
                                    <>
                                        <div className="card board-card">
                                            <table className="board-table ddl-table">
                                                <thead>
                                                    <tr><th>부모 테이블</th><th>자식 테이블</th><th>관계</th><th>종류</th><th>부모</th><th>연결 컬럼 (부모 → 자식)</th></tr>
                                                </thead>
                                                <tbody>
                                                    {rows.RELATION.length === 0 && <tr><td colSpan={6} className="empty">검색 결과가 없습니다.</td></tr>}
                                                    {slice('RELATION').map((r) => (
                                                        <tr key={r.relId}>
                                                            <td className="mono"><button type="button" className="ddl-link" onClick={() => goTable(r.parentTableId)}>{r.parentNm}</button></td>
                                                            <td className="mono"><button type="button" className="ddl-link" onClick={() => goTable(r.childTableId)}>{r.childNm}</button></td>
                                                            <td>{cardinalityLabel[r.cardinality] ?? r.cardinality}</td>
                                                            <td>{r.identifying ? '식별' : '비식별'}</td>
                                                            <td>{r.parentOptional ? '선택' : '필수'}</td>
                                                            <td className="mono"><div className="ddl-rel-cols">{r.pairs.map((p) => <span key={p}>{p}</span>)}</div></td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        <Pager total={rows.RELATION.length} page={pageOf('RELATION')} setPage={setTabPage('RELATION')} />
                                    </>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>

            {extractOpen && graph && (
                <DdlExtractModal
                    graph={graph}
                    projectNm={storeProject.getSelectedProject()?.projectNm}
                    branchNm={graph.branchNm}
                    onClose={() => setExtractOpen(false)}
                />
            )}
            {uploadOpen && projectId != null && (
                <DdlUploadModal
                    projectId={projectId}
                    graph={graph}
                    onClose={() => setUploadOpen(false)}
                    onApplied={onUploadApplied}
                />
            )}
        </div>
    );
}
