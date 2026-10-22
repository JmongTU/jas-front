import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Button, Input, Select, FormProvider } from "@/components/InputForm.jsx"

export default function UserManage() {
    const gridRef = useRef(null);
    const [authOptions, setAuthOptions] = useState([]);
    const [param, setParam] = useState({
        userId: "",
        userNm: "",
        authId: "",
    });

    // 권한 선택지 : 미사용 권한이 이미 부여된 사용자도 값이 맞게 보이도록 전체 권한을 보여 준다
    useEffect(() => {
        apiCall.get("/system/auth", {},
            (res) => setAuthOptions(
                res.map((a) => ({ value: a.authId, label: a.useYn === 'N' ? `${a.authNm} (미사용)` : a.authNm }))
            ),
            () => alert("권한 목록을 불러오는 중 에러가 발생하였습니다."),
        );
    }, []);

    // 권한만 수정 가능 (나머지는 조회 전용)
    const gridHeader = [
        { title: '사용자ID', field: 'userId', },
        { title: '사용자명', field: 'userNm', },
        { title: '권한', field: 'authId', edit: { type: 'select', options: [{ value: '', label: '권한 없음' }, ...authOptions] }, },
        { title: '가입일자', field: 'crtDt', },
    ];

    function search() {
        gridRef.current.doSearch();
    }

    function reset() {
        flushSync(() => setParam({ userId: "", userNm: "", authId: "" }));
        search();
    }

    function save(changes) {
        const { updRows } = changes;
        if (updRows.length === 0) {
            alert("변경된 내용이 없습니다.");
            return false;
        }

        if (!confirm("저장하시겠습니까?")) {
            return false;
        }

        apiCall.post("/system/user/auth", { updRows: updRows },
            () => {
                alert("저장하였습니다.");
                search();
            },
            (err) => {
                alert(err?.message || "저장에 실패하였습니다.");
                console.log(err);
            },
        );
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>사용자관리</h1>
                    <p>사용자별 권한을 부여합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <FormProvider data={param} setData={setParam}>
                        <div className="search-row">
                            <div>
                                <label className="search-label">사용자ID</label>
                                <Input value={param.userId} id="userId"/>
                            </div>
                            <div>
                                <label className="search-label">사용자명</label>
                                <Input value={param.userNm} id="userNm"/>
                            </div>
                            <div>
                                <label className="search-label">권한</label>
                                <Select id="authId" options={authOptions} placeholder="전체"/>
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
                    apiUrl="/system/user"
                    param={param}
                    pagination={10}
                    ref={gridRef}
                    rowButtons={['', '', 'U']}
                    onSave={save}
                />
            </div>
        </div>
    );
}
