import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { store } from '@/js/store/store.js';
import {defaultLayoutMenuList, defaultMenuList} from '@/App.jsx'

export default function GlobalRouter({ children }) {
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const userInfo = store.getState().get("userInfo");
        const menuList = store.getState().get("menuList") || [];
        console.log(userInfo)
        console.log(menuList)

        if (!userInfo && location.pathname !== "/") {
            alert('로그인이 필요한 서비스입니다.');
            navigate('/', { replace: true, state: { from: location } });

        } else if(userInfo) {
            if(location.pathname === "/") {
                navigate('/main/Home', { replace: true, state: { from: location } });
            }
            const menuYn = menuList.some((item) => {
                return location.pathname === item.menuUrl;
            });
            const DefaultMenuYn = defaultMenuList.some((route) => {
                return location.pathname === route.props.path;
            });
            const DefaultLayoutMenuYn = defaultLayoutMenuList.some((route) => {
                return location.pathname === route.props.path;
            });

            if(!(menuYn || DefaultMenuYn || DefaultLayoutMenuYn)) {
                alert('접근이 불가한 주소입니다.');
                navigate('/main/Home', { replace: true, state: { from: location } });
            }
        }

    }, [location.pathname, navigate]);

    return children;
}