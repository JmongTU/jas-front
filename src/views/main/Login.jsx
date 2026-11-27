import { useState } from 'react';
import apiCall from '@/js/api-call.js'
import storeSession from "@/js/store/store-session.js";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/InputForm.jsx"
import { landingPath } from "@/js/default-menu.js";

export default function Login() {
    const [id, setId] = useState('');
    const [password, setPassword] = useState('');
    const [showPw, setShowPw] = useState(false);
    const navigate = useNavigate();
    const param = {
        "id": id,
        "password": password
    }

    function login(e) {
        e?.preventDefault();
        apiCall.write(
            "/user/login",
            param,
            (res) => {
                if (res.flag === false) {
                    alert("로그인에 실패하였습니다.");
                    return;
                }

                // 사용자 권한으로 조회 가능한 메뉴만 내려온다 : 홈을 볼 수 없으면 첫 번째 메뉴로 이동 (router.js 와 같은 규칙)
                const menuList = res.menuList || [];
                if (!menuList.some((m) => m.menuUrl)) {
                    alert("조회 가능한 메뉴가 없습니다. 관리자에게 권한을 요청해 주세요.");
                    return;
                }

                storeSession.setSession(res);
                navigate(landingPath(menuList));
            },
            (err) => {
                // 승인 대기 계정 등 서버가 알려 준 이유가 있으면 그대로 보여 준다
                alert(err?.message || "로그인에 실패하였습니다.")
                console.log(err)
            },
        )
    }

    return (
        <form onSubmit={login}>
            <div className="field">
                <label htmlFor="id">아이디</label>
                <div className="input-wrap">
                    <span className="icon">👤</span>
                    <input type="text" id="id" value={id}  onChange={(e) => setId(e.target.value)}/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="password">비밀번호</label>
                <div className="input-wrap">
                    <span className="icon">🔒</span>
                    <input type={showPw ? "text" : "password"} id="password" value={password}  onChange={(e) => setPassword(e.target.value)}/>

                    <button
                        type="button"
                        className="toggle-pw"
                        aria-label={showPw ? "비밀번호 숨기기" : "비밀번호 표시"}
                        aria-pressed={showPw}
                        title={showPw ? "비밀번호 숨기기" : "비밀번호 표시"}
                        onClick={() => setShowPw((v) => !v)}
                    >
                        <EyeIcon off={showPw} />
                    </button>
                </div>
            </div>

            <Button variant="primary" type="submit">로그인</Button>
        </form>
    );
}

/* 눈 아이콘 : off 이면 사선을 그어 '숨기기' 표시 */
function EyeIcon({ off }) {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {off && <line x1="3" y1="3" x2="21" y2="21" />}
        </svg>
    );
}