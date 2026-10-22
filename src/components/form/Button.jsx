import { useLocation } from "react-router-dom";
import { validatePanel } from "@/components/form/validation.js";
import storeMenu from "@/js/store/store-menu.js";

// 권한 코드 → 로그인 때 받아 둔 메뉴(menuList)의 권한 필드
const AUTH_FIELD = { C: 'cYn', R: 'rYn', U: 'uYn', D: 'dYn' };

/**
 * 공통 버튼
 *   variant : 'search' | 'reset' | 'danger' | 'delete' | 'write' | 'primary' | 'submit'  → 클래스 btn-{variant}
 *   size    : 'sm' (작은 버튼)
 *   label   : 버튼 글자 (children 으로 줘도 된다)
 *   type    : 기본 'button' (form 안에서 submit 으로 동작하지 않도록)
 *   className : 위에 없는 클래스를 추가할 때 (ex: 'btn-icon')
 *   validate : 버튼을 쓰는 데 필요한 권한 ['C', 'R', 'U', 'D'] (등록/조회/수정/삭제).
 *              지금 화면(메뉴)에서 내 권한이 나열한 권한을 모두 가지고 있어야 한다.
 *              하나라도 없으면 버튼이 비활성화되고 클릭 이벤트(onClick)가 실행되지 않는다.
 *   panel   : 같은 panel 의 필수(required) 인풋을 클릭할 때 먼저 검사한다.
 *             비어 있는 칸이 있으면 알림만 띄우고 onClick 은 실행하지 않는다 (화면에서 따로 검사하지 않는다)
 *
 *   실행 순서 : 권한(validate) 확인 → 필수값(panel) 검사 → onClick
 *
 * ex) <Button variant="search" onClick={search}>🔍 검색</Button>
 *     <Button variant="reset" size="sm" label="추가" validate={['C']} onClick={addRow} />
 *     <Button variant="reset" panel="board" validate={['C', 'U']} onClick={save}>저장</Button>
 */
export default function Button({
    label
    , children
    , variant
    , size
    , className
    , type = "button"
    , validate
    , panel
    , disabled
    , title
    , style
    , onClick
}) {
    const location = useLocation();
    const menuInfo = storeMenu.getMenuInfo(location.pathname);

    // 지금 화면(메뉴)이 없으면(메뉴에 등록되지 않은 경로) 권한이 없는 것으로 본다
    const hasAuth = !validate || validate.length === 0
        || validate.every((code) => menuInfo?.[AUTH_FIELD[String(code).toUpperCase()]] === 'Y');

    const classNames = [variant && `btn-${variant}`, size, className].filter(Boolean).join(" ");

    const handleClick = (e) => {
        if (!hasAuth) {
            return;
        }
        if (panel && !validatePanel(panel)) {
            return;
        }
        if (onClick) onClick(e);
    };

    return (
        <button
            type={type}
            className={classNames || undefined}
            disabled={disabled || !hasAuth}
            title={hasAuth ? title : "권한이 없습니다."}
            style={style}
            onClick={handleClick}
        >
            {children ?? label}
        </button>
    );
}
