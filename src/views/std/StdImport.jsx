import { useMemo, useState } from "react";
import apiCall from "@/js/api-call.js";
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import { SRC_OPTIONS } from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { useStdManager } from "@/components/std/StdEditModals.jsx"
import Pagination from "@/components/Pagination.jsx"

/*
 * 표준사전 가져오기 (UID_DST_DIC_004)
 *   원천 사전(기후부 · 환경공단 · 행정안전부 · 2차)의 단어 · 용어 · 도메인을 자체 표준으로 복사한다.
 *   목록에서 To-Be 명칭 · 약어를 직접 고치고 [가져오기 실행]으로 한 번에 적재, 행마다 As-Is / To-Be 이력이 남는다.
 *   구분 : 신규(그대로) · 수정(To-Be 변경) · 유지(자체 표준에 이미 같은 값) · 충돌(약어 · 명칭 중복) · 제외
 *   충돌이 남아 있으면 가져오지 않는다 (자체 표준 약어는 유니크)
 */
const SOURCE_OPTIONS = SRC_OPTIONS.filter((o) => o.value !== 'JAS');
const KINDS = [
    { id: 'WORD', label: '단어', resKey: 'word', cntKey: 'wordCnt', nmTitle: '단어명', abbrTitle: '영문약어', refTitle: '영문명' },
    { id: 'TERM', label: '용어', resKey: 'term', cntKey: 'termCnt', nmTitle: '용어명', abbrTitle: '영문약어', refTitle: '구성 단어 · 도메인' },
    { id: 'DOMAIN', label: '도메인', resKey: 'domain', cntKey: 'domainCnt', nmTitle: '도메인명', abbrTitle: '분류어', refTitle: '그룹 · 데이터 타입' },
];
const TARGET_OPTIONS = [
    { value: 'ALL', label: '단어 + 용어 + 도메인' },
    ...KINDS.map((k) => ({ value: k.id, label: k.label })),
];
const DUP_OPTIONS = [
    { value: 'KEEP', label: 'As-Is 유지 후 수정' },
    { value: 'EXCLUDE', label: '충돌 건 자동 제외' },
];
const ROW_SE = {
    MODIFY: { label: '수정', className: 'modify' },
    KEEP: { label: '유지', className: 'keep' },
    CONFLICT: { label: '충돌', className: 'conflict' },
    NEW: { label: '신규', className: 'new' },
    EXCLUDE: { label: '제외', className: 'exclude' },
    CHECKING: { label: '확인 중', className: 'keep' },
};
const ROW_SE_OPTIONS = ['NEW', 'MODIFY', 'KEEP', 'CONFLICT', 'EXCLUDE'].map((v) => ({ value: v, label: ROW_SE[v].label }));
const ABBR_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const PAGE_SIZE = 15;
const EMPTY_ROWS = { WORD: [], TERM: [], DOMAIN: [] };

const srcLabel = (srcSe) => SOURCE_OPTIONS.find((o) => o.value === srcSe)?.label.replace(/\s*\(.*\)$/, '') ?? srcSe;
const jasKey = (row) => `${row.toBeNm}|${row.toBeAbbr}`;
const isModified = (row) => row.toBeNm !== row.asIsNm || row.toBeAbbr !== (row.asIsAbbr ?? '');

/* 행 하나만 보고 정하는 구분 (목록 안 중복은 withBatchDup 에서) */
function baseRowSe(row) {
    if (row.excluded) return { se: 'EXCLUDE', reason: row.exclRsn ?? undefined };
    if (!row.toBeNm || !row.toBeAbbr) return { se: 'CONFLICT', reason: row.stdSe === 'DOMAIN' && !row.toBeAbbr ? '분류어 지정 필요' : '명칭 · 약어 필요' };
    if (!ABBR_PATTERN.test(row.toBeAbbr)) {
        return { se: 'CONFLICT', reason: row.toBeAbbr.includes(',') ? '분류어 1개만 지정' : '약어 형식 (영문 대문자 · 숫자 · _)' };
    }
    if (row.jasKey !== jasKey(row)) return { se: 'CHECKING' };
    if (row.jasAbbrNm) {
        return row.jasAbbrNm === row.toBeNm ? { se: 'KEEP', reason: '자체 표준과 동일' } : { se: 'CONFLICT', reason: `약어 중복 (${row.jasAbbrNm})` };
    }
    if (row.jasNmAbbr) return { se: 'CONFLICT', reason: `의미 중복 (${row.jasNmAbbr})` };
    return { se: isModified(row) ? 'MODIFY' : 'NEW' };
}

