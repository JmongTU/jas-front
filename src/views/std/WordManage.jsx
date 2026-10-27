import { useRef, useState } from "react";
import apiCall from "@/js/api-call.js";
import Grid from '@/components/grid.jsx'
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import StdBadge, { SRC_OPTIONS, STTS_OPTIONS } from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { UploadModal, WordFormModal, useStdManager } from "@/components/std/StdEditModals.jsx"

/* 표준단어 관리 (UID_DST_DIC_001) : 단어 관리 / 유사어 / 폐기 단어
   표준관리자는 자체 표준 단어를 등록 · 수정 · 삭제하고 엑셀로 일괄 등록한다 (원천 사전은 조회만) */
const TABS = [
    { id: 'word', label: '단어 관리', apiUrl: '/std/word' },
    { id: 'synonym', label: '유사어', apiUrl: '/std/synonym' },
    { id: 'deprecated', label: '폐기 단어', apiUrl: '/std/word' },
];

const SRC_HEADER = { title: '출처', field: 'srcSeNm' };

const WORD_HEADERS = [
    SRC_HEADER,
    { title: '단어명', field: 'wordNm' },
    { title: '영문명', field: 'engNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    { title: '형태', field: 'wordSe', render: (row) => row.frmWordYn === 'Y' ? `${row.wordSe} · 형식단어` : row.wordSe },
    {
        title: '도메인', field: 'dmnNm',
        render: (row) => row.dmnAbbr ? `${row.dmnAbbr} (${row.dmnNm})` : (row.dmnNm || '-'),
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

const DEPRECATED_HEADERS = [
    SRC_HEADER,
    { title: '단어명', field: 'wordNm' },
    { title: '영문약어', field: 'engAbbrNm', render: (row) => <span className="std-abbr">{row.engAbbrNm}</span> },
    {
        title: '대체 단어', field: 'rplcWordNm',
        render: (row) => row.rplcWordNm
            ? <>{row.rplcWordNm} <span className="std-abbr">{row.rplcEngAbbrNm}</span></>
            : '미지정',
    },
    { title: '폐기 예정일', field: 'rplcDt', render: (row) => row.rplcDt || '-' },
    { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
];

const HEADERS = { word: WORD_HEADERS, synonym: SYNONYM_HEADERS, deprecated: DEPRECATED_HEADERS };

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

export default function WordManage() {
    return <ProjectRequired title="표준단어 관리"><WordManageView/></ProjectRequired>;
}

function WordManageView() {
    const [tab, setTab] = useState('word');
    const [param, setParam] = useState({ srcSe: "JAS", sttsCd: "", keyword: "" });
    const [totalCnt, setTotalCnt] = useState(0);
    const [modal, setModal] = useState(null);       // { type: 'word', word } | { type: 'upload' }
    const gridRef = useRef(null);
    const isManager = useStdManager();

    const currentTab = TABS.find((t) => t.id === tab);
    // 폐기 단어 탭은 상태를 폐기예정으로 고정 (탭 전환 시 조회 조건은 유지)
    const gridParam = tab === 'deprecated' ? { ...param, sttsCd: 'DEPRECATED' } : param;

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        setParam({ srcSe: "JAS", sttsCd: "", keyword: "" });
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
                    <p>선택한 프로젝트의 자체 표준과 원천 표준사전(기후부 · 환경공단 · 행정안전부 · 2차)의 표준단어를 조회합니다. 최대 1,000건까지 표시합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">출처</label>
                            <Select id="srcSe" placeholder="전체 출처" options={SRC_OPTIONS}
                                    disabled={tab === 'synonym'}/>
                        </div>
                        <div>
                            <label className="search-label">상태</label>
                            <Select id="sttsCd" placeholder="전체 상태" options={STTS_OPTIONS}
                                    disabled={tab !== 'word'}/>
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
                    param={gridParam}
                    pagination={10}
                    ref={gridRef}
                    onLoad={(rows) => setTotalCnt(rows.length)}
                />
            </div>

            {modal?.type === 'word' && <WordFormModal word={modal.word} onClose={() => setModal(null)} onSaved={afterSave}/>}
            {modal?.type === 'upload' && <UploadModal stdSe="WORD" onClose={() => setModal(null)} onSaved={afterSave}/>}
        </div>
    );
}
