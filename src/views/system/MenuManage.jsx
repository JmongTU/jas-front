import { useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js"
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import { viewPathList } from '@/App.jsx'

const ICON_LIST = ['home', 'dashboard', 'project', 'todo', 'calendar', 'config', 'chat'];
const EMPTY_FORM = {
    menuId: '',
    menuNm: '',
    upperMenuId: '',
    menuUrl: '',
    menuOrd: '',
    icon: '',
    useYn: 'Y',
    leftMenuYn: 'Y',
};

export default function MenuManage() {
    const gridRef = useRef(null);
    const [menuList, setMenuList] = useState([]);
    const [form, setForm] = useState(null);   // null 이면 폼 닫힘

    const gridHeader = [
        { title: '메뉴 ID', field: 'menuId' },
        { title: '메뉴명', field: 'menuNm', render: (row) => (
            <span className="menu-tree-nm" style={{ paddingLeft: (row.lvl - 1) * 18 }}>
                {row.lvl > 1 && <span className="menu-tree-line">└</span>}
                {row.menuNm}
            </span>
        )},
        { title: '상위 메뉴', field: 'upperMenuNm', render: (row) => row.upperMenuNm || '-' },
        { title: '화면 컴포넌트', field: 'menuUrl', render: (row) => row.menuUrl || '-' },
        { title: '정렬', field: 'menuOrd' },
        { title: '사용', field: 'useYn', render: (row) => row.useYn === 'Y' ? '사용' : <span className="menu-off">미사용</span> },
        { title: '노출', field: 'leftMenuYn', render: (row) => row.leftMenuYn === 'Y' ? '노출' : <span className="menu-off">숨김</span> },
        { title: '관리', field: '_manage', className: 'col-menu-actions', render: (row) => (
            <div className="menu-actions">
                <button className="btn-reset sm btn-icon" title="위로" disabled={row.firstYn === 'Y'} onClick={() => moveMenu(row, 'UP')}>↑</button>
                <button className="btn-reset sm btn-icon" title="아래로" disabled={row.lastYn === 'Y'} onClick={() => moveMenu(row, 'DOWN')}>↓</button>
                <button className="btn-reset sm" onClick={() => openEdit(row)}>수정</button>
                <button className="btn-delete sm" onClick={() => deleteMenu(row)}>삭제</button>
            </div>
        )},
    ];

    // 루트 메뉴는 upperMenuId 가 없으므로(NULL) 폼 값('')과 맞춰 비교
    const upperOf = (m) => m.upperMenuId ?? '';

    function nextOrd(upperMenuId, menuId) {
        const siblings = menuList.filter((m) => upperOf(m) === upperMenuId && m.menuId !== menuId);
        return siblings.reduce((max, m) => Math.max(max, Number(m.menuOrd) || 0), 0) + 1;
    }

    // 자기 자신과 하위 메뉴 ID (menuList 는 트리 순서라 부모가 항상 먼저 나온다)
    function getDescendantIds(menuId) {
        const ids = new Set([menuId]);
        menuList.forEach((m) => {
            if (ids.has(m.upperMenuId)) ids.add(m.menuId);
        });
        return ids;
    }

    function openCreate() {
        setForm({ ...EMPTY_FORM, menuOrd: nextOrd('') });
    }

    function openEdit(row) {
        setForm({
            menuId: row.menuId,
            menuNm: row.menuNm ?? '',
            upperMenuId: upperOf(row),
            menuUrl: row.menuUrl ?? '',
            menuOrd: row.menuOrd ?? '',
            icon: row.icon ?? '',
            useYn: row.useYn,
            leftMenuYn: row.leftMenuYn,
        });
    }

    function closeForm() {
        setForm(null);
    }

    function changeUpperMenu(e) {
        const upperMenuId = e.target.value;
        setForm((prev) => {
            // 수정 중 원래 상위 메뉴로 되돌리면 원래 정렬순서로 복원
            const origin = menuList.find((m) => m.menuId === prev.menuId);
            const isOrigin = origin && upperOf(origin) === upperMenuId;
            return {
                ...prev,
                menuOrd: isOrigin ? origin.menuOrd : nextOrd(upperMenuId, prev.menuId),
                icon: upperMenuId ? '' : prev.icon,
            };
        });
    }

    function changeYn(field, checked) {
        setForm((prev) => ({ ...prev, [field]: checked ? 'Y' : 'N' }));
    }

    function onFail(err) {
        alert(err?.message || '처리 중 에러가 발생하였습니다.');
    }

    // 그리드 + 사이드바/라우트 메뉴 갱신
    function reload() {
        gridRef.current?.doSearch();
        apiCall.get('/system/menu/session', {}, (res) => storeSession.setMenu(res), onFail);
    }

    function save() {
        if (!form.menuNm.trim()) {
            alert('메뉴명을 입력해 주세요.');
            return;
        }
        const isNew = !form.menuId;
        if (!confirm(isNew ? '등록하시겠습니까?' : '저장하시겠습니까?')) {
            return;
        }

        const call = isNew ? apiCall.post : apiCall.put;
        call('/system/menu', form,
            () => {
                alert(isNew ? '등록하였습니다.' : '저장하였습니다.');
                closeForm();
                reload();
            },
            onFail
        );
    }

    function deleteMenu(row) {
        if (!confirm(`'${row.menuNm}' 메뉴를 삭제하시겠습니까?`)) {
            return;
        }
        apiCall.delete('/system/menu', { menuId: row.menuId },
            () => {
                alert('삭제하였습니다.');
                if (form?.menuId === row.menuId) closeForm();
                reload();
            },
            onFail
        );
    }

    function moveMenu(row, direction) {
        apiCall.put('/system/menu/ord', { menuId: row.menuId, direction }, reload, onFail);
    }

    // 상위 메뉴 선택지 : 수정 중이면 자기 자신과 하위 메뉴 제외
    const excludeIds = form?.menuId ? getDescendantIds(form.menuId) : new Set();
    const upperMenuOptions = menuList
        .filter((m) => !excludeIds.has(m.menuId))
        .map((m) => ({
            value: m.menuId,
            label: '   '.repeat(m.lvl - 1) + (m.lvl > 1 ? '└ ' : '') + m.menuNm,
        }));

    // 화면 컴포넌트 선택지 : 다른 메뉴가 쓰는 화면은 선택 불가
    const usedUrls = new Set(menuList
        .filter((m) => m.menuUrl && m.menuId !== form?.menuId)
        .map((m) => m.menuUrl));
    const viewOptions = viewPathList.map((path) => ({
        value: path,
        label: usedUrls.has(path) ? `${path} (사용 중)` : path,
        disabled: usedUrls.has(path),
    }));

    const iconOptions = ICON_LIST.map((icon) => ({ value: icon, label: icon }));

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>메뉴 관리</h1>
                    <p>좌측 메뉴 구조와 화면 컴포넌트 연결, 사용 여부와 정렬 순서를 관리합니다.</p>
                </div>

                {/* ───────── 등록 / 수정 영역 ───────── */}
                {form && (
                    <FormProvider data={form} setData={setForm}>
                        <div className="board-search menu-form-panel">
                            <div className="menu-form-head">
                                <h2>{form.menuId ? `메뉴 수정 (ID ${form.menuId})` : '메뉴 신규 등록'}</h2>
                                <button className="btn-reset sm" onClick={closeForm}>닫기</button>
                            </div>

                            <div className="menu-form-grid">
                                <div className="menu-form-field">
                                    <label className="search-label">메뉴명</label>
                                    <Input id="menuNm" placeholder="ex: 코드관리" maxlength={200}/>
                                </div>
                                <div className="menu-form-field">
                                    <label className="search-label">상위 메뉴</label>
                                    <Select id="upperMenuId" placeholder="상위 메뉴 없음"
                                            options={upperMenuOptions} onChange={changeUpperMenu}/>
                                </div>
                                <div className="menu-form-field wide">
                                    <label className="search-label">화면 컴포넌트</label>
                                    <Select id="menuUrl" placeholder="화면 없음 (폴더 메뉴)" options={viewOptions}/>
                                </div>
                                <div className="menu-form-field">
                                    <label className="search-label">아이콘</label>
                                    <Select id="icon" placeholder="아이콘 없음" options={iconOptions}
                                            disabled={!!form.upperMenuId}/>
                                </div>
                                <div className="menu-form-field narrow">
                                    <label className="search-label">정렬순서</label>
                                    <Input id="menuOrd" type="number"/>
                                </div>
                                <div className="menu-form-checks">
                                    <label className="check">
                                        <input type="checkbox" checked={form.useYn === 'Y'}
                                               onChange={(e) => changeYn('useYn', e.target.checked)}/> 사용
                                    </label>
                                    <label className="check">
                                        <input type="checkbox" checked={form.leftMenuYn === 'Y'}
                                               onChange={(e) => changeYn('leftMenuYn', e.target.checked)}/> 좌측 노출
                                    </label>
                                </div>
                            </div>

                            <div className="menu-form-foot">
                                <button className="btn-search sm" onClick={save}>{form.menuId ? '저장' : '등록'}</button>
                                <button className="btn-reset sm" onClick={closeForm}>취소</button>
                            </div>
                        </div>
                    </FormProvider>
                )}

                {/* ───────── 목록 영역 ───────── */}
                <div className="board-buttons">
                    <div className="menu-list-title">
                        <strong>메뉴 목록</strong>
                        <span>{menuList.length}건</span>
                    </div>
                    <div className="btn-right">
                        <button className="btn-search sm" onClick={openCreate}>신규 등록</button>
                    </div>
                </div>

                <Grid
                    headers={gridHeader}
                    apiUrl="/system/menu"
                    ref={gridRef}
                    onLoad={setMenuList}
                />
            </div>
        </div>
    );
}
