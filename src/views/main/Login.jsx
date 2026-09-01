import { Button, Input} from '@/components/InputForm.jsx';

export default function Login() {
    return (
        <div className="form-wrap">
            <h2 className="mb20">리엑트</h2>

            <div className="field">
                <label htmlFor="email">이메일</label>
                <div className="input-wrap">
                    <span className="icon">✉</span>
                    <input type="email" id="email" placeholder="name@example.com" autoComplete="email"/>
                </div>
            </div>

            <div className="field">
                <label htmlFor="password">비밀번호</label>
                <div className="input-wrap">
                    <span className="icon">🔒</span>
                    <input
                        type="password"
                        id="password"
                        placeholder="비밀번호를 입력하세요"
                        autoComplete="current-password"
                    />

                    <button
                        type="button"
                        className="toggle-pw"
                        aria-label="비밀번호 표시"
                        onClick=""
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

            <button type="submit" className="btn-primary">로그인</button>

            <div className="divider">또는</div>

            <p className="signup">계정이 없으신가요? <a href="#">회원가입</a></p>
        </div>
    );
}