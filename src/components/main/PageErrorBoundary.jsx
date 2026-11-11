import { Component } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { store } from "@/js/store/store.js";
import { landingPath } from "@/js/default-menu.js";

/**
 * 화면 하나에서 렌더링 오류가 나도 앱 전체(사이드바 · 라우터)가 내려가지 않도록 막는다.
 * 경로가 바뀌면(메뉴 이동 · 뒤로가기) 오류 상태를 풀고 새 화면을 다시 그린다.
 */
export default function PageErrorBoundary({ children }) {
    const location = useLocation();
    const navigate = useNavigate();
    return (
        <Boundary resetKey={location.pathname} pathname={location.pathname} onHome={() => navigate(landingPath(store.getState().get("menuList") || []))}>
            {children}
        </Boundary>
    );
}

class Boundary extends Component {
    state = { error: null, resetKey: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    static getDerivedStateFromProps(props, state) {
        if (props.resetKey !== state.resetKey) {
            return { error: null, resetKey: props.resetKey };
        }
        return null;
    }

    componentDidCatch(error, info) {
        console.error(`[화면 오류] ${this.props.pathname}`, error, info?.componentStack);
    }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <div className="main">
                <div className="content">
                    <div className="board-title">
                        <h1>화면을 표시할 수 없습니다</h1>
                        <p>{this.props.pathname} 화면에서 오류가 발생했습니다. 다른 메뉴로 이동하거나 뒤로가기로 돌아갈 수 있습니다.</p>
                    </div>
                    <div className="board-buttons">
                        <div className="btn-right">
                            <button className="btn-reset" onClick={() => window.location.reload()}>새로고침</button>
                            <button className="btn-search" onClick={this.props.onHome}>첫 화면으로</button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }
}