/* 가져올 행(신규 · 수정)끼리 약어 · 명칭이 겹치면 충돌. 서버도 같은 기준으로 막는다 */
function withBatchDup(rows) {
    const based = rows.map((row) => ({ ...row, ...baseRowSe(row) }));
    const abbrCnt = new Map();
    const nmCnt = new Map();
    based.filter((r) => r.se === 'NEW' || r.se === 'MODIFY').forEach((r) => {
        abbrCnt.set(r.toBeAbbr, (abbrCnt.get(r.toBeAbbr) ?? 0) + 1);
        nmCnt.set(r.toBeNm, (nmCnt.get(r.toBeNm) ?? 0) + 1);
    });
    return based.map((r) => {
        if (r.se !== 'NEW' && r.se !== 'MODIFY') return r;
        if (abbrCnt.get(r.toBeAbbr) > 1) return { ...r, se: 'CONFLICT', reason: '목록 내 약어 중복' };
        if (nmCnt.get(r.toBeNm) > 1) return { ...r, se: 'CONFLICT', reason: '목록 내 명칭 중복' };
        return r;
    });
}

/* 용어의 구성 단어 : 자체 표준단어에 없으면 이번에 같이 가져오는 단어(신규 · 수정)여야 한다. 서버도 같은 기준으로 막는다
   As-Is 약어 기준으로 조회한 값이라 To-Be 약어를 바꾼 행은 가져오기 실행 때 서버가 다시 본다 */
function withWordCheck(terms, words) {
    const importAbbrs = new Set(words.filter((w) => w.se === 'NEW' || w.se === 'MODIFY').map((w) => w.toBeAbbr));
    return terms.map((t) => {
        if ((t.se !== 'NEW' && t.se !== 'MODIFY') || t.toBeAbbr !== t.asIsAbbr.toUpperCase()) return t;
        const missing = t.missingWords.filter((abbr) => !importAbbrs.has(abbr));
        return missing.length === 0 ? t : { ...t, se: 'CONFLICT', reason: `단어 ${missing.join(', ')} 없음 (단어도 가져오기)` };
    });
}

function toRow(stdSe, res) {
    const row = {
        key: `${stdSe}:${res.srcId}`,
        stdSe,
        srcId: res.srcId,
        srcNo: res.srcNo,
        asIsNm: res.asIsNm ?? '',
        asIsAbbr: res.asIsAbbr ?? '',
        refInfo: res.refInfo,
        toBeNm: res.asIsNm ?? '',
        toBeAbbr: (res.asIsAbbr ?? '').toUpperCase(),
        excluded: false,
        jasAbbrNm: res.jasAbbrNm ?? null,
        jasNmAbbr: res.jasNmAbbr ?? null,
        termCnt: Number(res.termCnt ?? 0),
        missingWords: res.missingWords ? res.missingWords.split(',') : [],   // 용어 : 자체 표준단어에 없는 구성 단어 약어 (As-Is 약어 기준)
        exclRsn: null,
    };
    // 목록 조회의 겹침 정보는 As-Is 기준. 대문자로 맞춘 To-Be 와 같을 때만 그대로 쓴다 (다르면 확인 중 → 재검사)
    row.jasKey = `${row.asIsNm}|${row.asIsAbbr}` === jasKey(row) ? jasKey(row) : null;
    row.org = { jasKey: row.jasKey, jasAbbrNm: row.jasAbbrNm, jasNmAbbr: row.jasNmAbbr };
    return row;
}

/* 도메인 고르기 (조회할 때 항상)
   자체 표준은 분류어(약어)당 도메인이 1개라(약어 유니크), 공통 표준에서 같은 분류어를 쓰는 도메인(금액N13 · 금액N15 …)은
   용어가 가장 많이 쓰는 1개만 남기고 나머지는 이유와 함께 제외한다. 이 도메인을 쓰는 용어는 가져올 때 같은 분류어의 자체 도메인에 연결된다
   분류어가 없는 원본 도메인(연월일C8 등)도 제외한다. [복원] 후 분류어를 정하면 가져올 수 있다 */
