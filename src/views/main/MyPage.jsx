import { useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js";
import { Input, FormProvider } from "@/components/InputForm.jsx"

const EMPTY_PASSWORD = {
    currentPassword: "",
    newPassword: "",
    newPasswordConfirm: "",
};

export default function MyPage() {
    const [info, setInfo] = useState({});
    const [form, setForm] = useState({ userNm: "" });
    const [password, setPassword] = useState(EMPTY_PASSWORD);

    useEffect(() => {
        loadInfo();
    }, []);

    function loadInfo() {
        apiCall.get("/user/me", {},
            (res) => {
                setInfo(res);
                setForm({ userNm: res.userNm ?? "" });
            },
            () => alert("내 정보를 불러오는 중 에러가 발생하였습니다."),
        );
    }

    function saveInfo() {
        if (!form.userNm.trim()) {
            alert("이름을 입력해 주세요.");
            return;
        }
        if (!confirm("저장하시겠습니까?")) {
            return;
        }

        apiCall.put("/user/me", { userNm: form.userNm },
            () => {
                alert("저장하였습니다.");
                storeSession.setUserNm(form.userNm.trim());   // 사이드바 이름 갱신
                loadInfo();
            },
            (err) => alert(err?.message || "저장에 실패하였습니다."),
        );
    }

    function savePassword() {
        if (!password.currentPassword) {
            alert("현재 비밀번호를 입력해 주세요.");
            return;
        }
        if (!password.newPassword.trim()) {
            alert("새 비밀번호를 입력해 주세요.");
            return;
        }
        if (password.newPassword !== password.newPasswordConfirm) {
            alert("새 비밀번호가 일치하지 않습니다.");
            return;
        }
        if (!confirm("비밀번호를 변경하시겠습니까?")) {
            return;
        }

        apiCall.put("/user/password",
            { currentPassword: password.currentPassword, newPassword: password.newPassword },
            () => {
                alert("비밀번호를 변경하였습니다.");
                setPassword(EMPTY_PASSWORD);
            },
            (err) => alert(err?.message || "비밀번호 변경에 실패하였습니다."),
        );
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>마이페이지</h1>
                    <p>내 정보를 확인하고 이름과 비밀번호를 변경합니다.</p>
                </div>

                {/* ───────── 내 정보 ───────── */}
                <FormProvider data={form} setData={setForm}>
                    <div className="detail-form">
                        <div className="form-row">
                            <div className="form-label">사용자ID</div>
                            <div className="form-value">{info.userId}</div>
                        </div>
                        <div className="form-row">
                            <div className="form-label">이름</div>
                            <div className="form-value">
                                <Input id="userNm" maxlength={50}/>
                            </div>
                        </div>
                        <div className="form-row">
                            <div className="form-label">권한</div>
                            <div className="form-value">{info.authNm ?? '권한 없음'}</div>
                        </div>
                        <div className="form-row">
                            <div className="form-label">가입일자</div>
                            <div className="form-value">{info.crtDt}</div>
                        </div>
                    </div>
                </FormProvider>

                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={saveInfo}>정보 저장</button>
                    </div>
                </div>

                {/* ───────── 비밀번호 변경 ───────── */}
                <div className="board-buttons">
                    <div className="menu-list-title">
                        <strong>비밀번호 변경</strong>
                    </div>
                </div>

                <FormProvider data={password} setData={setPassword}>
                    <div className="detail-form">
                        <div className="form-row">
                            <div className="form-label">현재 비밀번호</div>
                            <div className="form-value">
                                <Input id="currentPassword" type="password" maxlength={200}/>
                            </div>
                        </div>
                        <div className="form-row">
                            <div className="form-label">새 비밀번호</div>
                            <div className="form-value">
                                <Input id="newPassword" type="password" maxlength={200}/>
                            </div>
                        </div>
                        <div className="form-row">
                            <div className="form-label">새 비밀번호 확인</div>
                            <div className="form-value">
                                <Input id="newPasswordConfirm" type="password" maxlength={200}/>
                            </div>
                        </div>
                    </div>
                </FormProvider>

                <div className="board-buttons">
                    <div className="btn-right">
                        <button className="btn-search" onClick={savePassword}>비밀번호 변경</button>
                    </div>
                </div>
            </div>
        </div>
    );
}
