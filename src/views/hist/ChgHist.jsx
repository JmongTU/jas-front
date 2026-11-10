import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import Grid from '@/components/grid.jsx'
import { Input, Select, DatePicker, FormProvider } from "@/components/InputForm.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import { ChgTyBadge, STD_SE_OPTIONS, CHG_TY_OPTIONS, defaultPeriod, dateStr } from "@/components/std/HistBadge.jsx"

/* 변경 이력 조회 : 프로젝트 표준사전(확정 영역)의 변경 1건 = 차수 1개
   신규 · 명칭 변경 · 속성 변경 · 통합 · 폐기 배지, 엑셀 다운로드, 행을 누르면 변경 상세로 */
const DETAIL_PATH = '/hist/ChgHistDetail';

export default function ChgHist() {
    return <ProjectRequired title="변경 이력 조회"><ChgHistView/></ProjectRequired>;
}

function initParam() {
    return { stdSe: "", chgTy: "", ...defaultPeriod(3), keyword: "" };
}

function ChgHistView() {
    const navigate = useNavigate();
    const [param, setParam] = useState(initParam);
    const [totalCnt, setTotalCnt] = useState(0);
    const gridRef = useRef(null);

    const headers = [
        { title: '이력번호', field: 'histNo', render: (row) => <span className="std-abbr">{row.histNo}</span> },
        { title: '대상 구분', field: 'stdSeNm' },
        {
            title: '대상명', field: 'stdNm',
            render: (row) => (
                <>
                    {row.chgTy === 'RENAME' && row.prevNm ? <><span className="hist-before">{row.prevNm}</span> → </> : null}
                    {row.stdNm}
                    <div className="std-sub std-abbr">{row.stdAbbr}</div>
                </>
            ),
        },
        { title: '변경 유형', field: 'chgTy', render: (row) => <ChgTyBadge chgTy={row.chgTy}/> },
        { title: '차수', field: 'stdOrdr', className: 'center' },
        { title: '변경자', field: 'chgrNm', render: (row) => row.chgrNm || '-' },
        { title: '변경일시', field: 'aplcnDt' },
        {
            title: '관리', field: '_action', className: 'center',
            render: (row) => (
                <span className="std-row-btns">
                    <button type="button" className="chat-btn" onClick={(e) => { e.stopPropagation(); goDetail(row); }}>상세</button>
                </span>
            ),
        },
    ];

    function goDetail(row) {
        navigate(DETAIL_PATH, { state: { histNo: row.histNo } });
    }

    function search() {
        if (param.fromDt && param.toDt && param.fromDt > param.toDt) {
            alert('기간의 시작일이 종료일보다 늦습니다.');
            return;
        }
        gridRef.current.doSearch();
    }

    function reset() {
        setParam(initParam());
    }

    function downloadExcel() {
        apiCall.download('/std/hist/excel', param, `표준_변경이력_${dateStr(new Date())}.xlsx`,
            (err) => alert(err?.message || '엑셀을 내려받지 못했습니다.'));
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>변경 이력 조회</h1>
                    <p>선택한 프로젝트 표준사전의 변경 이력을 조회합니다. 승인으로 확정된 차수마다 한 건씩 쌓이며, 최근 순으로 최대 1,000건까지 표시합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">대상 구분</label>
                            <Select id="stdSe" placeholder="전체 ( 단어 / 용어 / 도메인 )" options={STD_SE_OPTIONS}/>
                        </div>
                        <div>
                            <label className="search-label">변경 유형</label>
                            <Select id="chgTy" placeholder="전체 유형" options={CHG_TY_OPTIONS}/>
                        </div>
                        <div className="hist-period">
                            <label className="search-label">변경 기간</label>
                            <DatePicker id="fromDt" className="form-input"/>
                            <span>~</span>
                            <DatePicker id="toDt" className="form-input"/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder="대상명 / 약어 / ID 입력"/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-left std-sub">조회 결과 {totalCnt.toLocaleString()}건 · 행을 누르면 변경 상세로 이동합니다.</div>
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 조회</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                        <button className="btn-reset" onClick={downloadExcel}>엑셀 다운로드</button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={headers}
                    apiUrl="/std/hist"
                    param={param}
                    pagination={10}
                    ref={gridRef}
                    rowClick={goDetail}
                    onLoad={(rows) => setTotalCnt(rows.length)}
                />
            </div>
        </div>
    );
}