function pickDomains(rows) {
    const best = new Map();
    rows.forEach((r) => {
        if (!r.toBeAbbr || r.jasAbbrNm) return;
        const b = best.get(r.toBeAbbr);
        if (!b || r.termCnt > b.termCnt) best.set(r.toBeAbbr, r);
    });
    return rows.map((r) => {
        if (!r.toBeAbbr) return { ...r, excluded: true, exclRsn: '원본에 분류어 없음 (복원 후 분류어 지정)' };
        if (r.jasAbbrNm) return r;      // 자체 표준에 이미 같은 분류어 : 유지 · 충돌로 그대로 보여 준다
        const b = best.get(r.toBeAbbr);
        return b === r ? r : { ...r, excluded: true, exclRsn: `분류어 ${r.toBeAbbr} 는 1개만 (${b.asIsNm} 가져옴)` };
    });
}

/* 중복 처리 '충돌 건 자동 제외' : 충돌 행과, 목록 안에서 앞 행과 겹치는 행을 제외 (앞 행은 남긴다) */
function excludeConflicts(rows) {
    const seenAbbr = new Set();
    const seenNm = new Set();
    return rows.map((row) => {
        const { se } = baseRowSe(row);
        const dup = seenAbbr.has(row.toBeAbbr) || seenNm.has(row.toBeNm);
        if (se === 'CONFLICT' || ((se === 'NEW' || se === 'MODIFY') && dup)) return { ...row, excluded: true };
        if (se === 'NEW' || se === 'MODIFY') {
            seenAbbr.add(row.toBeAbbr);
            seenNm.add(row.toBeNm);
        }
        return row;
    });
}

export default function StdImport() {
    return <ProjectRequired title="표준사전 가져오기"><StdImportView/></ProjectRequired>;
}

