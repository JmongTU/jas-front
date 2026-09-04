import { Button, Input} from '@/components/InputForm.jsx';
import { useState } from 'react';
import apiCall from '@/js/api-call.js'
import storeSession from "@/js/store-session.js";
import {Link} from "react-router-dom";
import { useNavigate } from "react-router-dom";

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const navigate = useNavigate();
    const param = {
        "email": email,
        "password": password
    }

    function login() {
        apiCall.write(
            "/user/login",
            param,
            (res) => {
                console.log(res)
                storeSession.setSession(res);
                navigate("/home");
            },
            (err) => console.log(err),
        )
    }

    return (
        <div className="page-login">
        <div className="form-wrap">
            <h2 className="mb20">리엑트</h2>

            <div className="field">
                <label htmlFor="email">이메일</label>
                <div className="input-wrap">
                    <span className="icon">✉</span>
                    <input type="text" value={email}  onChange={(e) => setEmail(e.target.value)}/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="password">비밀번호</label>
                <div className="input-wrap">
                    <span className="icon">🔒</span>
                    <input type="password" value={password}  onChange={(e) => setPassword(e.target.value)}/>

                    <button
                        type="button"
                        className="toggle-pw"
                        aria-label="비밀번호 표시"
                        onClick={ login }
                    >
                    </button>
                </div>
            </div>

            <div className="row">
                <label className="check">
                    <input type="checkbox"/> 로그인 유지
                </label>
                <a href="#" className="link">비밀번호 찾기</a>
            </div>

            <button onClick={ login } className="btn-primary">로그인</button>

            <div className="divider">또는</div>

            <p className="signup">계정이 없으신가요? <a href="#">회원가입</a></p>
        </div>
        </div>
    );
}