import { useEffect, useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Input, Select, DatePicker, FormProvider } from "@/components/InputForm.jsx"
import StdBadge from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { DomainFormModal, TermFormModal, UploadModal, useStdManager } from "@/components/std/StdEditModals.jsx"
import CodeValPanel from "@/components/std/CodeValPanel.jsx"
import { dmnLabel, dmnTitle, listCount, recentMonth } from "@/js/std-domain.js"

/* 표준용어 관리 (UID_DST_DIC_002) : 용어 관리 / 도메인 관리 / 코드 관리
   선택한 프로젝트의 자체 표준(JAS)만 본다. 공통 표준은 공통표준 조회 메뉴에서 본다
   표준관리자는 자체 표준 용어를 등록 · 수정 · 삭제하고 엑셀로 일괄 등록한다 (구성 단어 · 도메인 · 데이터 타입 확인)
   코드 관리는 코드성 용어(도메인 CD)의 코드값을 관리한다 (자체 표준만) */
const TABS = [
    { id: 'term', label: '용어 관리', apiUrl: '/std/term' },
    { id: 'domain', label: '도메인 관리', apiUrl: '/std/domain' },
    { id: 'code', label: '코드 관리' },
];

const YN_MARK = (yn) => yn === 'Y' ? '●' : '';

