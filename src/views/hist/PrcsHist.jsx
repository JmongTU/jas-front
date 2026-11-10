import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import apiCall from "@/js/api-call.js";
import Grid from '@/components/grid.jsx'
import { Input, Select, DatePicker, FormProvider } from "@/components/InputForm.jsx"
import ProjectRequired from "@/components/std/ProjectRequired.jsx"
import ReqItemTable from "@/components/std/ReqItemTable.jsx"
import { PrcsBadge, PRCS_OPTIONS, defaultPeriod, dateStr } from "@/components/std/HistBadge.jsx"

/* 처리 이력 : 채팅 표준 신청 중 승인 · 부분승인 · 반려로 처리를 마친 결과 (조회 전용)
   처리일로부터 5년간 보관한 건만 보인다. 행을 누르면 신청 항목과 확정된 변경 이력을 아래에 펼친다 */
const DETAIL_PATH = '/hist/ChgHistDetail';

export default function PrcsHist() {
    return <ProjectRequired title="처리 이력"><PrcsHistView/></ProjectRequired>;
}

function initParam() {
    return { sttsCd: "", ...defaultPeriod(12), keyword: "" };
}

const HEADERS = [
    { title: '신청번호', field: 'reqNo', render: (row) => <span className="std-abbr">{row.reqNo || `#${row.reqSn}`}</span> },
    { title: '신청 내용', field: 'reqCn', render: (row) => <span className="hist-ellipsis" title={row.reqCn}>{row.reqCn || '-'}</span> },
    { title: '신청자', field: 'reqUserNm' },
    {
        title: '항목', field: 'itemCnt',
        render: (row) => (
            <>
                {row.itemCnt}건
                <div className="std-sub">승인 {row.aprvCnt} · 반려 {row.rjctCnt}</div>
            </>
        ),
    },
    { title: '처리 결과', field: 'sttsCd', render: (row) => <PrcsBadge sttsCd={row.sttsCd}/> },
    { title: '처리자', field: 'aprvrNm', render: (row) => row.aprvrNm || '-' },
    {
        title: '처리일시', field: 'prcsDt',
        render: (row) => (
            <>
                {row.prcsDt}
                <div className="std-sub">신청 {row.submitDt || '-'}</div>
            </>
        ),
    },
    { title: '보관 만료일', field: 'keepEndDt' },
];

function PrcsHistView() {
    const navigate = useNavigate();
    const [param, setParam] = useState(initParam);
    const [totalCnt, setTotalCnt] = useState(0);
    const [selected, setSelected] = useState(null);     // { req, items }
    const gridRef = useRef(null);

    function search() {
        if (param.fromDt && param.toDt && param.fromDt > param.toDt) {
            alert('기간의 시작일이 종료일보다 늦습니다.');
            return;
        }
        setSelected(null);
        gridRef.current.doSearch();
    }

    function reset() {
        setParam(initParam());
    }

    function downloadExcel() {
        if (param.fromDt && param.toDt && param.fromDt > param.toDt) {
            alert('기간의 시작일이 종료일보다 늦습니다.');
            return;
        }
        apiCall.download('/std/hist/prcs/excel', param, `표준_처리이력_${dateStr(new Date())}.xlsx`,
            (err) => alert(err?.message || '엑셀을 내려받지 못했습니다.'));
    }

    function openReq(row) {
        apiCall.get('/std/hist/prcs/item', { reqSn: row.reqSn },
            (res) => setSelected(res),
            (err) => alert(err?.message || '신청 항목을 불러오지 못했습니다.'));
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>처리 이력</h1>
                    <p>표준 신청의 승인 · 반려 결과를 조회합니다. 처리 결과는 고칠 수 없으며, 처리일로부터 5년간 보관합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <FormProvider data={param} setData={setParam} className="board-search">
                    <div className="search-row" onKeyDown={(e) => e.key === 'Enter' && search()}>
                        <div>
                            <label className="search-label">처리 결과</label>
                            <Select id="sttsCd" placeholder="전체 ( 승인 / 부분승인 / 반려 )" options={PRCS_OPTIONS}/>
                        </div>
                        <div className="hist-period">
                            <label className="search-label">처리 기간</label>
                            <DatePicker id="fromDt" className="form-input"/>
                            <span>~</span>
                            <DatePicker id="toDt" className="form-input"/>
                        </div>
                        <div>
                            <label className="search-label">검색어</label>
                            <Input id="keyword" placeholder="신청번호 / 신청자 / 항목명 입력"/>
                        </div>
                    </div>
                </FormProvider>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-left std-sub">조회 결과 {totalCnt.toLocaleString()}건 · 행을 누르면 신청 항목을 아래에 표시합니다.</div>
                    <div className="btn-right">
                        <button className="btn-search" onClick={search}>🔍 조회</button>
                        <button className="btn-reset" onClick={reset}>초기화</button>
                        <button className="btn-reset" onClick={downloadExcel}>엑셀 다운로드</button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={HEADERS}
                    apiUrl="/std/hist/prcs"
                    param={param}
                    pagination={10}
                    ref={gridRef}
                    rowClick={openReq}
                    onLoad={(rows) => setTotalCnt(rows.length)}
                />

                {/* ───────── 선택한 신청의 항목 ───────── */}
                {selected && (
                    <div className="hist-prcs-items">
                        <div className="hist-summary-title">
                            신청 {selected.req.reqNo || `#${selected.req.reqSn}`} 항목
                            <PrcsBadge sttsCd={selected.req.sttsCd}/>
                            {selected.req.rjctRsn && <span className="std-sub">반려 사유 : {selected.req.rjctRsn}</span>}
                        </div>
                        <ReqItemTable items={selected.items}
                                      onOpenHist={(histNo) => navigate(DETAIL_PATH, { state: { histNo } })}/>
                    </div>
                )}
            </div>
        </div>
    );
}