function StdImportView() {
    const [param, setParam] = useState({ srcSe: 'MCEE', target: 'ALL', dupMode: 'KEEP', keyword: '', rowSe: '' });
    const [loaded, setLoaded] = useState(null);     // 조회 시점의 원본 · 대상 (가져오기 실행 기준)
    const [rows, setRows] = useState(EMPTY_ROWS);
    const [srcCnt, setSrcCnt] = useState(null);
    const [tab, setTab] = useState('WORD');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [importing, setImporting] = useState(false);
    const isManager = useStdManager();   // 가져오기 실행은 표준관리자 · DB관리자만 (조회는 누구나)

    const kinds = loaded ? KINDS.filter((k) => loaded.target === 'ALL' || loaded.target === k.id) : KINDS;
    const judged = useMemo(() => {
        const word = withBatchDup(rows.WORD);
        return { WORD: word, TERM: withWordCheck(withBatchDup(rows.TERM), word), DOMAIN: withBatchDup(rows.DOMAIN) };
    }, [rows]);
    const allRows = [...judged.DOMAIN, ...judged.WORD, ...judged.TERM];
    const count = (list, se) => list.filter((r) => r.se === se).length;
    const modifiedRows = allRows.filter((r) => isModified(r));

    const tabRows = tab === 'HISTORY' ? modifiedRows : (judged[tab] ?? []);
    const visible = param.rowSe ? tabRows.filter((r) => r.se === param.rowSe) : tabRows;
    const totalPage = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
    const curPage = Math.min(page, totalPage);
    const pageRows = visible.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

    // force : 가져오기 직후 재조회처럼 수정 내용을 버려도 될 때
    function search({ force = false } = {}) {
        // 조회할 때 자동으로 뺀 도메인(exclRsn)은 사용자가 고친 것이 아니다
        const hasEdit = allRows.some((r) => (r.excluded && !r.exclRsn) || isModified(r));
        if (!force && hasEdit && !confirm('수정 · 제외한 내용이 있습니다. 다시 조회하면 사라집니다. 계속할까요?')) return;

        const { srcSe, target, dupMode, keyword } = param;
        setLoading(true);
        apiCall.get('/std/import', { srcSe, stdSe: target, keyword },
            (res) => {
                const next = {};
                KINDS.forEach((k) => {
                    const rows0 = (res[k.resKey] ?? []).map((r) => toRow(k.id, r));
                    const list = k.id === 'DOMAIN' ? pickDomains(rows0) : rows0;
                    next[k.id] = dupMode === 'EXCLUDE' ? excludeConflicts(list) : list;
                });
                setRows(next);
                setSrcCnt(res.srcCnt);
                setLoaded({ srcSe, target });
                setTab(target === 'ALL' ? 'WORD' : target);
                setPage(1);
                setLoading(false);
                // 대문자로 맞추면서 As-Is 와 달라진 약어는 바로 재검사
                Object.values(next).flat().filter((r) => r.jasKey === null).forEach(checkJas);
            },
            (err) => {
                setLoading(false);
                alert(err?.message || '원본 사전을 불러오지 못했습니다.');
            });
    }

    function reset() {
        setParam({ srcSe: 'MCEE', target: 'ALL', dupMode: 'KEEP', keyword: '', rowSe: '' });
    }

    function updateRow(row, patch) {
        setRows((prev) => ({
            ...prev,
            [row.stdSe]: prev[row.stdSe].map((r) => r.key === row.key ? { ...r, ...patch } : r),
        }));
    }

    // To-Be 가 자체 표준과 겹치는지 서버에 확인 (입력칸을 벗어날 때). 응답이 왔을 때 값이 또 바뀌었으면 버린다
    function checkJas(row) {
        if (!row.toBeNm || !row.toBeAbbr || row.jasKey === jasKey(row)) return;
        const key = jasKey(row);
        apiCall.get('/std/import/check', { stdSe: row.stdSe, nm: row.toBeNm, abbr: row.toBeAbbr }, (res) => {
            setRows((prev) => ({
                ...prev,
                [row.stdSe]: prev[row.stdSe].map((r) => r.key === row.key && jasKey(r) === key
                    ? { ...r, jasKey: key, jasAbbrNm: res?.jasAbbrNm ?? null, jasNmAbbr: res?.jasNmAbbr ?? null }
                    : r),
            }));
        });
    }

    function revert(row) {
        updateRow(row, { toBeNm: row.asIsNm, toBeAbbr: row.asIsAbbr.toUpperCase(), ...row.org });
        if (!row.org.jasKey) checkJas({ ...row, toBeNm: row.asIsNm, toBeAbbr: row.asIsAbbr.toUpperCase(), jasKey: null });
    }

    function runImport() {
        if (!loaded) {
            alert('먼저 원본 사전을 조회해 주세요.');
            return;
        }
        const targets = kinds.flatMap((k) => judged[k.id]);
        const blocked = targets.filter((r) => r.se === 'CONFLICT' || r.se === 'CHECKING');
        if (blocked.length > 0) {
            alert(`충돌 · 확인 중인 행이 ${blocked.length}건 있습니다. To-Be 를 수정하거나 제외해 주세요.`);
            const first = kinds.find((k) => judged[k.id].some((r) => r.se === 'CONFLICT' || r.se === 'CHECKING'));
            setTab(first.id);
            setParam((prev) => ({ ...prev, rowSe: blocked.some((r) => r.se === 'CONFLICT') ? 'CONFLICT' : '' }));
            setPage(1);
            return;
        }
        const items = targets.filter((r) => r.se === 'NEW' || r.se === 'MODIFY');
        if (items.length === 0) {
            alert('가져올 행이 없습니다. (신규 · 수정 0건)');
            return;
        }
        const summary = kinds.map((k) => `${k.label} ${items.filter((r) => r.stdSe === k.id).length}`).join(' · ');
        if (!confirm(`${srcLabel(loaded.srcSe)} → 자체 표준\n${summary}건을 가져옵니다.`)) return;

        setImporting(true);
        apiCall.post('/std/import', {
            srcSe: loaded.srcSe,
            items: items.map(({ stdSe, srcId, toBeNm, toBeAbbr }) => ({ stdSe, srcId, toBeNm, toBeAbbr })),
        }, (res) => {
            setImporting(false);
            alert(`가져오기 완료 (${res.importNo})\n단어 ${res.wordCnt} · 용어 ${res.termCnt} · 도메인 ${res.dmnCnt}건, 그중 수정 ${res.mdfcnCnt}건`);
            search({ force: true });
        }, (err) => {
            setImporting(false);
            alert(err?.message || '가져오기 중 오류가 발생했습니다.');
        }, { timeout: 180000 });
    }

    function changeTab(id) {
        setTab(id);
        setPage(1);
    }

    function rowActions(row) {
        return (
            <div className="imp-actions">
                {isModified(row) && !row.excluded && (
                    <button type="button" className="btn-reset sm" onClick={() => revert(row)}>되돌리기</button>
                )}
                {row.excluded
                    ? <button type="button" className="btn-reset sm" onClick={() => updateRow(row, { excluded: false, exclRsn: null })}>복원</button>
                    : row.se !== 'KEEP' && <button type="button" className="btn-reset sm" onClick={() => updateRow(row, { excluded: true, exclRsn: null })}>제외</button>}
            </div>
        );
    }

    const kindOf = (stdSe) => KINDS.find((k) => k.id === stdSe);
    const curKind = kindOf(tab);
    const pendingCnt = (list) => count(list, 'NEW') + count(list, 'MODIFY');

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>표준사전 가져오기</h1>
                    <p>원천 표준사전(단어 · 용어 · 도메인)을 선택한 프로젝트의 자체 표준으로 가져오고, 명칭 · 약어를 As-Is / To-Be 로 수정합니다. 탭마다 최대 1,000건까지 조회됩니다.</p>
                </div>

                {/* ───────── 가져오기 조건 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">원본 사전</label>
                            <Select id="srcSe" options={SOURCE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">가져올 대상</label>
                            <Select id="target" options={TARGET_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">대상</label>
                            <Input value="자체 표준 (JAS)" readonly/>
                        </div>
                        <div>
                            <label className="search-label">중복 처리</label>
                            <Select id="dupMode" options={DUP_OPTIONS}/>
                        </div>
                    </div>
                    <div className="search-row">
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder="명칭 / 약어 입력 (비우면 앞에서부터 1,000건)"/>
                        </div>
                        <div>
                            <label className="search-label">구분</label>
                            <Select id="rowSe" placeholder="전체 구분" options={ROW_SE_OPTIONS}
                                    onChange={() => setPage(1)}/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={search} disabled={loading}>{loading ? '조회 중…' : '🔍 조회'}</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                        <button className="btn-write" onClick={runImport} disabled={importing || !loaded || !isManager}
                                title={isManager ? undefined : '이 프로젝트의 표준관리자와 DB관리자만 가져올 수 있습니다.'}>
                            {importing ? '가져오는 중…' : '가져오기 실행'}
                        </button>
                    </div>
                </div>

                <div className="imp-layout">
                    <div className="imp-main">
                        {/* ───────── 탭 영역 ───────── */}
                        <div className="std-tabs" role="tablist">
                            {kinds.map((k) => (
                                <button key={k.id} type="button" role="tab"
                                        aria-selected={tab === k.id}
                                        className={"std-tab" + (tab === k.id ? " active" : "")}
                                        onClick={() => changeTab(k.id)}>
                                    {k.label}
                                    <span className="cnt">{judged[k.id].length.toLocaleString()}</span>
                                    {count(judged[k.id], 'CONFLICT') > 0 && <span className="imp-tab-alert">{count(judged[k.id], 'CONFLICT')}</span>}
                                </button>
                            ))}
                            <button type="button" role="tab"
                                    aria-selected={tab === 'HISTORY'}
                                    className={"std-tab" + (tab === 'HISTORY' ? " active" : "")}
                                    onClick={() => changeTab('HISTORY')}>
                                변경 이력
                                <span className="cnt">{modifiedRows.length}</span>
                            </button>
                        </div>

                        {/* ───────── 매핑 표 ───────── */}
                        <div className="card board-card">
                            <table className="board-table imp-table">
                                <thead>
                                    <tr>
                                        <th className="col-se">구분</th>
                                        {tab === 'HISTORY' && <th>대상</th>}
                                        <th>As-Is {curKind?.nmTitle ?? '명칭'}</th>
                                        <th>As-Is {curKind?.abbrTitle ?? '약어'}</th>
                                        <th>To-Be {curKind?.nmTitle ?? '명칭'}</th>
                                        <th>To-Be {curKind?.abbrTitle ?? '약어'}</th>
                                        {tab !== 'HISTORY' && <th>{curKind.refTitle}</th>}
                                        <th className="col-actions">관리</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pageRows.length === 0 && (
                                        <tr>
                                            <td colSpan={7} className="empty">
                                                {!loaded ? '원본 사전을 고르고 [조회] 를 눌러 주세요.'
                                                    : tab === 'HISTORY' ? 'To-Be 로 수정한 행이 없습니다.' : '검색 결과가 없습니다.'}
                                            </td>
                                        </tr>
                                    )}
                                    {pageRows.map((row) => {
                                        const modified = isModified(row);
                                        return (
                                            <tr key={row.key} className={row.excluded ? 'imp-row-excluded' : undefined}>
                                                <td className="col-se">
                                                    <span className={`imp-badge ${ROW_SE[row.se].className}`}>{ROW_SE[row.se].label}</span>
                                                    {row.reason && <div className="std-sub">{row.reason}</div>}
                                                </td>
                                                {tab === 'HISTORY' && <td>{kindOf(row.stdSe).label}</td>}
                                                <td>{row.asIsNm || '-'}</td>
                                                <td><span className="std-abbr imp-wrap">{row.asIsAbbr || '-'}</span></td>
                                                <td>
                                                    <input className={"grid-input" + (row.toBeNm !== row.asIsNm ? ' imp-changed' : '')}
                                                           value={row.toBeNm}
                                                           disabled={row.excluded}
                                                           onChange={(e) => updateRow(row, { toBeNm: e.target.value })}
                                                           onBlur={(e) => {
                                                               const toBeNm = e.target.value.trim();
                                                               updateRow(row, { toBeNm });
                                                               checkJas({ ...row, toBeNm });
                                                           }}/>
                                                </td>
                                                <td>
                                                    <input className={"grid-input std-abbr" + (row.toBeAbbr !== row.asIsAbbr ? ' imp-changed' : '')}
                                                           value={row.toBeAbbr}
                                                           disabled={row.excluded}
                                                           onChange={(e) => updateRow(row, { toBeAbbr: e.target.value.toUpperCase().replace(/\s/g, '') })}
                                                           onBlur={() => checkJas(row)}/>
                                                </td>
                                                {tab !== 'HISTORY' && <td className="std-sub">{row.refInfo || '-'}</td>}
                                                <td className="col-actions">{(modified || row.se !== 'KEEP') && rowActions(row)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        <Pagination page={curPage} totalPage={totalPage} setPage={setPage} hideSingle />
                    </div>

                    {/* ───────── 가져오기 요약 ───────── */}
                    <aside className="card imp-summary">
                        <h3>가져오기 요약</h3>
                        <dl>
                            <dt>원본 / 대상</dt>
                            <dd>{loaded ? `${srcLabel(loaded.srcSe)} → 자체 표준` : '-'}</dd>
                            <dt>원본 전체 건수</dt>
                            <dd>{srcCnt ? KINDS.map((k) => `${k.label} ${Number(srcCnt[k.cntKey] ?? 0).toLocaleString()}`).join(' · ') : '-'}</dd>
                            <dt>조회 건수</dt>
                            <dd>{loaded ? kinds.map((k) => `${k.label} ${judged[k.id].length.toLocaleString()}`).join(' · ') : '-'}</dd>
                            <dt>가져올 건수</dt>
                            <dd className="imp-strong">{loaded ? kinds.map((k) => `${k.label} ${pendingCnt(judged[k.id])}`).join(' · ') : '-'}</dd>
                            <dt>수정 (To-Be)</dt>
                            <dd>{count(allRows, 'MODIFY')}건</dd>
                            <dt>유지 (이미 등록)</dt>
                            <dd>{count(allRows, 'KEEP')}건</dd>
                            <dt>충돌</dt>
                            <dd className={count(allRows, 'CONFLICT') > 0 ? 'imp-danger' : undefined}>
                                {count(allRows, 'CONFLICT')}건
                                {count(allRows, 'CHECKING') > 0 && ` (확인 중 ${count(allRows, 'CHECKING')})`}
                            </dd>
                            <dt>제외</dt>
                            <dd>{count(allRows, 'EXCLUDE')}건</dd>
                            <dt>이력 기록</dt>
                            <dd>행별 As-Is / To-Be 스냅샷 저장</dd>
                        </dl>
                        <p className="std-sub">충돌이 남아 있으면 가져오지 않습니다. To-Be 를 고치거나 [제외] 하세요. 용어는 이번에 가져온 도메인 · 같은 이름 · 같은 분류어의 자체 도메인 순으로 연결됩니다.</p>
                    </aside>
                </div>
            </div>
        </div>
    );
}
