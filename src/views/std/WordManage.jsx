import { useRef, useState } from "react";
import apiCall from "@/js/api-call.js";
import Grid from '@/components/grid.jsx'
import { Input, Select, DatePicker, FormProvider } from "@/components/InputForm.jsx"
import StdBadge, { sttsOptions } from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { UploadModal, WordFormModal, useStdManager } from "@/components/std/StdEditModals.jsx"
import { dmnLabel, dmnTitle, listCount, recentMonth } from "@/js/std-domain.js"

/* 표준단어 관리 (UID_DST_DIC_001) : 단어 관리 / 유사어
   폐기예정 단어는 단어 관리 탭에서 상태로 거른다 (따로 탭을 두지 않는다)
   선택한 프로젝트의 자체 표준(JAS)만 본다. 공통 표준(기후부 · 환경공단 · 행정안전부 · 2차)은 공통표준 조회 메뉴에서 본다
   표준관리자는 자체 표준 단어를 등록 · 수정 · 삭제하고 엑셀로 일괄 등록한다 */
const TABS = [
    { id: 'word', label: '단어 관리', apiUrl: '/std/word' },
    { id: 'synonym', label: '유사어', apiUrl: '/std/synonym' },
];

const WORD_HEADERS = [
    { title: '단어명', field: 'wordNm' },
    { title: '영문명', field: 'engNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    { title: '형태', field: 'wordSe', render: (row) => row.frmWordYn === 'Y' ? `${row.wordSe} · 형식단어` : row.wordSe },
    {
        // 분류어가 같은 자체 도메인 → AMT (금액(15))
        title: '도메인', field: 'dmnNm',
        render: (row) => <span title={dmnTitle(row)}>{row.dmnAbbr ? `${row.dmnAbbr} (${dmnLabel(row)})` : (dmnLabel(row) || '-')}</span>,
    },
    {
        title: '등록자', field: 'creatrNm',
        render: (row) => (
            <>
                {row.creatrNm || '-'}
                <div className="std-sub">{row.crtDt}</div>
            </>
        ),
    },
    { title: '수정일', field: 'mdfcnDt' },
    { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
];

const SYNONYM_HEADERS = [
    { title: '유사어', field: 'synNm' },
    { title: '유사어 약어', field: 'synAbbr', render: (row) => <span className="std-abbr">{row.synAbbr || '-'}</span> },
    { title: '구분', field: 'stdSeNm' },
    { title: '표준명', field: 'stdNm' },
    { title: '표준 약어', field: 'stdAbbr', render: (row) => <span className="std-abbr">{row.stdAbbr}</span> },
    { title: '등록자', field: 'creatrNm', render: (row) => row.creatrNm || '-' },
    { title: '등록일', field: 'crtDt' },
];

const HEADERS = { word: WORD_HEADERS, synonym: SYNONYM_HEADERS };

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
    return { srcSe: "JAS", sttsCd: "", ...recentMonth(), keyword: "" };
}

export default function WordManage() {
    return <ProjectRequired title="표준단어 관리"><WordManageView/></ProjectRequired>;
}

function WordManageView() {
    const [tab, setTab] = useState('word');
    const [param, setParam] = useState(initParam);
    const [totalCnt, setTotalCnt] = useState(0);
    const [modal, setModal] = useState(null);       // { type: 'word', word } | { type: 'upload' }
    const gridRef = useRef(null);
    const isManager = useStdManager();

    const currentTab = TABS.find((t) => t.id === tab);

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        setParam(initParam());
    }

    function afterSave() {
        setModal(null);
        gridRef.current.doSearch({ keepPage: true });
    }

    function deleteWord(row) {
        if (!confirm(`'${row.wordNm}(${row.engAbbrNm})' 단어를 삭제할까요?\n이 단어의 동의어도 함께 지워집니다.`)) return;
        apiCall.delete(`/std/word?wordId=${encodeURIComponent(row.wordId)}`, {},
            () => gridRef.current.doSearch({ keepPage: true }),
            (err) => alert(err?.message || '삭제하지 못했습니다.'));
    }

    const headers = isManager && tab !== 'synonym'
        ? [...HEADERS[tab], actionHeader((word) => setModal({ type: 'word', word }), deleteWord)]
        : HEADERS[tab];

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>표준단어 관리</h1>
                    <p>선택한 프로젝트의 자체 표준단어를 조회합니다. 공통 표준은 공통표준 조회 메뉴에서 봅니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">상태</label>
                            <Select id="sttsCd" placeholder="전체 상태" options={sttsOptions()}
                                    disabled={tab !== 'word'}/>
                        </div>
                        <div className="hist-period std-period">
                            <label className="search-label">수정일자</label>
                            <DatePicker id="fromDt" className="form-input"/>
                            <span>~</span>
                            <DatePicker id="toDt" className="form-input"/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder="단어명 / 영문약어 입력"/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 조회</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                        {isManager && <>
                            <button className="btn-reset" onClick={() => setModal({ type: 'upload' })}>엑셀 업로드</button>
                            <button className="btn-write" onClick={() => setModal({ type: 'word', word: null })}>+ 단어 등록</button>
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
                    onLoad={(rows) => setTotalCnt(listCount(rows))}
                />
            </div>

            {modal?.type === 'word' && <WordFormModal word={modal.word} onClose={() => setModal(null)} onSaved={afterSave}/>}
            {modal?.type === 'upload' && <UploadModal stdSe="WORD" onClose={() => setModal(null)} onSaved={afterSave}/>}
        </div>
    );
}
