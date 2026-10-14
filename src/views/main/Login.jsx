import { useState } from 'react';
import apiCall from '@/js/api-call.js'
import storeSession from "@/js/store/store-session.js";
import { useNavigate } from "react-router-dom";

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
                storeSession.setSession(res);
                navigate("/main/Home");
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

            <button onClick={ login } className="btn-primary">로그인</button>
        </div>
    );
}