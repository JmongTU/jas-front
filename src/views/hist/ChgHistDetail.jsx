import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { ChgTyBadge, PrcsBadge } from "@/components/std/HistBadge.jsx"
import ReqItemTable from "@/components/std/ReqItemTable.jsx"

/* 변경 상세 : 이력 1건의 변경 전 / 후 비교 · 영향 받는 용어 · 근거 승인 문서
   변경 이력 조회에서 넘어오면 그 이력을, 메뉴로 들어오면 이력번호를 입력해 조회한다 */
const LIST_PATH = '/hist/ChgHist';
const PRCS_PATH = '/hist/PrcsHist';

const TABS = [
    { id: 'compare', label: '변경 값 비교' },
    { id: 'impact', label: '영향 용어' },
    { id: 'doc', label: '승인 문서' },
];

export default function ChgHistDetail() {
    return <ProjectRequired title="변경 상세"><ChgHistDetailView/></ProjectRequired>;
}

function ChgHistDetailView() {
    const location = useLocation();
    const navigate = useNavigate();
    const [histNo, setHistNo] = useState(location.state?.histNo || '');
    const [detail, setDetail] = useState(null);
    const [error, setError] = useState('');
    const [tab, setTab] = useState('compare');

    useEffect(() => {
        if (location.state?.histNo) load(location.state.histNo);
    }, [location.state?.histNo]);

    function load(no = histNo) {
        const value = no.trim();
        if (!value) {
            alert('이력번호를 입력해 주세요. (예: HIS-W-W0114-2)');
            return;
        }
        setHistNo(value);
        apiCall.get('/std/hist/detail', { histNo: value },
            (res) => { setDetail(res); setError(''); },
            (err) => { setDetail(null); setError(err?.message || '이력을 불러오지 못했습니다.'); });
    }

    // 같은 표준의 이전 · 다음 차수로 이동 (이력번호 끝의 차수만 바꾼다)
    function moveOrdr(diff) {
        const { hist } = detail;
        const no = `HIS-${hist.stdSe.charAt(0)}-${hist.stdId}-${Number(hist.stdOrdr) + diff}`;
        load(no);
    }

    const hist = detail?.hist;

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>변경 상세</h1>
                    <p>선택한 변경 이력의 변경 전 / 후 값과 영향 받는 용어, 근거가 된 승인 문서를 확인합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && load()}>
                        <div>
                            <label className="search-label">이력번호</label>
                            <input className="form-input" value={histNo} placeholder="HIS-W-W0114-2"
                                   onChange={(e) => setHistNo(e.target.value)}/>
                        </div>
                        <div>
                            <label className="search-label">대상명</label>
                            <input className="form-input" readOnly value={hist ? `${hist.stdNm} ( ${hist.stdAbbr} )` : ''}/>
                        </div>
                        <div>
                            <label className="search-label">변경일시</label>
                            <input className="form-input" readOnly value={hist?.aplcnDt || ''}/>
                        </div>
                    </div>
                </div>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    {hist && (
                        <div className="btn-left">
                            <button className="btn-reset" disabled={Number(hist.stdOrdr) <= 1} onClick={() => moveOrdr(-1)}>‹ 이전 차수</button>
                            <span className="hist-ordr">차수 {hist.stdOrdr} / {hist.lastOrdr}</span>
                            <button className="btn-reset" disabled={Number(hist.stdOrdr) >= Number(hist.lastOrdr)} onClick={() => moveOrdr(1)}>다음 차수 ›</button>
                        </div>
                    )}
                    <div className="btn-right">
                        <button className="btn-search" onClick={() => load()}>🔍 조회</button>
                        <button className="btn-reset" onClick={() => navigate(LIST_PATH)}>이력 목록</button>
                    </div>
                </div>

                {!detail ? (
                    <div className="card detail-empty">
                        {error || '이력번호를 입력하고 조회하거나, 변경 이력 조회에서 이력을 선택해 주세요.'}
                        <button className="btn-reset" onClick={() => navigate(LIST_PATH)}>변경 이력 조회로 이동</button>
                    </div>
                ) : (
                    <>
                        {/* ───────── 탭 영역 ───────── */}
                        <div className="std-tabs" role="tablist">
                            {TABS.map((t) => (
                                <button key={t.id} type="button" role="tab"
                                        aria-selected={tab === t.id}
                                        className={"std-tab" + (tab === t.id ? " active" : "")}
                                        onClick={() => setTab(t.id)}>
                                    {t.label}
                                    {t.id === 'impact' && <span className="cnt">{detail.impact.length}</span>}
                                </button>
                            ))}
                        </div>

                        {tab === 'compare' && <CompareTable rows={detail.compare} isNew={hist.chgTy === 'NEW'}/>}
                        {tab === 'impact' && <ImpactTable rows={detail.impact} hist={hist}/>}
                        {tab === 'doc' && <DocPanel doc={detail.doc} hist={hist} onOpenHist={load} onOpenPrcs={() => navigate(PRCS_PATH)}/>}

                        {/* ───────── 변경 요약 ───────── */}
                        <div className="hist-summary-title">변경 요약</div>
                        <div className="detail-form hist-summary">
                            <SummaryRow label="변경 유형" value={<ChgTyBadge chgTy={hist.chgTy}/>}
                                        label2="대상" value2={`${hist.stdSeNm} · ${hist.stdId}`}/>
                            <SummaryRow label="변경 전 → 후"
                                        value={hist.chgTy === 'RENAME' ? `${hist.prevNm} → ${hist.stdNm}` : hist.stdNm}
                                        label2="변경자" value2={hist.chgrNm || '-'}/>
                            <SummaryRow label="근거" value={docLabel(detail.doc)}
                                        label2="반영 일시" value2={hist.aplcnDt}/>
                            <SummaryRow label="영향 용어" value={`${detail.impact.length}건`}
                                        label2="변경 사유" value2={hist.chgRsn || '-'}/>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

function docLabel(doc) {
    if (doc?.docSe === 'REQ') return `채팅 신청 ${doc.req.reqNo || '#' + doc.req.reqSn}`;
    if (doc?.docSe === 'IMPORT') return `표준사전 가져오기 ${doc.import.importNo || '#' + doc.import.importSn}`;
    return '근거 문서 없음';
}

function SummaryRow({ label, value, label2, value2 }) {
    return (
        <div className="form-row">
            <div className="form-label">{label}</div>
            <div className="form-value">{value}</div>
            <div className="form-label">{label2}</div>
            <div className="form-value">{value2}</div>
        </div>
    );
}

/* 변경 값 비교 : 바뀐 항목은 강조, 신규는 변경 전이 없다 */
function CompareTable({ rows, isNew }) {
    return (
        <div className="card board-card">
            <table className="board-table hist-compare">
                <thead>
                    <tr><th>항목</th><th>변경 전</th><th>변경 후</th><th className="center">변경 여부</th></tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.field} className={row.chgYn === 'Y' ? 'hist-changed' : undefined}>
                            <td>{row.itemNm}</td>
                            <td className="hist-before">{isNew ? '-' : (row.beforeVl || '-')}</td>
                            <td>{row.afterVl || '-'}</td>
                            <td className="center">
                                {isNew ? <span className="std-badge use">신규</span>
                                    : row.chgYn === 'Y' ? <span className="std-badge pending">변경</span>
                                    : <span className="std-sub">동일</span>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/* 영향 용어 : 단어는 그 약어를 쓰는 용어, 도메인은 그 도메인을 쓰는 용어 (최대 500건) */
function ImpactTable({ rows, hist }) {
    const guide = hist.stdSe === 'TERM'
        ? '용어는 다른 표준이 참조하지 않아 영향 받는 용어가 없습니다.'
        : hist.stdSe === 'WORD'
            ? `영문약어에 '${hist.stdAbbr}' 를 쓰는 용어입니다. 변경 전 약어로 만든 용어도 함께 찾습니다.`
            : `도메인 '${hist.stdNm}' 을 쓰는 용어입니다.`;
    return (
        <>
            <div className="std-sub hist-guide">{guide}</div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                        <tr><th>용어 ID</th><th>용어명</th><th>영문약어 (컬럼명)</th><th>도메인</th><th>데이터 타입</th></tr>
                    </thead>
                    <tbody>
                        {rows.length === 0 && <tr><td colSpan={5} className="empty">영향 받는 용어가 없습니다.</td></tr>}
                        {rows.map((row) => (
                            <tr key={row.termId}>
                                <td className="std-abbr">{row.termId}</td>
                                <td>{row.termNm}</td>
                                <td className="std-abbr">{row.engAbbrNm}</td>
                                <td>{row.dmnNm || '-'}</td>
                                <td className="std-abbr">{row.dataType || '-'}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* 승인 문서 : 채팅 신청(신청 · 항목) 또는 표준사전 가져오기 */
function DocPanel({ doc, hist, onOpenHist, onOpenPrcs }) {
    if (doc?.docSe === 'REQ') {
        const { req, items } = doc;
        return (
            <>
                <div className="detail-form">
                    <SummaryRow label="신청번호" value={req.reqNo || `#${req.reqSn}`} label2="처리 결과" value2={<PrcsBadge sttsCd={req.sttsCd}/>}/>
                    <SummaryRow label="신청자" value={req.reqUserNm} label2="신청일시" value2={req.submitDt || '-'}/>
                    <SummaryRow label="승인자" value={req.aprvrNm || '-'} label2="처리일시" value2={req.prcsDt || '-'}/>
                    <div className="form-row">
                        <div className="form-label">신청 내용</div>
                        <div className="form-value hist-pre">{req.reqCn || '-'}</div>
                    </div>
                    {req.rjctRsn && (
                        <div className="form-row">
                            <div className="form-label">반려 사유</div>
                            <div className="form-value hist-pre">{req.rjctRsn}</div>
                        </div>
                    )}
                </div>
                <ReqItemTable items={items} currentHistNo={hist.histNo} onOpenHist={onOpenHist}/>
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-reset" onClick={onOpenPrcs}>처리 이력에서 보기</button>
                    </div>
                </div>
            </>
        );
    }
    if (doc?.docSe === 'IMPORT') {
        const imp = doc.import;
        return (
            <div className="detail-form">
                <SummaryRow label="가져오기 번호" value={imp.importNo || `#${imp.importSn}`} label2="원천 사전" value2={imp.srcSe}/>
                <SummaryRow label="대상" value={imp.trgtSe || '-'} label2="반영 건수"
                            value2={`단어 ${imp.wordCnt ?? 0} · 용어 ${imp.termCnt ?? 0} · 도메인 ${imp.dmnCnt ?? 0} · 수정 ${imp.mdfcnCnt ?? 0}`}/>
                <SummaryRow label="실행자" value={imp.creatrNm} label2="실행일시" value2={imp.crtDt}/>
            </div>
        );
    }
    return (
        <div className="card detail-empty">
            이 변경에는 연결된 승인 문서(채팅 신청 · 표준사전 가져오기)가 없습니다.
            <span className="std-sub">변경 사유 : {hist.chgRsn || '-'}</span>
        </div>
    );
}
