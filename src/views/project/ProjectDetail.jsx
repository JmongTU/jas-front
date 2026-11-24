import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import { Button, Input, Select, Textarea, FormProvider } from "@/components/InputForm.jsx"
import storeCode from "@/js/store/store-code.js";

const STATUS_CODE = "PROJECT_STATUS";   // 코드관리의 메인코드 ID (로그인 시 받아 둔 코드 사용)

// 프로젝트 권한 : 공통코드 PRJ_AUTH (이름 · 정렬만 코드관리에서, 값 MNGR / USER 는 서버가 검사)
const PRJ_AUTH_OPTIONS = [
    { value: 'MNGR', label: '표준관리자' },
    { value: 'USER', label: '사용자' },
];

const EMPTY_FORM = {
    projectId: "",
    projectNm: "",
    projectDc: "",
    statusCd: "",
};

// state.projectId 가 있으면 수정, 없으면 신규 등록
export default function ProjectDetail() {
    const location = useLocation();
    const navigate = useNavigate();
    const projectId = location.state?.projectId;
    const isNew = !projectId;
    const [data, setData] = useState(EMPTY_FORM);
    const userGridRef = useRef(null);
    const [userOptions, setUserOptions] = useState([]);   // 추가할 수 있는 전체 사용자
    const [mappedUsers, setMappedUsers] = useState([]);   // 현재 접근 가능한 사용자

    // 접근 가능 사용자 그리드 : 신규 행에서만 사용자를 고르고, 저장된 행은 이름만 보여준다
    const userHeader = [
        { title: '사용자', field: 'userId', render: (row, { changeCell }) => row._status === 'C' ? (
            <select
                className="grid-input"
                value={row.userId ?? ""}
                onChange={(e) => changeCell('userId', e.target.value)}
            >
                <option value="">사용자를 선택하세요</option>
                {userOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                ))}
            </select>
        ) : `${row.userNm} (${row.userId})` },
        // 프로젝트 권한 : 표준관리자는 이 프로젝트의 표준 신청을 승인 · 반려하고 표준사전을 바로 고친다
        { title: '프로젝트 권한', field: 'prjAuthCd', edit: { type: 'select', options: storeCode.fixedOptions('PRJ_AUTH', PRJ_AUTH_OPTIONS), default: 'USER' } },
        { title: '시스템 권한', field: 'authNm', render: (row) => row.authNm || '-' },
        { title: '등록일자', field: 'crtDt', },
    ];

    // 사용자 선택지 : 전체 사용자 (프로젝트가 저장된 상태에서만 필요)
    useEffect(() => {
        if (isNew) return;

        apiCall.get("/system/user", {},
            (res) => setUserOptions(res.map((u) => ({ value: u.userId, label: `${u.userNm} (${u.userId})` }))),
            () => alert("사용자 목록을 불러오는 중 에러가 발생하였습니다."),
        );
    }, [projectId]);

    useEffect(() => {
        if (isNew) return;

        apiCall.get("/project/detail", { projectId: projectId },
            (res) => {
                if (!res.projectId) {
                    alert("존재하지 않거나 삭제된 프로젝트입니다.");
                    goList();
                    return;
                }
                setData({ ...EMPTY_FORM, ...res });
            },
            (err) => {
                console.log(err);
                alert("조회에 실패하였습니다.");
            },
        );
    }, [projectId]);

    function goList() { navigate("/project/ProjectManage"); }

    function validate() {
        if (!data.projectNm.trim()) {
            alert("프로젝트명을 입력해 주세요.");
            return false;
        }
        if (!data.statusCd) {
            alert("상태를 선택해 주세요.");
            return false;
        }
        return true;
    }

    function goSave() {
        if (!validate()) return;
        if (!confirm(isNew ? "등록하시겠습니까?" : "저장하시겠습니까?")) return;

        const call = isNew ? apiCall.post : apiCall.put;
        call("/project", data,
            () => {
                alert(isNew ? "등록하였습니다." : "저장하였습니다.");
                goList();
            },
            (err) => alert(err?.message || "저장에 실패하였습니다."),
        );
    }

    function goDelete() {
        if (!confirm("삭제하시겠습니까?")) return;

        apiCall.delete("/project", { projectId: data.projectId },
            () => {
                alert("삭제하였습니다.");
                goList();
            },
            (err) => alert(err?.message || "삭제에 실패하였습니다."),
        );
    }

    function saveUsers(changes) {
        const { addRows, delRows, updRows } = changes;
        if (addRows.length + delRows.length + updRows.length === 0) {
            alert("변경된 내용이 없습니다.");
            return false;
        }
        if (addRows.some((row) => !row.userId)) {
            alert("추가할 사용자를 선택해 주세요.");
            return false;
        }

        const addIds = addRows.map((row) => row.userId);
        if (new Set(addIds).size !== addIds.length) {
            alert("같은 사용자를 중복해서 추가할 수 없습니다.");
            return false;
        }
        const delIds = new Set(delRows.map((row) => row.userId));
        if (mappedUsers.some((row) => addIds.includes(row.userId) && !delIds.has(row.userId))) {
            alert("이미 등록된 사용자가 포함되어 있습니다.");
            return false;
        }

        if (!confirm("저장하시겠습니까?")) return false;

        apiCall.post("/project/user",
            {
                projectId: projectId,
                addRows: addRows.map((row) => ({ userId: row.userId, prjAuthCd: row.prjAuthCd || 'USER' })),
                updRows: updRows.map((row) => ({ userId: row.userId, prjAuthCd: row.prjAuthCd })),
                delRows: delRows.map((row) => ({ userId: row.userId })),
            },
            () => {
                alert("저장하였습니다.");
                userGridRef.current.doSearch();
            },
            (err) => alert(err?.message || "저장에 실패하였습니다."),
        );
    }

    return (
        <div className="main">
            <div className="content">

                <div className="board-title">
                    <h1>{isNew ? "프로젝트 등록" : "프로젝트 상세"}</h1>
                </div>

                <FormProvider data={data} setData={setData}>
                    <div className="detail-form">
                        <div className="form-row">
                            <div className="form-label">프로젝트명</div>
                            <div className="form-value">
                                <Input id="projectNm" maxlength={200} />
                            </div>
                        </div>

                        <div className="form-row">
                            <div className="form-label">상태</div>
                            <div className="form-value">
                                <Select id="statusCd" code={STATUS_CODE} placeholder="상태를 선택하세요" />
                            </div>
                        </div>

                        <div className="form-row form-row-textarea">
                            <div className="form-label">설명</div>
                            <div className="form-value">
                                <Textarea id="projectDc" maxlength={2000} />
                            </div>
                        </div>
                    </div>
                </FormProvider>

                {/* 버튼 */}
                <div className="board-buttons">
                    <div className="btn-right">
                        <Button variant="reset" validate={isNew ? ['C'] : ['U']} onClick={goSave}>{isNew ? "등록" : "저장"}</Button>
                        {!isNew && <Button variant="delete" validate={['D']} onClick={goDelete}>삭제</Button>}
                        <Button variant="reset" onClick={goList}>목록</Button>
                    </div>
                </div>

                {/* ───────── 접근 가능 사용자 ───────── */}
                <div className="board-buttons">
                    <div className="menu-list-title">
                        <strong>접근 가능 사용자</strong>
                    </div>
                </div>

                {isNew ? (
                    <div className="card board-card">
                        <table className="board-table">
                            <tbody>
                                <tr><td className="empty">프로젝트를 등록한 뒤 상세 화면에서 사용자를 설정할 수 있습니다.</td></tr>
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <Grid
                        headers={userHeader}
                        apiUrl="/project/user"
                        param={{ projectId: projectId }}
                        ref={userGridRef}
                        onLoad={setMappedUsers}
                        rowButtons={['C', 'D', 'U']}
                        onSave={saveUsers}
                    />
                )}
            </div>
        </div>
    );
}
