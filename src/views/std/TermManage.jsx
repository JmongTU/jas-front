import { useEffect, useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import StdBadge, { SRC_OPTIONS } from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { TermFormModal, UploadModal, useStdManager } from "@/components/std/StdEditModals.jsx"

/* 표준용어 관리 (UID_DST_DIC_002) : 용어 관리 / 도메인 관리
   표준관리자는 자체 표준 용어를 등록 · 수정 · 삭제하고 엑셀로 일괄 등록한다 (구성 단어 · 도메인 · 데이터 타입 확인) */
const TABS = [
    { id: 'term', label: '용어 관리', apiUrl: '/std/term' },
    { id: 'domain', label: '도메인 관리', apiUrl: '/std/domain' },
];

const SRC_HEADER = { title: '출처', field: 'srcSeNm' };
const YN_MARK = (yn) => yn === 'Y' ? '●' : '';

const TERM_HEADERS = [
    SRC_HEADER,
    { title: '표준용어명', field: 'termNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    { title: '구성 단어', field: 'cmpsWordNm', render: (row) => row.cmpsWordNm || '-' },
    { title: '도메인', field: 'dmnAbbr', render: (row) => row.dmnAbbr ? `${row.dmnAbbr} (${row.dmnNm})` : '-' },
    { title: '데이터 타입', field: 'dataType', render: (row) => <span className="std-abbr">{row.dataType || '-'}</span> },
    { title: '개인정보', field: 'prvcYn', className: 'center', render: (row) => YN_MARK(row.prvcYn) },
    { title: '암호화', field: 'encptYn', className: 'center', render: (row) => YN_MARK(row.encptYn) },
    { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
];

const DOMAIN_HEADERS = [
    SRC_HEADER,
    { title: '도메인명', field: 'dmnNm' },
    { title: '그룹', field: 'dmnGroupNm', render: (row) => row.dmnGroupNm || '-' },
    { title: '분류어', field: 'dmnAbbr', render: (row) => <span className="std-abbr">{row.dmnAbbr || '-'}</span> },
    { title: '데이터 타입', field: 'dataType', render: (row) => <span className="std-abbr">{row.dataType}</span> },
    { title: '설명', field: 'dmnDc' },
    { title: '사용 용어 수', field: 'termCnt' },
];

const HEADERS = { term: TERM_HEADERS, domain: DOMAIN_HEADERS };

/* 관리 열 : 자체 표준 행에만 수정 · 삭제 */
function actionHeader(onEdit, onDelete) {
    return {
        title: '관리', field: '_action', className: 'center',
        render: (row) => row.srcSe === 'JAS' ? (
            <span className="std-row-btns">
                <button type="button" className="chat-btn" onClick={(e) => { e.stopPropagation(); onEdit(row); }}>수정</button>
                <button type="button" className="chat-btn danger" onClick={(e) => { e.stopPropagation(); onDelete(row); }}>삭제</button>
            </span>
        ) : <span className="std-sub">원천</span>,
    };
}

export default function TermManage() {
    return <ProjectRequired title="표준용어 관리"><TermManageView/></ProjectRequired>;
}

function TermManageView() {
    const [tab, setTab] = useState('term');
    const [param, setParam] = useState({ srcSe: "JAS", dmnId: "", keyword: "" });
    const [domainOptions, setDomainOptions] = useState([]);
    const [totalCnt, setTotalCnt] = useState(0);
    const [modal, setModal] = useState(null);       // { type: 'term', term } | { type: 'upload' }
    const gridRef = useRef(null);
    const isManager = useStdManager();

    const currentTab = TABS.find((t) => t.id === tab);

    // 도메인 선택지는 선택한 출처의 도메인 (출처를 바꾸면 도메인 선택은 비운다)
    useEffect(() => {
        apiCall.get('/std/domain', { srcSe: param.srcSe }, (res) => {
            setDomainOptions(res.map((d) => ({ value: d.dmnId, label: d.dmnAbbr ? `${d.dmnNm} (${d.dmnAbbr})` : d.dmnNm })));
        });
        setParam((prev) => ({ ...prev, dmnId: "" }));
    }, [param.srcSe]);

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        setParam({ srcSe: "JAS", dmnId: "", keyword: "" });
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

    const headers = isManager && tab === 'term'
        ? [...HEADERS[tab], actionHeader((term) => setModal({ type: 'term', term }), deleteTerm)]
        : HEADERS[tab];

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>표준용어 관리</h1>
                    <p>선택한 프로젝트의 표준단어 조합으로 생성된 표준용어와 도메인 매핑을 조회합니다. 최대 1,000건까지 표시합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">출처</label>
                            <Select id="srcSe" placeholder="전체 출처" options={SRC_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">도메인</label>
                            <Select id="dmnId" placeholder="전체 도메인" options={domainOptions}
                                    disabled={tab !== 'term'}/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder={tab === 'term' ? '용어명 / 영문약어 입력' : '도메인명 / 약어 입력'}/>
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
                <Grid
                    key={tab}
                    headers={headers}
                    apiUrl={currentTab.apiUrl}
                    param={param}
                    pagination={10}
                    ref={gridRef}
                    onLoad={(rows) => setTotalCnt(rows.length)}
                />
            </div>

            {modal?.type === 'term' && <TermFormModal term={modal.term} onClose={() => setModal(null)} onSaved={afterSave}/>}
            {modal?.type === 'upload' && <UploadModal stdSe="TERM" onClose={() => setModal(null)} onSaved={afterSave}/>}
        </div>
    );
}
