import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import Grid from '@/components/grid.jsx'
import { Button, Input, Select, FormProvider } from "@/components/InputForm.jsx"
import storeCode from "@/js/store/store-code.js"

const STATUS_CODE = "PROJECT_STATUS";   // 코드관리의 메인코드 ID (로그인 시 받아 둔 코드 사용)

export default function ProjectManage() {
    const navigate = useNavigate();
    const gridRef = useRef(null);
    const [param, setParam] = useState({
        projectNm: "",
        statusCd: "",
    });

    const gridHeader = [
        { title: 'ID', field: 'projectId', },
        { title: '프로젝트명', field: 'projectNm', },
        { title: '상태', field: 'statusCd', render: (row) => storeCode.getName(STATUS_CODE, row.statusCd) },
        { title: '등록일자', field: 'crtDt', },
    ];

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        flushSync(() => setParam({ projectNm: "", statusCd: "" }));
        search();
    }

    function goCreate() {
        navigate('/project/ProjectDetail');
    }

    function goDetail(row) {
        navigate('/project/ProjectDetail', { state: { projectId: row.projectId } });
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>프로젝트관리</h1>
                    <p>프로젝트를 등록하고 진행 상태를 관리합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <FormProvider data={param} setData={setParam}>
                        <div className="search-row">
                            <div>
                                <label className="search-label">프로젝트명</label>
                                <Input id="projectNm"/>
                            </div>
                            <div>
                                <label className="search-label">상태</label>
                                <Select id="statusCd" code={STATUS_CODE} placeholder="전체"/>
                            </div>
                        </div>
                    </FormProvider>
                </div>

                {/* ───────── 버튼 영역 ───────── */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <Button variant="search" validate={['R']} onClick={search}>🔍 검색</Button>
                        <Button variant="reset" validate={['R']} onClick={reset}>초기화</Button>
                    </div>
                </div>

                {/* ───────── 목록 영역 ───────── */}
                <Grid
                    headers={gridHeader}
                    apiUrl="/project"
                    param={param}
                    pagination={10}
                    rowClick={goDetail}
                    ref={gridRef}
                />

                <div className="board-buttons">
                    <div className="btn-left">
                    </div>
                    <div className="btn-right">
                        <Button variant="write" validate={['C']} onClick={goCreate}>＋ 프로젝트 등록</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}
