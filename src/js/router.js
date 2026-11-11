import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { store } from '@/js/store/store.js';
import { PUBLIC_PATHS, canAccess, landingPath } from '@/js/default-menu.js';

/**
 * 화면 접근 검사
 * - 로그인 전 : 공개 화면('/')만
 * - 로그인 후 : 내 메뉴(권한으로 조회 가능한 메뉴) + 공통 화면(마이페이지)
 *   막히면 첫 화면으로 보낸다. 첫 화면은 홈 고정이 아니라 landingPath (홈 권한이 없는 사용자도 갈 곳이 있게)
 */
export default function GlobalRouter({ children }) {
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const userInfo = store.getState().get("userInfo");
        const menuList = store.getState().get("menuList") || [];
        const isPublic = PUBLIC_PATHS.includes(location.pathname);

        if (!userInfo) {
            if (!isPublic) {
                alert('로그인이 필요한 서비스입니다.');
                navigate('/', { replace: true, state: { from: location } });
            }
            return;
        }

        if (isPublic) {
            navigate(landingPath(menuList), { replace: true });
            return;
        }

        if (!canAccess(location.pathname, menuList)) {
            alert('접근이 불가한 주소입니다.');
            navigate(landingPath(menuList), { replace: true });
        }
    }, [location.pathname, navigate]);

    return children;
}