const TERM_HEADERS = [
    { title: '표준용어명', field: 'termNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    { title: '구성 단어', field: 'cmpsWordNm', render: (row) => row.cmpsWordNm || '-' },
    { title: '도메인', field: 'dmnAbbr', render: (row) => <span title={dmnTitle(row)}>{row.dmnAbbr ? `${row.dmnAbbr} (${dmnLabel(row)})` : (dmnLabel(row) || '-')}</span> },
    { title: '데이터 타입', field: 'dataType', render: (row) => <span className="std-abbr">{row.dataType || '-'}</span> },
    { title: '개인정보', field: 'prvcYn', className: 'center', render: (row) => YN_MARK(row.prvcYn) },
    { title: '암호화', field: 'encptYn', className: 'center', render: (row) => YN_MARK(row.encptYn) },
    { title: '수정일', field: 'mdfcnDt' },
    { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
];

const DOMAIN_HEADERS = [
    { title: '도메인명', field: 'dmnNm', render: (row) => <span title={dmnTitle(row)}>{dmnLabel(row)}</span> },
    { title: '그룹', field: 'dmnGroupNm', render: (row) => row.dmnGroupNm || '-' },
    { title: '분류어', field: 'dmnAbbr', render: (row) => <span className="std-abbr">{row.dmnAbbr || '-'}</span> },
    { title: '데이터 타입', field: 'dataType', render: (row) => <span className="std-abbr">{row.dataType}</span> },
    { title: '설명', field: 'dmnDc' },
    { title: '사용 용어 수', field: 'termCnt' },
    { title: '수정일', field: 'mdfcnDt' },
];

const HEADERS = { term: TERM_HEADERS, domain: DOMAIN_HEADERS };

/* 관리 열 : 수정 · 삭제 */
function actionHeader(onEdit, onDelete) {
    return {
        title: '관리', field: '_action', className: 'center',
        render: (row) => (
            <span className="std-row-btns">
                <button type="button" className="chat-btn" onClick={(e) => { e.stopPropagation(); onEdit(row); }}>수정</button>
                <button type="button" className="chat-btn danger" onClick={(e) => { e.stopPropagation(); onDelete(row); }}>삭제</button>
            </span>
        ),
    };
}

/* 조회조건 기본값 : 수정일자는 최근 한 달 */
function initParam() {
    return { srcSe: "JAS", dmnId: "", ...recentMonth(), keyword: "" };
}

export default function TermManage() {
    return <ProjectRequired title="표준용어 관리"><TermManageView/></ProjectRequired>;
}

function TermManageView() {
    const [tab, setTab] = useState('term');
    const [param, setParam] = useState(initParam);
    const [domainOptions, setDomainOptions] = useState([]);
    const [totalCnt, setTotalCnt] = useState(0);
    const [modal, setModal] = useState(null);       // { type: 'term', term } | { type: 'upload' }
    const gridRef = useRef(null);
    const codeRef = useRef(null);
    const isManager = useStdManager();
    const isCode = tab === 'code';

    const currentTab = TABS.find((t) => t.id === tab);

    // 도메인 선택지 : 이 프로젝트의 자체 도메인
    useEffect(() => {
        apiCall.get('/std/domain', { srcSe: 'JAS' }, (res) => {
            setDomainOptions(res.map((d) => ({ value: d.dmnId, label: `${dmnLabel(d)}${d.dmnAbbr ? ` (${d.dmnAbbr})` : ''}` })));
        });
    }, []);

    function search() {
        (isCode ? codeRef : gridRef).current.doSearch();
    }

    function reset() {
        setParam(initParam());
    }

    function afterSave() {
        setModal(null);
        gridRef.current.doSearch({ keepPage: true });
    }

    function deleteTerm(row) {
        if (!confirm(`'${row.termNm}(${row.engAbbrNm})' 용어를 삭제할까요?`)) return;
        apiCall.delete(`/std/term?termId=${encodeURIComponent(row.termId)}`, {},
            () => gridRef.current.doSearch({ keepPage: true }),
            (err) => alert(err?.message || '삭제하지 못했습니다.'));
    }

    function deleteDomain(row) {
        if (!confirm(`'${row.dmnNm}(${row.dmnAbbr})' 도메인을 삭제할까요?`)) return;
        apiCall.delete(`/std/domain?dmnId=${encodeURIComponent(row.dmnId)}`, {},
            () => gridRef.current.doSearch({ keepPage: true }),
            (err) => alert(err?.message || '삭제하지 못했습니다.'));
    }

    const headers = !isManager || isCode ? HEADERS[tab]
        : tab === 'term'
            ? [...HEADERS.term, actionHeader((term) => setModal({ type: 'term', term }), deleteTerm)]
            : [...HEADERS.domain, actionHeader((domain) => setModal({ type: 'domain', domain }), deleteDomain)];

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>표준용어 관리</h1>
                    <p>선택한 프로젝트의 표준단어 조합으로 만든 자체 표준용어와 도메인을 조회합니다. 공통 표준은 공통표준 조회 메뉴에서 봅니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">도메인</label>
                            <Select id="dmnId" placeholder="전체 도메인" options={domainOptions}
                                    disabled={tab !== 'term'}/>
                        </div>
                        <div className="hist-period std-period" style={isCode ? { display: 'none' } : undefined}>
                            <label className="search-label">수정일자</label>
                            <DatePicker id="fromDt" className="form-input"/>
                            <span>~</span>
                            <DatePicker id="toDt" className="form-input"/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder={tab === 'domain' ? '도메인명 / 약어 입력' : '용어명 / 영문약어 입력'}/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 조회</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                        {isManager && tab === 'term' && <>
                            <button className="btn-reset" onClick={() => setModal({ type: 'upload' })}>엑셀 업로드</button>
                            <button className="btn-write" onClick={() => setModal({ type: 'term', term: null })}>+ 용어 등록</button>
                        </>}
                        {isManager && tab === 'domain' && (
                            <button className="btn-write" onClick={() => setModal({ type: 'domain', domain: null })}>+ 도메인 등록</button>
                        )}
                    </div>
                </div>

                {/* ───────── 탭 영역 ───────── */}
                <div className="std-tabs" role="tablist">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab"
                                aria-selected={tab === t.id}
                                className={"std-tab" + (tab === t.id ? " active" : "")}
                                onClick={() => setTab(t.id)}>
                            {t.label}
                            {tab === t.id && <span className="cnt">{totalCnt}</span>}
                        </button>
                    ))}
                </div>

                {/* ───────── 목록 영역 ───────── */}
                {isCode ? (
                    <CodeValPanel keyword={param.keyword} isManager={isManager} ref={codeRef}
                                  onLoad={(rows) => setTotalCnt(rows.length.toLocaleString())}/>
                ) : (
                    <Grid
                        key={tab}
                        headers={headers}
                        apiUrl={currentTab.apiUrl}
                        param={param}
                        pagination={10}
                        ref={gridRef}
                        onLoad={(rows) => setTotalCnt(listCount(rows))}
                    />
                )}
            </div>

            {modal?.type === 'term' && <TermFormModal term={modal.term} onClose={() => setModal(null)} onSaved={afterSave}/>}
            {modal?.type === 'domain' && <DomainFormModal domain={modal.domain} onClose={() => setModal(null)} onSaved={afterSave}/>}
            {modal?.type === 'upload' && <UploadModal stdSe="TERM" onClose={() => setModal(null)} onSaved={afterSave}/>}
        </div>
    );
}
