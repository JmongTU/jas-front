import { useState } from 'react';
import apiCall from '@/js/api-call.js'
import storeSession from "@/js/store/store-session.js";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/InputForm.jsx"

export default function Login() {
    const [id, setId] = useState('');
    const [password, setPassword] = useState('');
    const [showPasswordYn, setShowPasswordYn] = useState(true);
    const navigate = useNavigate();
    const param = {
        "id": id,
        "password": password
    }

    function login() {
        apiCall.write(
            "/user/login",
            param,
            (res) => {
                if (res.flag === false) {
                    alert("로그인에 실패하였습니다.");
                    return;
                }

                // 사용자 권한으로 조회 가능한 메뉴만 내려온다 : 홈을 볼 수 없으면 첫 번째 메뉴로 이동
                const menuList = res.menuList || [];
                const landing = menuList.find((m) => m.menuUrl === "/main/Home") ?? menuList.find((m) => m.menuUrl);
                if (!landing) {
                    alert("조회 가능한 메뉴가 없습니다. 관리자에게 권한을 요청해 주세요.");
                    return;
                }

                storeSession.setSession(res);
                navigate(landing.menuUrl);
            },
            (err) => {
                alert("로그인에 실패하였습니다.")
                console.log(err)
            },
        )
    }

    function showPassword() {
        setShowPasswordYn(!showPasswordYn);
    }

    return (
        <div>
            <div className="field">
                <label htmlFor="id">아이디</label>
                <div className="input-wrap">
                    <span className="icon">👤</span>
                    <input type="text" value={id}  onChange={(e) => setId(e.target.value)}/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="password">비밀번호</label>
                <div className="input-wrap">
                    <span className="icon">🔒</span>
                    <input type={showPasswordYn ? "password" : "text"} value={password}  onChange={(e) => setPassword(e.target.value)}/>

                    <button
                        type="button"
                        className="toggle-pw"
                        aria-label="비밀번호 표시"
                        onClick={ showPassword }
                    >👁</button>
                </div>
            </div>

            <Button variant="primary" onClick={ login }>로그인</Button>
        </div>
    );
}