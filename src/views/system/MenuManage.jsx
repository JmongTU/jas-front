import { useRef, useState } from "react";
import Grid from '@/components/grid.jsx'
import apiCall from "@/js/api-call.js";
import storeSession from "@/js/store/store-session.js"
import { Input, Select, FormProvider } from "@/components/InputForm.jsx"
import { viewPathList } from '@/App.jsx'

// 메뉴 경로 = 라우트 경로 = src/views 아래 화면 파일 경로 (ex: /system/MenuManage → src/views/system/MenuManage.jsx)
const MENU_URL_PATTERN = /^(\/[A-Za-z0-9_-]+)+$/;
const viewPathSet = new Set(viewPathList);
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
    const [collapsed, setCollapsed] = useState(() => new Set());   // 하위 메뉴를 접은 메뉴 ID

    // 하위 메뉴가 있는 메뉴 / 접힌 메뉴 아래에 있어 숨길 메뉴 (menuList 는 트리 순서라 부모가 항상 먼저 나온다)
    const menuIds = new Set(menuList.map((m) => m.menuId));
    const parentIds = new Set(menuList.map((m) => m.upperMenuId).filter((id) => menuIds.has(id)));
    const hiddenIds = new Set();
    menuList.forEach((m) => {
        if (collapsed.has(m.upperMenuId) || hiddenIds.has(m.upperMenuId)) hiddenIds.add(m.menuId);
    });

    function toggleMenu(menuId) {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (next.has(menuId)) next.delete(menuId);
            else next.add(menuId);
            return next;
        });
    }

    const gridHeader = [
        { title: '메뉴명', field: 'menuNm', render: (row) => (
            <span className="menu-tree-nm" style={{ paddingLeft: (row.menuLvl - 1) * 18 }}>
                {parentIds.has(row.menuId) ? (
                    <button type="button" className="menu-tree-toggle"
                            title={collapsed.has(row.menuId) ? '하위 메뉴 펼치기' : '하위 메뉴 접기'}
                            aria-expanded={!collapsed.has(row.menuId)}
                            onClick={() => toggleMenu(row.menuId)}/>
                ) : (
                    <span className="menu-tree-toggle"/>
                )}
                {row.menuLvl > 1 && <span className="menu-tree-line">└</span>}
                {row.menuNm}
            </span>
        )},
        { title: '상위 메뉴', field: 'upperMenuNm', render: (row) => row.upperMenuNm || '-' },
        { title: '메뉴 경로', field: 'menuUrl', render: (row) => row.menuUrl ? (
            <>
                {row.menuUrl}
                {!viewPathSet.has(row.menuUrl) && <span className="menu-off"> (화면 없음)</span>}
            </>
        ) : '-' },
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
        if (form.menuUrl.trim() && !MENU_URL_PATTERN.test(form.menuUrl.trim())) {
            alert('메뉴 경로는 /폴더/화면명 형식(영문, 숫자, _, -)으로 입력해 주세요.');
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

    // 상위 메뉴 선택지 : 1depth 메뉴만 (메뉴는 2depth 까지)
    //   하위 메뉴를 가진 메뉴는 다른 메뉴 아래로 옮길 수 없으므로 수정 시 선택을 잠근다
    const upperMenuOptions = menuList
        .filter((m) => m.menuLvl === 1 && m.menuId !== form?.menuId)
        .map((m) => ({ value: m.menuId, label: m.menuNm }));

    // 메뉴 경로 자동완성 : 아직 메뉴에 연결되지 않은 화면 파일
    const usedUrls = new Set(menuList
        .filter((m) => m.menuUrl && m.menuId !== form?.menuId)
        .map((m) => m.menuUrl));
    const unusedViewPaths = viewPathList.filter((path) => !usedUrls.has(path));
    const menuUrl = form?.menuUrl.trim() ?? '';

    const iconOptions = ICON_LIST.map((icon) => ({ value: icon, label: icon }));

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>메뉴 관리</h1>
                    <p>좌측 메뉴 구조와 메뉴 경로, 사용 여부와 정렬 순서를 관리합니다.</p>
                </div>

                {/* ───────── 등록 / 수정 영역 ───────── */}
                {form && (
                    <FormProvider data={form} setData={setForm}>
                        <div className="board-search menu-form-panel">
                            <div className="menu-form-head">
                                <h2>{form.menuId ? '메뉴 수정' : '메뉴 신규 등록'}</h2>
                                <button className="btn-reset sm" onClick={closeForm}>닫기</button>
                            </div>

                            <div className="menu-form-grid">
                                <div className="menu-form-field">
                                    <label className="search-label">메뉴명</label>
                                    <Input id="menuNm" placeholder="ex: 코드관리" maxlength={200}/>
                                </div>
                                <div className="menu-form-field">
                                    <label className="search-label">상위 메뉴</label>
                                    <Select id="upperMenuId"
                                            placeholder="상위 메뉴 없음 (1depth)"
                                            options={upperMenuOptions} onChange={changeUpperMenu}
                                            disabled={parentIds.has(form.menuId)}/>
                                </div>
                                <div className="menu-form-field wide">
                                    <label className="search-label">메뉴 경로</label>
                                    <Input id="menuUrl" list="menu-url-list" maxlength={300}
                                           placeholder="ex: /system/CodeManage (비우면 폴더 메뉴)"/>
                                    <datalist id="menu-url-list">
                                        {unusedViewPaths.map((path) => <option key={path} value={path}/>)}
                                    </datalist>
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

                            {menuUrl && MENU_URL_PATTERN.test(menuUrl) && !viewPathSet.has(menuUrl) && (
                                <p className="menu-form-hint">
                                    src/views{menuUrl}.jsx 파일이 아직 없습니다. 파일을 만들기 전까지 '화면 준비 중'으로 표시됩니다.
                                </p>
                            )}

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
                        <button className="btn-reset sm" onClick={() => setCollapsed(new Set())}>모두 펼치기</button>
                        <button className="btn-reset sm" onClick={() => setCollapsed(new Set(parentIds))}>모두 접기</button>
                        <button className="btn-search sm" onClick={openCreate}>신규 등록</button>
                    </div>
                </div>

                <Grid
                    headers={gridHeader}
                    apiUrl="/system/menu"
                    ref={gridRef}
                    onLoad={setMenuList}
                    rowFilter={(row) => !hiddenIds.has(row.menuId)}
                />
            </div>
        </div>
    );
}
