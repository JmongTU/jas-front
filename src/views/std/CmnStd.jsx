import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Grid from '@/components/grid.jsx'
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import StdBadge, { SRC_OPTIONS } from "@/components/std/StdBadge.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { dmnLabel, dmnTitle, listCount } from "@/js/std-domain.js"

/* 공통표준 조회 : 기후부(MCEE) · 환경공단(KECO) · 행정안전부(MOIS) · 2차(HWIS2) 공통 표준의 단어 · 용어 · 도메인 (조회 전용)
   모든 프로젝트가 같이 보는 원본이다. 프로젝트 표준으로 쓰려면 표준사전 가져오기 · 채팅 신청으로 가져온다
   출처를 비우면 공통 표준 전체 (API 에 srcSe = 'CMN') */
const TABS = [
    { id: 'word', label: '단어', apiUrl: '/std/word' },
    { id: 'term', label: '용어', apiUrl: '/std/term' },
    { id: 'domain', label: '도메인', apiUrl: '/std/domain' },
];

const SOURCE_OPTIONS = SRC_OPTIONS.filter((o) => o.value !== 'JAS');
const SRC_HEADER = { title: '출처', field: 'srcSeNm' };
const YN_MARK = (yn) => yn === 'Y' ? '●' : '';
const abbr = (value) => <span className="std-abbr">{value || '-'}</span>;

const HEADERS = {
    word: [
        SRC_HEADER,
        { title: '단어명', field: 'wordNm' },
        { title: '영문명', field: 'engNm' },
        { title: '영문약어', field: 'engAbbrNm', render: (row) => abbr(row.engAbbrNm) },
        { title: '형태', field: 'wordSe', render: (row) => row.frmWordYn === 'Y' ? `${row.wordSe} · 형식단어` : row.wordSe },
        // 공통 표준 단어는 도메인 분류명만 있다 (한 분류명에 길이가 다른 도메인이 여러 개)
        { title: '도메인 분류', field: 'dmnNm', render: (row) => row.dmnNm || '-' },
        { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
    ],
    term: [
        SRC_HEADER,
        { title: '표준용어명', field: 'termNm' },
        { title: '영문약어', field: 'engAbbrNm', render: (row) => abbr(row.engAbbrNm) },
        { title: '구성 단어', field: 'cmpsWordNm', className: 'col-desc', render: (row) => <div className="cell-desc" title={row.cmpsWordNm || undefined}>{row.cmpsWordNm || '-'}</div> },
        {
            title: '도메인', field: 'dmnNm',
            render: (row) => <span title={dmnTitle(row)}>{row.dmnAbbr ? `${row.dmnAbbr} (${dmnLabel(row)})` : (dmnLabel(row) || '-')}</span>,
        },
        { title: '데이터 타입', field: 'dataType', render: (row) => abbr(row.dataType) },
        { title: '개인정보', field: 'prvcYn', className: 'center', render: (row) => YN_MARK(row.prvcYn) },
        { title: '암호화', field: 'encptYn', className: 'center', render: (row) => YN_MARK(row.encptYn) },
        { title: '상태', field: 'sttsCd', render: (row) => <StdBadge sttsCd={row.sttsCd}/> },
    ],
    domain: [
        SRC_HEADER,
        { title: '도메인명', field: 'dmnNm', render: (row) => <span title={dmnTitle(row)}>{dmnLabel(row)}</span> },
        { title: '그룹', field: 'dmnGroupNm', render: (row) => row.dmnGroupNm || '-' },
        { title: '분류어', field: 'dmnAbbr', render: (row) => abbr(row.dmnAbbr) },
        { title: '데이터 타입', field: 'dataType', render: (row) => abbr(row.dataType) },
        // 설명은 길이가 제각각이라 칸 너비를 고정하고, 길면 줄을 바꿔 칸 안에서만 세로 스크롤
        { title: '설명', field: 'dmnDc', className: 'col-desc', render: (row) => <div className="cell-desc" title={row.dmnDc || undefined}>{row.dmnDc || '-'}</div> },
        { title: '사용 용어 수', field: 'termCnt' },
    ],
};

const PLACEHOLDER = { word: '단어명 / 영문약어 입력', term: '용어명 / 영문약어 입력', domain: '도메인명 / 분류어 입력' };

function initParam() {
    return { srcSe: "", keyword: "" };
}

export default function CmnStd() {
    return <ProjectRequired title="공통표준 조회"><CmnStdView/></ProjectRequired>;
}

function CmnStdView() {
    const navigate = useNavigate();
    const [tab, setTab] = useState('word');
    const [param, setParam] = useState(initParam);
    const [totalCnt, setTotalCnt] = useState(0);
    const gridRef = useRef(null);

    const currentTab = TABS.find((t) => t.id === tab);
    const gridParam = { ...param, srcSe: param.srcSe || 'CMN' };

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>공통표준 조회</h1>
                    <p>기후부 · 환경공단 · 행정안전부 · 2차 공통 표준의 단어 · 용어 · 도메인을 조회합니다. 모든 프로젝트가 같이 보는 원본이라 여기서 고치지 않습니다. 한 번에 1,000건까지 표시하니 더 보려면 검색어로 좁혀 주세요.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && gridRef.current.doSearch()}>
                        <div>
                            <label className="search-label">출처</label>
                            <Select id="srcSe" placeholder="공통 표준 전체" options={SOURCE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder={PLACEHOLDER[tab]}/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-left std-sub">프로젝트 표준으로 쓰려면 표준사전 가져오기로 가져오세요. 출처 순서가 적용 우선순위입니다.</div>
                    <div className="btn-right">
                        <button className="btn-search" onClick={() => gridRef.current.doSearch()}>🔍 조회</button>
                        <button className="btn-reset" onClick={() => setParam(initParam())}>초기화</button>
                        <button className="btn-reset" onClick={() => navigate('/std/StdImport')}>표준사전 가져오기</button>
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
                    headers={HEADERS[tab]}
                    apiUrl={currentTab.apiUrl}
                    param={gridParam}
                    pagination={10}
                    ref={gridRef}
                    onLoad={(rows) => setTotalCnt(listCount(rows))}
                />
            </div>
        </div>
    );
}
