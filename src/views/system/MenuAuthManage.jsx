import { useEffect, useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Select } from "@/components/InputForm.jsx"

const AUTH_FIELDS = ['rYn', 'cYn', 'uYn', 'dYn'];

export default function MenuAuthManage() {
    const gridRef = useRef(null);
    const [authId, setAuthId] = useState("");
    const [authOptions, setAuthOptions] = useState([]);

    const gridHeader = [
        { title: '메뉴명', field: 'menuNm', render: (row) => (
            <span style={{ paddingLeft: (row.menuLvl - 1) * 18 }}>
                {row.menuLvl > 1 && <span className="menu-tree-line">└</span>}
                {row.menuNm}
            </span>
        )},
        { title: '메뉴 경로', field: 'menuUrl', render: (row) => row.menuUrl || '-' },
        { title: '전체', field: '_all', className: 'col-check', render: (row, { changeCell }) => (
            <input
                type="checkbox"
                checked={AUTH_FIELDS.every((field) => row[field] === 'Y')}
                onChange={(e) => AUTH_FIELDS.forEach((field) => changeCell(field, e.target.checked ? 'Y' : 'N'))}
            />
        )},
        { title: '조회(R)', field: 'rYn', className: 'col-check', edit: { type: 'checkbox' }, },
        { title: '등록(C)', field: 'cYn', className: 'col-check', edit: { type: 'checkbox' }, },
        { title: '수정(U)', field: 'uYn', className: 'col-check', edit: { type: 'checkbox' }, },
        { title: '삭제(D)', field: 'dYn', className: 'col-check', edit: { type: 'checkbox' }, },
    ];

    // 상단 권한 선택지 : 사용 중인 권한
    useEffect(() => {
        apiCall.get("/system/auth", {},
            (res) => setAuthOptions(
                res.filter((a) => a.useYn === 'Y').map((a) => ({ value: a.authId, label: `${a.authNm} (${a.authId})` }))
            ),
            () => alert("권한 목록을 불러오는 중 에러가 발생하였습니다."),
        );
    }, []);

    function changeAuth(e) {
        setAuthId(e.target.value);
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

        apiCall.post("/system/auth/menu", { authId: authId, updRows: updRows },
            () => {
                alert("저장하였습니다.");
                gridRef.current.doSearch();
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
                    <h1>메뉴권한관리</h1>
                    <p>권한을 선택하고 메뉴별 조회·등록·수정·삭제 권한을 부여합니다.</p>
                </div>

                {/* ───────── 권한 선택 영역 ───────── */}
                <div className="board-search">
                    <div className="search-row">
                        <div>
                            <label className="search-label">권한</label>
                            <Select value={authId} options={authOptions} placeholder="권한을 선택하세요"
                                    onChange={changeAuth}/>
                        </div>
                    </div>
                </div>

                {/* ───────── 메뉴별 권한 목록 ───────── */}
                {authId ? (
                    // 권한이 바뀌면 그리드를 새로 만들어 해당 권한으로 다시 조회한다
                    <Grid
                        key={authId}
                        headers={gridHeader}
                        apiUrl="/system/auth/menu"
                        param={{ authId: authId }}
                        ref={gridRef}
                        rowButtons={['', '', 'U']}
                        onSave={save}
                    />
                ) : (
                    <div className="card board-card">
                        <table className="board-table">
                            <tbody>
                                <tr><td className="empty">권한을 선택하면 메뉴별 권한이 표시됩니다.</td></tr>
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
