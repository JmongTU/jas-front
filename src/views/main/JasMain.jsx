import { useState } from 'react';
import Login from "@/views/main/Login.jsx";
import JoinUser from "@/views/main/JoinUser.jsx";

export default function JasMain() {
    const [flag, setFlag] = useState(true);

    function changeFlag() {
        setFlag(!flag);
    }
    return (
        <div className="page-login">
            <div className="form-wrap">
                <h2 className="mb20">짜스</h2>
                {flag === true && <Login></Login>}
                {flag === false && <JoinUser changeFlag={changeFlag}></JoinUser>}
                <div className="divider">또는</div>

                <p className="signup">
                    {flag === true && <>계정이 없으신가요? <a href="#none" onClick={(e) => {e.preventDefault(); changeFlag();}}>회원가입</a></>}
                    {flag === false && <>계정이 있으신가요? <a href="#none" onClick={(e) => {e.preventDefault(); changeFlag();}}>로그인</a></>}
                </p>
            </div>
        </div>
    );
}