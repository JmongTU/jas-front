import { useState } from 'react';
import apiCall from '@/js/api-call.js'
import { Button } from "@/components/InputForm.jsx"

export default function JoinUser( { changeFlag } ) {
    const [id, setId] = useState('');
    const [password, setPassword] = useState('');
    const [passwordCfm, setPasswordCfm] = useState('');
    const [userNm, setUserNm] = useState('');
    const [showPasswordYn, setShowPasswordYn] = useState(true);
    const param = {
        "id": id,
        "password": password,
        "userNm": userNm,
    }

    function join() {
        if(id === "" || password === "" || passwordCfm === "" || userNm === "") {
            alert("빈칸을 입력해주세요");
            return false;
        }

        if(password !== passwordCfm) {
            alert("비밀번호가 다릅니다.");
            return false;
        }



        apiCall.write(
            "/user/join",
            param,
            (res) => {
                if(res.checkIdYn > 0) {
                    alert("동일한 아이디가 존재합니다.");
                    return false;
                }

                alert("저장에 성공하였습니다.");
                changeFlag();
            },
            (err) => {
                alert("저장에 실패하였습니다.")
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
                <label htmlFor="userNm">이름</label>
                <div className="input-wrap">
                    <input type="text" value={userNm}  onChange={(e) => setUserNm(e.target.value)} style={{ paddingLeft: '14px' }}/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="id">아이디</label>
                <div className="input-wrap">
                    <input type="text" value={id}  onChange={(e) => setId(e.target.value)} style={{ paddingLeft: '14px' }}/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="password">비밀번호</label>
                <div className="input-wrap">
                    <input type={showPasswordYn ? "password" : "text"}
                       value={password}  onChange={(e) => setPassword(e.target.value)} style={{ paddingLeft: '14px' }}/>

                    <button
                        type="button"
                        className="toggle-pw"
                        aria-label="비밀번호 표시"
                        onClick={ showPassword }
                    >👁</button>
                </div>
            </div>

            <div className="field">
                <label htmlFor="passwordCfm">비밀번호 확인</label>
                <div className="input-wrap">
                    <input type={showPasswordYn ? "password" : "text"}
                       value={passwordCfm}  onChange={(e) => setPasswordCfm(e.target.value)} style={{ paddingLeft: '14px' }}/>
                </div>
            </div>

            <Button variant="primary" onClick={ join }>회원가입</Button>
        </div>
    );
}