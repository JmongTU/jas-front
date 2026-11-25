import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Panel,
    ConnectionMode, ConnectionLineType, applyNodeChanges, applyEdgeChanges, useReactFlow, useNodesInitialized,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@/css/erd.css";
import { v4 as uuidv4 } from "uuid";
import { Button, Select } from "@/components/InputForm.jsx"
import apiCall from "@/js/api-call.js";
import storeProject from "@/js/store/store-project.js";
import storeMenu from "@/js/store/store-menu.js";
import { fromServer, toPayload, graphSignature, validateGraph } from "@/js/erd/mapper.js";
import { exportErdPdf, PAPER_OPTIONS, stamp } from "@/js/erd/export.js";
import TableNode from "@/components/erd/TableNode.jsx";
import SubjectNode from "@/components/erd/SubjectNode.jsx";
import ErdHistoryPanel from "@/components/erd/ErdHistoryPanel.jsx";
import ErdConflictModal from "@/components/erd/ErdConflictModal.jsx";
import ErdCompareModal from "@/components/erd/ErdCompareModal.jsx";
import RelationEdge from "@/components/erd/RelationEdge.jsx";
import { ErdContext } from "@/components/erd/ErdContext.jsx";
import StdColumnModal from "@/components/erd/StdColumnModal.jsx";
import { BLOCK_PREFIX, EMPTY_STD, buildStd, collectViolations, termTypePatch, violationMessage, violationReason } from "@/js/erd/standard.js";
import { DIALECTS, GRID_SIZE, createColumn, createTableNode, createSubjectNode } from "@/js/erd/const.js";
import { autoLayout, subjectIdOf, sizeOf } from "@/js/erd/layout.js";
import {
    CARDINALITIES, createRelation, updateRelation, reconnectRelation, removeFkColumns, propagateParentType, columnRelationUse,
} from "@/js/erd/relation.js";

// nodeTypes / edgeTypes 는 컴포넌트 밖에 고정 (안에서 만들면 렌더마다 새로 그려진다)
const nodeTypes = { table: TableNode, subject: SubjectNode };
const edgeTypes = { relation: RelationEdge };

// 머지 때 양쪽이 서로 다른 곳으로 옮긴 테이블을 구분하는 색 (현재 브랜치 / 합쳐 들어오는 브랜치)
const CMP_COLORS = { ours: '#2f7de1', theirs: '#e8890c' };

const HISTORY_LIMIT = 100;     // Undo 최대 단계
const EDIT_MERGE_MS = 1000;    // 같은 칸을 이 시간 안에 계속 고치면 Undo 한 단계로 합친다
const NOTICE_MS = 4000;
const DRAG_START_PX = 6;       // 이만큼 움직여야 클릭이 아니라 끌기로 본다
const HANDLE_SNAP_PX = 28;     // 관계선 끝을 놓을 때 이 거리 안의 연결점에 붙는다
const DRAG_MIME = 'application/erd-table';
const TYPE_LIST_ID = 'erd-type-list';

// 서버가 표준 때문에 저장 / 머지를 막았을 때의 오류 (메시지에 목록이 들어 있다)
const isStdError = (err) => String(err?.message ?? '').startsWith(BLOCK_PREFIX);

function ErdCanvas() {
    const { screenToFlowPosition, fitView } = useReactFlow();
    const wrapRef = useRef(null);

    const [nodes, setNodes] = useState([]);
    const [edges, setEdges] = useState([]);
    const [dialect, setDialect] = useState('postgresql');
    const [snap, setSnap] = useState(true);
    const [notice, setNotice] = useState(null);       // { message, type: 'error' | 'success' }
    // 불러온 ERD 와 지금 작업 중인 브랜치 (ERD 가 없으면 첫 저장 때 만들어진다). headCommitId = 이 브랜치의 마지막 커밋
    const [erdMeta, setErdMeta] = useState({ erdId: null, branchId: null, branchNm: null, mainYn: null, headCommitId: null });
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);   // "저장하시겠습니까?" 확인창
    const [savedSig, setSavedSig] = useState(() => graphSignature([], [], 'postgresql'));   // 마지막으로 불러오거나 저장한 내용
    const [linkDrag, setLinkDrag] = useState(null);   // 관계선을 끌고 있는 중 : { edgeId, origin, fixed, point, snapped }
    const [memo, setMemo] = useState('');                       // 저장할 때 남기는 메모
    const [historyOpen, setHistoryOpen] = useState(false);       // 저장 이력 패널
    const [historyGraph, setHistoryGraph] = useState({ branches: [], commits: [] });   // 브랜치 목록 + 커밋 그래프
    const [branchBusy, setBranchBusy] = useState(false);
    const [pendingMerge, setPendingMerge] = useState(null);     // 머지 결과를 올려 둔 상태 : { commitId, label } — 저장하면 머지 커밋이 된다
    const [ask, setAsk] = useState(null);                         // 확인창 : { message, onOk }
    const [conflictState, setConflictState] = useState(null);     // 머지 충돌 해결창 : { commit, label, branchId, headCommitId, conflicts } — 반영을 누르기 전에는 아무것도 바꾸지 않는다
    const [conflictBusy, setConflictBusy] = useState(false);
    const [exportOpen, setExportOpen] = useState(false);          // PDF 내보내기 옵션창
    const [exportPaper, setExportPaper] = useState('A3');
    const [exportScope, setExportScope] = useState('ALL');       // 'ALL' = 전체, 아니면 내보낼 주제 영역 id
    const [exporting, setExporting] = useState(false);
    const [compareState, setCompareState] = useState(null);       // 두 커밋 비교창 : { from, to, note, changes, loading } — 보기만 한다 (아무것도 바꾸지 않는다)
    const [posCompare, setPosCompare] = useState(null);           // 머지 때 양쪽이 다르게 바꾼 테이블 위치 / 주제 영역 : { items:[{kind:'table'|'subject', id, name, ours, theirs}], oursName, theirsName } — 정하기 전에는 저장하지 못한다
    const [historyLoading, setHistoryLoading] = useState(false);
    const [restoringId, setRestoringId] = useState(null);        // 불러오는 중인 이력
    const [std, setStd] = useState(EMPTY_STD);                    // 프로젝트 표준(표준용어 + 도메인) : 컬럼을 표준에서 고르고 표준 외 컬럼을 표시하는 기준
    const [stdBlock, setStdBlock] = useState(null);              // 표준 때문에 저장 / 머지가 막혔을 때 보여 주는 안내 : { message }
    const [stdPanel, setStdPanel] = useState(false);             // 표준 외 컬럼 목록 패널
    const [stdPicker, setStdPicker] = useState(null);            // 컬럼 선택창 (물리명을 눌렀을 때) : { nodeId, colId }
    const stdRef = useRef(EMPTY_STD);
    stdRef.current = std;

    // 이벤트 핸들러가 항상 최신 값을 읽도록 ref 로 들고 있는다
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;
    const edgesRef = useRef(edges);
    edgesRef.current = edges;
    const dialectRef = useRef(dialect);
    dialectRef.current = dialect;
    const snapRef = useRef(snap);
    snapRef.current = snap;
    const erdMetaRef = useRef(erdMeta);
    erdMetaRef.current = erdMeta;
    const confirmOpenRef = useRef(confirmOpen);
    confirmOpenRef.current = confirmOpen || !!ask || !!conflictState || !!compareState || exportOpen || !!stdPicker;
    const historyOpenRef = useRef(historyOpen);
    historyOpenRef.current = historyOpen;
    const historyReqRef = useRef(0);        // 이력 목록 요청 번호 (프로젝트를 바꾸면 이전 응답은 버린다)
    const pendingMergeRef = useRef(null);
    pendingMergeRef.current = pendingMerge;
    const exportingRef = useRef(false);
    const posCompareRef = useRef(null);
    posCompareRef.current = posCompare;
    const restoredFromRef = useRef(null);   // 저장 이력에서 불러온 버전 (저장 메모의 기본값으로 쓴다)

    // 상단에서 선택한 프로젝트 : 이 프로젝트의 ERD 를 불러오고, 저장도 이 프로젝트로 한다
    const projectId = storeProject.useSelectedProjectId();
    const loadedProjectRef = useRef(null);   // 지금 화면에 올라와 있는 ERD 의 프로젝트
    const loadReqRef = useRef(0);            // 프로젝트를 빨리 바꿀 때 이전 응답은 버리기 위한 번호
    const fitAfterLoadRef = useRef(false);   // 불러온 직후 한 번 전체가 보이게 맞춘다 (노드 크기가 측정된 뒤에)
    const nodesInitialized = useNodesInitialized();

    // 저장하지 않은 변경이 있는지 (Undo 로 원래대로 돌려 놓으면 변경 없음으로 돌아온다)
    //   머지 결과를 올려 둔 상태도 "저장 안 됨" 이다 (내용이 지금과 같아도 머지 커밋으로 저장해야 합쳐진 기록이 남는다)
    const dirty = useMemo(
        () => graphSignature(nodes, edges, dialect) !== savedSig || pendingMerge !== null,
        [nodes, edges, dialect, savedSig, pendingMerge],
    );
    const dirtyRef = useRef(dirty);
    dirtyRef.current = dirty;

    const pastRef = useRef([]);        // Undo 용 이전 상태들 ({ nodes, edges } — 배열은 수정하지 않고 새로 만들므로 참조만 저장)
    const futureRef = useRef([]);      // Redo 용
    const lastEditRef = useRef({ key: null, at: 0 });
    const dragStartRef = useRef(null);
    const clipboardRef = useRef({ nodes: [], edges: [] });
    const pasteCountRef = useRef(0);
    const tableNoRef = useRef(0);
    const subjectNoRef = useRef(0);
    const subjectDragRef = useRef(null);   // 주제 영역을 끄는 동안 : 같이 움직일 테이블들
    const noticeTimerRef = useRef(null);

    const currentGraph = () => ({ nodes: nodesRef.current, edges: edgesRef.current });

    // 화면 위쪽에 잠깐 보이는 안내 메시지
    //   (캔버스에서는 alert 를 쓰지 않는다 : 닫은 뒤 휠 확대/축소가 잠시 먹통이 되는 일이 있어서)
    const notify = useCallback((message, type = 'error') => {
        setNotice({ message, type });
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => setNotice(null), NOTICE_MS);
    }, []);
    useEffect(() => () => clearTimeout(noticeTimerRef.current), []);

    // ───────── Undo / Redo ─────────
    const pushHistory = useCallback((snapshot = currentGraph()) => {
        pastRef.current.push(snapshot);
        if (pastRef.current.length > HISTORY_LIMIT) pastRef.current.shift();
        futureRef.current = [];
        lastEditRef.current = { key: null, at: 0 };
    }, []);

    // 입력창에서 글자를 칠 때마다 Undo 단계가 쌓이지 않도록 같은 칸의 연속 수정은 합친다
    const commitEdit = useCallback((key) => {
        const now = Date.now();
        const last = lastEditRef.current;
        if (last.key !== key || now - last.at > EDIT_MERGE_MS) {
            pushHistory();
        }
        lastEditRef.current = { key, at: now };
    }, [pushHistory]);

    // 양쪽이 다르게 바꾼 테이블 위치 / 주제 영역을 한쪽(ours / theirs) 것으로 맞춘다. ids 가 없으면 모두. Ctrl+Z 로 되돌릴 수 있다
    //   테이블은 위치만, 주제 영역은 위치와 크기를 그 쪽 것으로 한다 (이름 / 색은 충돌 해결창에서 정한다)
    const applyPositions = useCallback((side, ids = null) => {
        const compare = posCompareRef.current;
        if (!compare) return;

        const targets = new Map(compare.items.filter((item) => !ids || ids.includes(item.id)).map((item) => [item.id, item]));
        if (targets.size === 0) return;

        pushHistory();
        setNodes((nds) => nds.map((n) => {
            const item = targets.get(n.id);
            if (!item) return n;

            const value = item[side];
            if (item.kind === 'table') return { ...n, position: { x: value.posX, y: value.posY } };
            return {
                ...n,
                position: { x: value.posX, y: value.posY },
                width: value.width, height: value.height, measured: { width: value.width, height: value.height },
            };
        }));

        const rest = compare.items.filter((item) => !targets.has(item.id));
        setPosCompare(rest.length > 0 ? { ...compare, items: rest } : null);
        notify(`'${side === 'ours' ? compare.oursName : compare.theirsName}' 쪽으로 적용했습니다. (Ctrl+Z 로 되돌리기)`, 'success');
    }, [pushHistory, notify]);

    // ───────── 머지 위치 비교 ─────────
    //   위치가 다른 테이블 / 다르게 바뀐 주제 영역은 현재 브랜치 것(실제 노드)과 합쳐 들어오는 브랜치 것(표시용 복사본)을 색을 달리해 두 벌로 보여 준다.
    //   복사본은 화면에만 그리고 nodes 상태 / 저장 내용에는 들어가지 않는다
    const displayNodes = useMemo(() => {
        if (!posCompare) return nodes;

        const items = new Map(posCompare.items.map((item) => [item.id, item]));
        const ghosts = [];
        const real = nodes.map((n) => {
            const item = items.get(n.id);
            if (!item) return n;

            const theirs = item.theirs;
            const theirsNode = item.kind === 'subject'
                ? { width: theirs.width, height: theirs.height, measured: { width: theirs.width, height: theirs.height }, data: n.data }
                : { data: n.data };

            ghosts.push({
                ...n,
                ...theirsNode,
                id: `${n.id}::cmp`,
                position: { x: theirs.posX, y: theirs.posY },
                selected: false, draggable: false, selectable: false, connectable: false, deletable: false, focusable: false,
                className: 'erd-ghost',
            });
            const last = ghosts[ghosts.length - 1];
            last.data = { ...last.data, compare: { label: posCompare.theirsName, color: CMP_COLORS.theirs, onApply: () => applyPositions('theirs', [n.id]) } };

            return { ...n, data: { ...n.data, compare: { label: posCompare.oursName, color: CMP_COLORS.ours, onApply: () => applyPositions('ours', [n.id]) } } };
        });
        return [...real, ...ghosts];
    }, [nodes, posCompare, applyPositions]);

    // 새 테이블 이름(NEW_TABLE_n)의 번호가 화면에 있는 테이블과 겹치지 않게 이어서 센다
    //   (불러오기 / 이력 복원 / 실행취소처럼 테이블 구성이 한꺼번에 바뀔 때마다 다시 센다)
    const recount = useCallback((graphNodes) => {
        tableNoRef.current = graphNodes.reduce((max, n) => {
            const matched = n.type === 'table' && /^NEW_TABLE_(\d+)$/.exec(n.data.physicalName);
            return matched ? Math.max(max, Number(matched[1])) : max;
        }, 0);
        subjectNoRef.current = graphNodes.filter((n) => n.type === 'subject').length;
    }, []);

    const restore = useCallback((graph) => {
        lastEditRef.current = { key: null, at: 0 };
        setNodes(graph.nodes);
        setEdges(graph.edges);
        recount(graph.nodes);
    }, [recount]);

    const undo = useCallback(() => {
        const prev = pastRef.current.pop();
        if (!prev) return;
        restoredFromRef.current = null;   // 되돌렸으면 "이력에서 복원" 메모를 기본값으로 쓰지 않는다
        setPendingMerge(null);            // 머지 결과를 되돌렸으면 머지 커밋으로 저장하지 않는다
        setPosCompare(null);
        futureRef.current.push(currentGraph());
        restore(prev);
    }, [restore]);

    const redo = useCallback(() => {
        const next = futureRef.current.pop();
        if (!next) return;
        pastRef.current.push(currentGraph());
        restore(next);
    }, [restore]);

    // ───────── 테이블 / 컬럼 편집 ─────────
    const updateTable = useCallback((nodeId, patch, field) => {
        commitEdit(`${nodeId}:${field}`);
        setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
    }, [commitEdit]);

    const updateColumn = useCallback((nodeId, colId, patch, field) => {
        // 관계에서 부모 키로 쓰이는 컬럼은 PK 를 해제할 수 없다
        if (patch.pk === false && columnRelationUse(edgesRef.current, colId).asParent) {
            notify('관계의 부모 키로 쓰이는 컬럼은 PK 를 해제할 수 없습니다. 관계를 먼저 삭제해 주세요.');
            return;
        }

        commitEdit(`${nodeId}:${colId}:${field}`);
        setNodes((nds) => {
            const updated = nds.map((n) => {
                if (n.id !== nodeId) return n;
                const columns = n.data.columns.map((col) => {
                    if (col.id !== colId) return col;
                    const next = { ...col, ...patch };
                    if (next.pk) next.nn = true;   // PK 는 항상 NOT NULL
                    return next;
                });
                return { ...n, data: { ...n.data, columns } };
            });
            // 부모 PK 의 타입/길이가 바뀌면 자식 FK 컬럼도 따라간다
            return propagateParentType(updated, edgesRef.current, colId, patch);
        });
    }, [commitEdit, notify]);

    const addColumn = useCallback((nodeId) => {
        pushHistory();
        const column = createColumn({ type: DIALECTS[dialectRef.current].defaultTextType });
        setNodes((nds) => nds.map((n) => (
            n.id === nodeId ? { ...n, data: { ...n.data, columns: [...n.data.columns, column] } } : n
        )));
    }, [pushHistory]);

    // 표준용어를 골랐을 때 : 컬럼명 · 논리명과 (도메인이 있으면) 타입 · 길이를 한꺼번에 채운다. FK 컬럼의 타입은 부모를 따라가므로 건드리지 않는다
    const applyTerm = useCallback((nodeId, colId, term) => {
        const col = nodesRef.current.find((n) => n.id === nodeId)?.data.columns.find((c) => c.id === colId);
        const typePatch = col?.fk ? null : termTypePatch(term);
        updateColumn(nodeId, colId, { physicalName: term.engAbbrNm, logicalName: term.termNm, ...(typePatch ?? {}) }, 'term');
    }, [updateColumn]);

    const openStdPicker = useCallback((nodeId, colId) => setStdPicker({ nodeId, colId }), []);

    const removeColumn = useCallback((nodeId, colId) => {
        const use = columnRelationUse(edgesRef.current, colId);
        if (use.asParent || use.asChild) {
            notify('관계에서 쓰이는 컬럼은 지울 수 없습니다. 관계를 먼저 삭제해 주세요.');
            return;
        }

        pushHistory();
        setNodes((nds) => nds.map((n) => (
            n.id === nodeId ? { ...n, data: { ...n.data, columns: n.data.columns.filter((c) => c.id !== colId) } } : n
        )));
    }, [pushHistory, notify]);

    // ───────── 관계 ─────────
    const onConnect = useCallback((connection) => {
        const parent = nodesRef.current.find((n) => n.id === connection.source);
        if (!parent) return;
        if (!parent.data.columns.some((col) => col.pk)) {
            notify('부모 테이블에 PK 컬럼이 없습니다. PK 를 지정한 뒤 다시 연결해 주세요.');
            return;
        }

        pushHistory();
        const created = createRelation(nodesRef.current, connection);
        setNodes(created.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)));
        setEdges((es) => [...es.map((e) => (e.selected ? { ...e, selected: false } : e)), created.edge]);
    }, [pushHistory, notify]);

    // 관계선의 한쪽 끝을 다른 연결점 / 다른 테이블로 옮긴다
    const reconnectEdge = useCallback((oldEdge, connection) => {
        const sameTables = connection.source === oldEdge.source && connection.target === oldEdge.target;

        if (sameTables) {
            // 같은 테이블의 다른 쪽 연결점(왼쪽 ↔ 오른쪽)으로만 옮긴 경우 : 관계 내용과 FK 컬럼은 그대로
            if (connection.sourceHandle === oldEdge.sourceHandle && connection.targetHandle === oldEdge.targetHandle) return;

            pushHistory();
            setEdges((es) => es.map((e) => (
                e.id === oldEdge.id
                    ? { ...e, sourceHandle: connection.sourceHandle, targetHandle: connection.targetHandle }
                    : e
            )));
            return;
        }

        // 다른 테이블로 옮긴 경우 : 부모/자식이 바뀌므로 FK 컬럼을 다시 만든다
        const parent = nodesRef.current.find((n) => n.id === connection.source);
        if (oldEdge.data.cardinality !== 'N:M' && !parent.data.columns.some((col) => col.pk)) {
            notify('부모가 되는 테이블에 PK 컬럼이 없습니다. PK 를 지정한 뒤 다시 옮겨 주세요.');
            return;
        }

        pushHistory();
        const result = reconnectRelation(nodesRef.current, oldEdge, connection);
        setNodes(result.nodes);
        setEdges((es) => es.map((e) => (e.id === oldEdge.id ? result.edge : e)));
    }, [pushHistory, notify]);

    // ───────── 관계선 끌어서 옮기기 ─────────
    //   선 어디든 잡고 끌면, 잡은 지점에서 가까운 쪽 끝이 마우스를 따라온다. 연결점 근처에서 놓으면 그 연결점으로 옮겨진다.
    //   (끝의 작은 점만 잡을 수 있으면 여러 선이 한 연결점에 겹쳐 있을 때 원하는 선을 잡기 어렵다)
    const handleCenter = (nodeId, handleId) => {
        const el = wrapRef.current?.querySelector(`.react-flow__handle[data-nodeid="${nodeId}"][data-handleid="${handleId}"]`);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };

    // 화면 좌표 (x, y) 에서 가장 가까운 연결점 (너무 멀면 null)
    const findHandleAt = (x, y) => {
        let best = null;
        wrapRef.current?.querySelectorAll('.react-flow__handle').forEach((el) => {
            const rect = el.getBoundingClientRect();
            const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
            const dist = Math.hypot(x - center.x, y - center.y);
            if (dist <= HANDLE_SNAP_PX && (!best || dist < best.dist)) {
                best = { dist, center, nodeId: el.dataset.nodeid, handleId: el.dataset.handleid };
            }
        });
        return best;
    };

    const startRelationDrag = useCallback((edgeId, event) => {
        if (event.button !== 0) return;
        const edge = edgesRef.current.find((e) => e.id === edgeId);
        const sourcePoint = edge && handleCenter(edge.source, edge.sourceHandle);
        const targetPoint = edge && handleCenter(edge.target, edge.targetHandle);
        if (!sourcePoint || !targetPoint) return;

        event.preventDefault();   // 끄는 동안 글자가 선택되지 않게
        const toSource = Math.hypot(event.clientX - sourcePoint.x, event.clientY - sourcePoint.y);
        const toTarget = Math.hypot(event.clientX - targetPoint.x, event.clientY - targetPoint.y);
        const end = toSource <= toTarget ? 'source' : 'target';   // 잡은 곳에서 가까운 쪽 끝이 따라온다
        const fixed = end === 'source' ? targetPoint : sourcePoint;
        const rect = wrapRef.current.getBoundingClientRect();
        const origin = { left: rect.left, top: rect.top };
        const startX = event.clientX;
        const startY = event.clientY;
        let moving = false;

        const onMove = (e) => {
            if (!moving) {
                if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_START_PX) return;   // 클릭과 구분
                moving = true;
                // 끌기 시작하면 이 관계선만 선택된 상태로 둔다
                setNodes((nds) => (nds.some((n) => n.selected) ? nds.map((n) => (n.selected ? { ...n, selected: false } : n)) : nds));
                setEdges((es) => es.map((x) => (x.selected === (x.id === edgeId) ? x : { ...x, selected: x.id === edgeId })));
            }
            const hit = findHandleAt(e.clientX, e.clientY);
            setLinkDrag({ edgeId, origin, fixed, point: hit ? hit.center : { x: e.clientX, y: e.clientY }, snapped: !!hit });
        };

        const onUp = (e) => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setLinkDrag(null);
            if (!moving) return;

            const hit = findHandleAt(e.clientX, e.clientY);
            if (!hit) return;   // 연결점 근처가 아니면 원래대로
            reconnectEdge(edge, end === 'source'
                ? { source: hit.nodeId, sourceHandle: hit.handleId, target: edge.target, targetHandle: edge.targetHandle }
                : { source: edge.source, sourceHandle: edge.sourceHandle, target: hit.nodeId, targetHandle: hit.handleId });
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [reconnectEdge]);

    // 관계 속성 변경 : 카디널리티 / 식별 / 선택적 → 자식의 FK 컬럼도 거기에 맞춰 바뀐다
    const updateRelationProps = useCallback((edgeId, patch, field) => {
        const edge = edgesRef.current.find((e) => e.id === edgeId);
        if (!edge) return;

        commitEdit(`${edgeId}:${field}`);
        const result = updateRelation(nodesRef.current, edge, patch);
        setNodes(result.nodes);
        setEdges((es) => es.map((e) => (e.id === edgeId ? result.edge : e)));
    }, [commitEdit]);

    // ───────── 테이블 추가 / 삭제 / 복사 / 붙여넣기 ─────────
    const snapPosition = (position) => (snapRef.current
        ? { x: Math.round(position.x / GRID_SIZE) * GRID_SIZE, y: Math.round(position.y / GRID_SIZE) * GRID_SIZE }
        : position);

    const addTable = useCallback((position) => {
        pushHistory();
        tableNoRef.current += 1;
        const node = createTableNode(snapPosition(position), tableNoRef.current, dialectRef.current);
        setNodes((nds) => [...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), node]);
        setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)));
    }, [pushHistory]);

    // 버튼으로 추가 : 화면 가운데 근처에서 시작해 가로 2칸씩 격자로 겹치지 않게 늘어놓는다
    const addTableAtCenter = useCallback(() => {
        const rect = wrapRef.current.getBoundingClientRect();
        const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 3 });
        const no = tableNoRef.current;
        addTable({ x: center.x - 350 + (no % 2) * 800, y: center.y + Math.floor(no / 2) * 260 });
    }, [addTable, screenToFlowPosition]);

    // ───────── 주제 영역 / 자동 정렬 ─────────
    // 새 주제 영역 : 화면 가운데에 놓는다. 배열 맨 앞에 넣어 테이블보다 아래에 그려지게 한다
    const addSubject = useCallback(() => {
        pushHistory();
        subjectNoRef.current += 1;
        const rect = wrapRef.current.getBoundingClientRect();
        const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        const node = createSubjectNode(snapPosition({ x: center.x - 400, y: center.y - 220 }), subjectNoRef.current);
        setNodes((nds) => [node, ...nds.map((n) => (n.selected ? { ...n, selected: false } : n))]);
        setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)));
    }, [pushHistory, screenToFlowPosition]);

    const updateSubject = useCallback((nodeId, patch, field) => {
        commitEdit(`${nodeId}:${field}`);
        setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
    }, [commitEdit]);

    // 주제 영역만 지운다 (안에 있던 테이블은 그대로 남는다)
    const removeSubject = useCallback((nodeId) => {
        pushHistory();
        setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    }, [pushHistory]);

    // 크기를 바꾸기 시작할 때 Undo 기록을 남긴다
    const beginEdit = useCallback(() => {
        pushHistory();
    }, [pushHistory]);

    // 자동 정렬 : 한 번의 Undo 로 되돌릴 수 있다
    const runAutoLayout = useCallback(() => {
        if (!nodesRef.current.some((n) => n.type === 'table')) return;
        pushHistory();
        const laid = autoLayout(nodesRef.current, edgesRef.current);
        setNodes(laid.nodes);
        setEdges(laid.edges);
        setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 50);
    }, [pushHistory, fitView]);

    // 선택한 테이블 / 관계 삭제 : 테이블이 지워지면 연결된 관계도 지워지고,
    //   관계가 지워지면 그 관계가 자식 테이블에 만들어 둔 FK 컬럼도 함께 지워진다
    const deleteSelected = useCallback(() => {
        const { nodes: ns, edges: es } = currentGraph();
        const deletedNodeIds = new Set(ns.filter((n) => n.selected).map((n) => n.id));
        const deletedEdges = es.filter((e) => e.selected || deletedNodeIds.has(e.source) || deletedNodeIds.has(e.target));
        if (deletedNodeIds.size === 0 && deletedEdges.length === 0) return;

        pushHistory();
        const deletedEdgeIds = new Set(deletedEdges.map((e) => e.id));
        const remainNodes = ns.filter((n) => !deletedNodeIds.has(n.id));
        setNodes(removeFkColumns(remainNodes, deletedEdges));
        setEdges(es.filter((e) => !deletedEdgeIds.has(e.id)));
    }, [pushHistory]);

    // 복사 : 선택한 테이블과, 선택한 테이블끼리 이어진 관계 (주제 영역은 복사하지 않는다)
    const copySelected = useCallback(() => {
        const selected = nodesRef.current.filter((n) => n.selected && n.type === 'table');
        if (selected.length === 0) return;

        const ids = new Set(selected.map((n) => n.id));
        clipboardRef.current = structuredClone({
            nodes: selected.map(({ id, position, data }) => ({ id, position, data })),
            edges: edgesRef.current.filter((e) => ids.has(e.source) && ids.has(e.target)),
        });
        pasteCountRef.current = 0;
    }, []);

    const paste = useCallback(() => {
        const clip = clipboardRef.current;
        if (clip.nodes.length === 0) return;

        pushHistory();
        pasteCountRef.current += 1;
        const offset = GRID_SIZE * 2 * pasteCountRef.current;

        // 새 id 를 매기고, 관계가 가리키는 테이블/컬럼 id 도 새 id 로 바꾼다
        const nodeIdMap = new Map();
        const columnIdMap = new Map();
        const copiedNodes = clip.nodes.map(({ id, position, data }) => {
            const newId = uuidv4();
            nodeIdMap.set(id, newId);
            return {
                id: newId,
                type: 'table',
                position: { x: position.x + offset, y: position.y + offset },
                selected: true,
                data: {
                    ...structuredClone(data),
                    physicalName: `${data.physicalName}_COPY`,
                    columns: data.columns.map((col) => {
                        const newColumnId = uuidv4();
                        columnIdMap.set(col.id, newColumnId);
                        return { ...col, id: newColumnId };
                    }),
                },
            };
        });

        const copiedEdges = clip.edges.map((edge) => ({
            ...edge,
            id: uuidv4(),
            source: nodeIdMap.get(edge.source),
            target: nodeIdMap.get(edge.target),
            selected: false,
            data: {
                ...edge.data,
                columnMap: edge.data.columnMap.map((m) => ({
                    parentColumnId: columnIdMap.get(m.parentColumnId),
                    childColumnId: columnIdMap.get(m.childColumnId),
                })),
            },
        }));

        // 복사되지 않은 테이블과의 관계로 만들어졌던 FK 컬럼은 일반 컬럼이 된다
        const keptFkIds = new Set(copiedEdges.flatMap((e) => e.data.columnMap.map((m) => m.childColumnId)));
        copiedNodes.forEach((n) => {
            n.data.columns = n.data.columns.map((col) => (col.fk && !keptFkIds.has(col.id) ? { ...col, fk: false } : col));
        });

        setNodes((nds) => [...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copiedNodes]);
        setEdges((es) => [...es.map((e) => (e.selected ? { ...e, selected: false } : e)), ...copiedEdges]);
    }, [pushHistory]);

    // ───────── React Flow 이벤트 ─────────
    const onNodesChange = useCallback((changes) => {
        setNodes((nds) => applyNodeChanges(changes, nds));
    }, []);

    const onEdgesChange = useCallback((changes) => {
        setEdges((es) => applyEdgeChanges(changes, es));
    }, []);

    // 끌기 : 시작 전 상태를 기억했다가, 실제로 움직였을 때만 Undo 단계로 저장
    const onNodeDragStart = useCallback((_event, node) => {
        dragStartRef.current = currentGraph();

        // 주제 영역을 끌면 그 안에 있는 테이블이 같이 움직이도록 시작 위치를 기억한다
        //   (이미 선택돼서 함께 끌리는 테이블은 제외 — 두 번 움직이지 않게)
        subjectDragRef.current = null;
        if (node.type === 'subject') {
            const members = new Map();
            nodesRef.current.forEach((n) => {
                if (n.type === 'table' && !n.selected && subjectIdOf(n, [node]) === node.id) {
                    members.set(n.id, { ...n.position });
                }
            });
            subjectDragRef.current = { subjectId: node.id, start: { ...node.position }, members };
        }
    }, []);

    const onNodeDrag = useCallback((_event, node) => {
        const drag = subjectDragRef.current;
        if (!drag || drag.subjectId !== node.id || drag.members.size === 0) return;

        const dx = node.position.x - drag.start.x;
        const dy = node.position.y - drag.start.y;
        setNodes((nds) => nds.map((n) => {
            const from = drag.members.get(n.id);
            return from ? { ...n, position: { x: from.x + dx, y: from.y + dy } } : n;
        }));
    }, []);

    const onNodeDragStop = useCallback((_event, _node, draggedNodes) => {
        const start = dragStartRef.current;
        dragStartRef.current = null;
        subjectDragRef.current = null;
        if (!start) return;
        const moved = draggedNodes.some((dn) => {
            const before = start.nodes.find((s) => s.id === dn.id);
            return before && (before.position.x !== dn.position.x || before.position.y !== dn.position.y);
        });
        if (moved) pushHistory(start);
    }, [pushHistory]);

    const onDragOver = useCallback((e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        }
    }, []);

    const onDrop = useCallback((e) => {
        if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault();
        addTable(screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    }, [addTable, screenToFlowPosition]);

    // ───────── 불러오기 / 저장 ─────────
    // 서버에서 받은(또는 비어 있는) ERD 로 편집기를 통째로 바꾼다. Undo 기록과 "저장 안 됨" 표시도 처음 상태로
    const resetGraph = useCallback((graph) => {
        pastRef.current = [];
        futureRef.current = [];
        lastEditRef.current = { key: null, at: 0 };

        const nextDialect = graph.dialect && DIALECTS[graph.dialect] ? graph.dialect : dialectRef.current;
        setNodes(graph.nodes);
        setEdges(graph.edges);
        setDialect(nextDialect);
        setErdMeta({
            erdId: graph.erdId ?? null, branchId: graph.branchId ?? null, branchNm: graph.branchNm ?? null,
            mainYn: graph.mainYn ?? null, headCommitId: graph.headCommitId ?? null,
        });
        setSavedSig(graphSignature(graph.nodes, graph.edges, nextDialect));
        restoredFromRef.current = null;
        setPendingMerge(null);
        setPosCompare(null);
        recount(graph.nodes);
    }, [recount]);

    // branchId 가 없으면 main 브랜치. 브랜치를 바꿔 불러올 때는 branchId 를 준다
    const loadErd = useCallback((targetProjectId, branchId = null, onDone = null) => {
        loadReqRef.current += 1;
        const requestNo = loadReqRef.current;
        setLoading(true);

        // apiCall.get 은 값을 그대로 주소에 이어 붙이므로 (null → "null") 브랜치를 지정하지 않을 때는 파라미터 자체를 보내지 않는다
        apiCall.get('/erd', branchId ? { projectId: targetProjectId, branchId } : { projectId: targetProjectId },
            (res) => {
                if (requestNo !== loadReqRef.current) return;   // 그 사이 다른 프로젝트를 골랐다
                const loaded = fromServer(res);
                resetGraph(loaded);
                setLoading(false);
                fitAfterLoadRef.current = loaded.nodes.length > 0;
                if (onDone) onDone(loaded);
            },
            (err) => {
                if (requestNo !== loadReqRef.current) return;
                setLoading(false);
                notify(err?.message || 'ERD 를 불러오지 못했습니다.');
            },
        );
    }, [resetGraph, notify]);

    // 불러온 테이블들의 크기 측정이 끝나면 전체가 한눈에 보이도록 화면을 맞춘다
    useEffect(() => {
        if (nodesInitialized && fitAfterLoadRef.current) {
            fitAfterLoadRef.current = false;
            fitView({ padding: 0.2, duration: 200 });
        }
    }, [nodesInitialized, fitView]);

    // 프로젝트 표준 불러오기 : 실패하면 표준 없이 쓴다 (저장 / 머지의 최종 판단은 서버가 한다)
    const loadStd = useCallback((targetProjectId) => {
        apiCall.get('/erd/standard', { projectId: targetProjectId },
            (res) => { if (targetProjectId === loadedProjectRef.current) setStd(buildStd(res)); },
            () => { if (targetProjectId === loadedProjectRef.current) setStd(EMPTY_STD); },
        );
    }, []);

    // 상단 프로젝트 선택이 바뀌면 그 프로젝트의 ERD 를 불러온다
    useEffect(() => {
        if (projectId === loadedProjectRef.current) return;

        if (dirtyRef.current && !confirm('저장하지 않은 변경이 있습니다. 프로젝트를 바꾸면 변경 내용이 사라집니다.\n계속하시겠습니까?')) {
            storeProject.select(loadedProjectRef.current);   // 선택을 원래 프로젝트로 되돌린다
            return;
        }

        loadedProjectRef.current = projectId;
        loadReqRef.current += 1;   // 아직 오지 않은 이전 응답은 무시
        historyReqRef.current += 1;
        setHistoryOpen(false);     // 저장 이력은 프로젝트마다 다르다
        setConflictState(null);    // 풀던 충돌도 그 프로젝트의 것이다
        setCompareState(null);
        setHistoryGraph({ branches: [], commits: [] });
        setHistoryLoading(false);
        resetGraph({ nodes: [], edges: [], dialect: null, erdId: null });
        setStd(EMPTY_STD);
        setStdBlock(null);
        setStdPanel(false);
        setStdPicker(null);
        if (projectId != null) {
            loadErd(projectId);
            loadStd(projectId);
        } else {
            setLoading(false);
        }
    }, [projectId, loadErd, loadStd, resetGraph]);

    // 서버에 있는 내용으로 다시 불러오기 (저장 충돌이 났을 때 등)
    const reload = useCallback(() => {
        if (loadedProjectRef.current == null) return;
        if (dirtyRef.current && !confirm('저장하지 않은 변경 내용이 사라집니다.\n다시 불러오시겠습니까?')) return;
        loadErd(loadedProjectRef.current, erdMetaRef.current.branchId);   // 지금 브랜치를 다시 불러온다
        loadStd(loadedProjectRef.current);                                // 표준도 다시 (그 사이 표준사전이 바뀌었을 수 있다)
    }, [loadErd, loadStd]);

    // ───────── 저장 이력 ─────────
    const loadHistory = useCallback(() => {
        const targetProjectId = loadedProjectRef.current;
        if (targetProjectId == null) return;

        historyReqRef.current += 1;
        const requestNo = historyReqRef.current;
        setHistoryLoading(true);
        apiCall.get('/erd/history', { projectId: targetProjectId },
            (res) => {
                if (requestNo !== historyReqRef.current) return;
                setHistoryGraph({ branches: res?.branches ?? [], commits: res?.commits ?? [] });
                setHistoryLoading(false);
            },
            (err) => {
                if (requestNo !== historyReqRef.current) return;
                setHistoryLoading(false);
                notify(err?.message || '저장 이력을 불러오지 못했습니다.');
            },
        );
    }, [notify]);

    const toggleHistory = useCallback(() => {
        if (historyOpenRef.current) {
            setHistoryOpen(false);
            return;
        }
        setHistoryOpen(true);
        loadHistory();
    }, [loadHistory]);

    // 불러온 스냅샷(이력 복원 / 머지 결과)을 화면에 올린다 : Ctrl+Z 로 되돌릴 수 있게 지금 상태를 남기고 통째로 바꾼다
    const applySnapshot = useCallback((snap, nextDialect) => {
        pushHistory();
        setNodes(snap.nodes);
        setEdges(snap.edges);
        setDialect(nextDialect);
        recount(snap.nodes);
        fitAfterLoadRef.current = snap.nodes.length > 0;
    }, [pushHistory, recount]);

    // 이력의 버전을 화면에 올린다 : 서버에는 아무것도 바꾸지 않는다. 저장해야 새 버전으로 기록된다.
    //   (Undo 로 되돌릴 수 있고, 지금 브랜치의 마지막 커밋(erdMeta.headCommitId)을 그대로 쓰므로 그 사이 다른 사람이 저장했으면 저장할 때 충돌로 막힌다)
    const restoreHistory = useCallback((item) => {
        const targetProjectId = loadedProjectRef.current;
        if (targetProjectId == null || restoringId) return;

        setRestoringId(item.historyId);
        apiCall.get('/erd/history/detail', { projectId: targetProjectId, historyId: item.historyId },
            (res) => {
                setRestoringId(null);
                if (targetProjectId !== loadedProjectRef.current) return;   // 그 사이 프로젝트를 바꿨다

                const snap = fromServer(res.snapshot);
                const nextDialect = snap.dialect && DIALECTS[snap.dialect] ? snap.dialect : dialectRef.current;
                if (graphSignature(snap.nodes, snap.edges, nextDialect) === graphSignature(nodesRef.current, edgesRef.current, dialectRef.current)) {
                    notify(`v${res.version} 은 지금 화면과 같은 내용입니다.`, 'success');
                    return;
                }

                applySnapshot(snap, nextDialect);
                restoredFromRef.current = res.version;
                setPendingMerge(null);
                setPosCompare(null);
                notify(`v${res.version} 을 불러왔습니다. 저장하면 새 버전으로 기록됩니다. (Ctrl+Z 로 되돌리기)`, 'success');
            },
            (err) => {
                setRestoringId(null);
                notify(err?.message || '저장 이력을 불러오지 못했습니다.');
            },
        );
    }, [restoringId, applySnapshot, notify]);

    // 저장하지 않은 변경이 있으면 사라진다고 먼저 물어보고 실행한다
    const confirmDiscard = useCallback((message, action) => {
        if (dirtyRef.current) setAsk({ message, onOk: action });
        else action();
    }, []);

    // 다른 브랜치로 전환 : 그 브랜치의 마지막 커밋 내용을 불러온다
    const switchBranch = useCallback((branch) => {
        confirmDiscard('저장하지 않은 변경 내용이 사라집니다.\n브랜치를 전환하시겠습니까?', () => {
            loadErd(loadedProjectRef.current, branch.branchId, (loaded) => {
                notify(`${loaded.branchNm} 브랜치로 전환했습니다.`, 'success');
            });
        });
    }, [confirmDiscard, loadErd, notify]);

    // 선택한 커밋 위치에서 새 브랜치를 만들고, 바로 그 브랜치로 전환한다
    const createBranch = useCallback((commit, name, done) => {
        if (!name) {
            notify('브랜치 이름을 입력해 주세요.');
            return;
        }

        const run = () => {
            const targetProjectId = loadedProjectRef.current;
            setBranchBusy(true);
            apiCall.post('/erd/branch', { projectId: targetProjectId, branchNm: name, commitId: commit.historyId },
                (res) => {
                    setBranchBusy(false);
                    done();
                    if (targetProjectId !== loadedProjectRef.current) return;
                    loadErd(targetProjectId, res.branchId, () => notify(`${res.branchNm} 브랜치를 만들고 전환했습니다.`, 'success'));
                    loadHistory();
                },
                (err) => {
                    setBranchBusy(false);
                    notify(err?.message || '브랜치를 만들지 못했습니다.');
                },
            );
        };
        confirmDiscard('저장하지 않은 변경 내용은 새 브랜치로 옮겨지지 않고 사라집니다.\n새 브랜치를 만들고 전환하시겠습니까?', run);
    }, [confirmDiscard, loadErd, loadHistory, notify]);

    // 브랜치 삭제 (커밋은 남는다). 지금 작업 중인 브랜치는 지울 수 없다
    const deleteBranch = useCallback((branch) => {
        if (branch.branchId === erdMetaRef.current.branchId) {
            notify('지금 작업 중인 브랜치는 삭제할 수 없습니다. 다른 브랜치로 전환한 뒤 삭제해 주세요.');
            return;
        }

        setAsk({
            message: `'${branch.branchNm}' 브랜치를 삭제하시겠습니까?\n이 브랜치에만 있던 커밋은 그래프에서 보이지 않게 됩니다.`,
            onOk: () => {
                const targetProjectId = loadedProjectRef.current;
                setBranchBusy(true);
                apiCall.post('/erd/branch/delete', { projectId: targetProjectId, branchId: branch.branchId },
                    () => {
                        setBranchBusy(false);
                        notify(`${branch.branchNm} 브랜치를 삭제하였습니다.`, 'success');
                        loadHistory();
                    },
                    (err) => {
                        setBranchBusy(false);
                        notify(err?.message || '브랜치를 삭제하지 못했습니다.');
                    },
                );
            },
        });
    }, [loadHistory, notify]);

    // 서버가 계산한 머지 결과를 화면에 올린다 : 확인한 뒤 저장해야 머지 커밋(부모 둘)이 된다
    const applyMergeResult = useCallback((res, label) => {
        const snap = fromServer(res.snapshot);
        applySnapshot(snap, snap.dialect && DIALECTS[snap.dialect] ? snap.dialect : dialectRef.current);
        restoredFromRef.current = null;
        setPendingMerge({ commitId: res.sourceCommitId, label });

        // 양쪽이 같은 테이블을 서로 다른 곳으로 옮겼거나 같은 주제 영역을 다르게 바꿨으면 둘 다 보여 주고 따를 쪽을 고르게 한다
        const diffs = [
            ...(res.positionDiffs ?? []).map((d) => ({ kind: 'table', id: d.tableId, name: d.name, ours: d.ours, theirs: d.theirs })),
            ...(res.subjectDiffs ?? []).map((d) => ({ kind: 'subject', id: d.subjectId, name: d.name, ours: d.ours, theirs: d.theirs })),
        ];
        setPosCompare(diffs.length > 0 ? { items: diffs, oursName: erdMetaRef.current.branchNm, theirsName: label } : null);

        const warning = res.warnings?.length > 0 ? ` ⚠ ${res.warnings.join(' / ')}` : '';
        const compare = diffs.length > 0 ? ` 위치 / 크기가 다른 항목 ${diffs.length}개 : 각 이름표의 '이 쪽 적용' 으로 따를 쪽을 골라 주세요.` : '';
        notify(`'${label}' 을 합친 결과를 불러왔습니다. 확인한 뒤 저장하면 머지 커밋이 됩니다.${compare}${warning}`, res.warnings?.length > 0 ? 'error' : 'success');
    }, [applySnapshot, notify]);

    // 표준 때문에 막힌 응답인지 : 서버가 main 에 합칠 결과 안의 표준 외 컬럼을 standardViolations 로 알려 준다
    const blockedByStandard = useCallback((res) => {
        if (res?.standardViolations?.length > 0) {
            setStdBlock({ message: violationMessage(res.standardViolations, '머지') });
            return true;
        }
        return false;
    }, []);

    // 선택한 커밋의 변경을 현재 브랜치에 합친다 : 서버가 3-way 로 합친 결과를 계산해 주면 화면에 올려 놓고,
    //   확인한 뒤 저장해야 머지 커밋(부모 둘)이 된다. 충돌이 있으면 아직 합치지 않고 충돌 해결창에서 고르게 한다.
    //   현재 브랜치가 그 커밋의 조상이면 머지 커밋 없이 브랜치 끝만 옮긴다 (fast-forward)
    const mergeCommit = useCallback((commit) => {
        const meta = erdMetaRef.current;
        if (!meta.branchId || !meta.headCommitId) return;

        const sourceBranch = historyGraph.branches.find((b) => b.headCommitId === commit.historyId);
        const label = sourceBranch ? sourceBranch.branchNm : `v${commit.version}`;

        setAsk({
            message: `'${label}' 의 변경을 '${meta.branchNm}' 브랜치에 합칩니다.\n지금 화면의 저장하지 않은 변경 내용은 사라집니다.\n계속하시겠습니까?`,
            onOk: () => {
                const targetProjectId = loadedProjectRef.current;
                setBranchBusy(true);
                apiCall.post('/erd/merge',
                    { projectId: targetProjectId, branchId: meta.branchId, headCommitId: meta.headCommitId, sourceCommitId: commit.historyId },
                    (res) => {
                        setBranchBusy(false);
                        if (targetProjectId !== loadedProjectRef.current) return;

                        if (res.alreadyMerged) {
                            notify(`'${label}' 은 이미 '${meta.branchNm}' 브랜치에 합쳐져 있습니다.`, 'success');
                            return;
                        }
                        // main 에 합치는 경우 표준 외 컬럼이 들어 있으면 막는다 (fast-forward 포함)
                        if (blockedByStandard(res)) return;
                        // fast-forward : 현재 브랜치가 그 뒤로 바뀐 게 없으면 Git 처럼 새 커밋 없이 브랜치 끝만 옮긴다
                        if (res.fastForward) {
                            setBranchBusy(true);
                            apiCall.post('/erd/merge/forward',
                                { projectId: targetProjectId, branchId: meta.branchId, headCommitId: meta.headCommitId, sourceCommitId: commit.historyId },
                                () => {
                                    setBranchBusy(false);
                                    if (targetProjectId !== loadedProjectRef.current) return;
                                    loadErd(targetProjectId, meta.branchId, () => notify(`'${meta.branchNm}' 브랜치를 '${label}' 위치로 옮겼습니다. (fast-forward · 새 커밋 없음)`, 'success'));
                                    loadHistory();
                                },
                                (err) => {
                                    setBranchBusy(false);
                                    if (isStdError(err)) setStdBlock({ message: err.message });
                                    else notify(err?.message || '브랜치를 옮기지 못했습니다.');
                                },
                            );
                            return;
                        }
                        // 충돌 : 합치지 않고 충돌 해결창을 연다 (캔버스 / DB 는 그대로)
                        if (res.conflicts?.length > 0) {
                            setConflictState({
                                commit, label, branchId: meta.branchId, headCommitId: meta.headCommitId,
                                conflicts: res.conflicts,
                            });
                            return;
                        }

                        applyMergeResult(res, label);
                    },
                    (err) => {
                        setBranchBusy(false);
                        notify(err?.message || '머지하지 못했습니다.');
                    },
                );
            },
        });
    }, [historyGraph.branches, applyMergeResult, loadErd, loadHistory, notify, blockedByStandard]);

    // 두 커밋의 차이를 보여 준다 : 오래된 쪽(버전 번호가 작은 쪽)이 이전, 나중 것이 이후. 서버에는 아무것도 바꾸지 않는다
    const compareCommits = useCallback((a, b, note = null) => {
        const [from, to] = a.version <= b.version ? [a, b] : [b, a];
        const targetProjectId = loadedProjectRef.current;
        if (targetProjectId == null) return;

        setCompareState({ from, to, note, changes: null, loading: true });
        apiCall.get('/erd/history/compare', { projectId: targetProjectId, fromId: from.historyId, toId: to.historyId },
            (res) => {
                if (targetProjectId !== loadedProjectRef.current) return;
                setCompareState((cur) => (cur && cur.from.historyId === from.historyId && cur.to.historyId === to.historyId
                    ? { ...cur, changes: res.changes ?? [], fromSnapshot: res.fromSnapshot, toSnapshot: res.toSnapshot, loading: false }
                    : cur));
            },
            (err) => {
                setCompareState(null);
                notify(err?.message || '커밋을 비교하지 못했습니다.');
            },
        );
    }, [notify]);

    // 커밋이 바로 이전 커밋에서 무엇을 바꿨는지 : 머지 커밋은 현재 브랜치 쪽 부모(첫 번째 부모)와 비교한다
    const compareWithParent = useCallback((commit) => {
        const parent = historyGraph.commits.find((c) => c.historyId === commit.parentId);
        if (!parent) {
            notify('첫 커밋이라 비교할 이전 커밋이 없습니다.');
            return;
        }
        compareCommits(parent, commit, commit.mergeParentId ? '(머지 커밋이라 현재 브랜치 쪽 이전 커밋과 비교합니다)' : null);
    }, [historyGraph.commits, compareCommits, notify]);

    // 충돌 해결창에서 정한 대로 다시 합친다 : 모두 풀렸으면 결과를 화면에 올리고 닫는다
    //   resolutions : 충돌 id → 'OURS' / 'THEIRS' (그 쪽 그대로) 또는 테이블 객체 (컬럼을 골라 합치거나 직접 고친 결과)
    const resolveConflicts = useCallback((state, resolutions) => {
        const targetProjectId = loadedProjectRef.current;
        setConflictBusy(true);
        apiCall.post('/erd/merge',
            {
                projectId: targetProjectId, branchId: state.branchId, headCommitId: state.headCommitId,
                sourceCommitId: state.commit.historyId, resolutions,
            },
            (res) => {
                setConflictBusy(false);
                if (targetProjectId !== loadedProjectRef.current) {
                    setConflictState(null);
                    return;
                }
                if (res.conflicts?.length > 0) {   // 고르지 않은 충돌이 남았다 (그 사이 목록이 달라졌을 때)
                    setConflictState({ ...state, conflicts: res.conflicts });
                    notify('아직 풀리지 않은 충돌이 있습니다.');
                    return;
                }
                setConflictState(null);
                if (blockedByStandard(res)) return;
                applyMergeResult(res, state.label);
            },
            (err) => {
                setConflictBusy(false);
                notify(err?.message || '머지하지 못했습니다.');
            },
        );
    }, [applyMergeResult, notify, blockedByStandard]);

    const save = useCallback((memoText) => {
        const targetProjectId = loadedProjectRef.current;
        if (targetProjectId == null) return;

        const problem = validateGraph(nodesRef.current);
        if (problem) {
            notify(problem);
            return;
        }

        const signatureAtSave = graphSignature(nodesRef.current, edgesRef.current, dialectRef.current);
        setSaving(true);
        apiCall.post('/erd',
            {
                ...toPayload({
                    projectId: targetProjectId,
                    branchId: erdMetaRef.current.branchId,
                    headCommitId: erdMetaRef.current.headCommitId,
                    dialect: dialectRef.current,
                    nodes: nodesRef.current,
                    edges: edgesRef.current,
                }),
                memo: memoText || null,
                mergeParentId: pendingMergeRef.current?.commitId ?? null,   // 머지 결과를 저장하는 경우 합쳐 들어온 쪽 커밋
            },
            (res) => {
                setSaving(false);
                setErdMeta({ erdId: res.erdId, branchId: res.branchId, branchNm: res.branchNm, mainYn: res.mainYn, headCommitId: res.headCommitId });
                setSavedSig(signatureAtSave);   // 저장하는 동안 더 고친 내용은 계속 "저장 안 됨" 으로 남는다
                restoredFromRef.current = null;
                setPendingMerge(null);
                setPosCompare(null);
                notify('저장하였습니다.', 'success');
                if (historyOpenRef.current) loadHistory();   // 열려 있는 이력 목록에 방금 저장한 버전을 보여 준다
            },
            (err) => {
                setSaving(false);
                if (isStdError(err)) setStdBlock({ message: err.message });
                else notify(err?.message || '저장에 실패하였습니다.');
            },
        );
    }, [notify, loadHistory]);

    // PDF 범위 선택지 : 전체 + 주제 영역마다 (그 안의 테이블 수 포함)
    const exportScopeOptions = useMemo(() => {
        if (!exportOpen) return [{ value: 'ALL', label: '전체' }];
        const subjects = nodes.filter((n) => n.type === 'subject');
        const tables = nodes.filter((n) => n.type === 'table');
        return [
            { value: 'ALL', label: '전체' },
            ...subjects.map((subject) => ({
                value: subject.id,
                label: `${subject.data.name || '(이름 없음)'} (테이블 ${tables.filter((t) => subjectIdOf(t, subjects) === subject.id).length}개)`,
            })),
        ];
    }, [nodes, exportOpen]);

    // ERD 를 PDF 로 내보낸다 : 지금 화면의 내용(저장하지 않은 변경 포함)을 그대로 그린다
    const exportPdf = useCallback(async () => {
        if (exportingRef.current) return;

        // 범위 : 전체, 또는 주제 영역 하나(그 안의 테이블과 그 테이블끼리의 관계만)
        const allNodes = nodesRef.current;
        const subjectNodes = allNodes.filter((n) => n.type === 'subject');
        const scopeSubject = exportScope === 'ALL' ? null : subjectNodes.find((n) => n.id === exportScope) ?? null;

        let scopeNodes = allNodes;
        let scopeEdges = edgesRef.current;
        if (scopeSubject) {
            const inside = allNodes.filter((n) => n.type === 'table' && subjectIdOf(n, subjectNodes) === scopeSubject.id);
            if (inside.length === 0) {
                notify('이 주제 영역에는 테이블이 없습니다.');
                return;
            }
            const ids = new Set([scopeSubject.id, ...inside.map((n) => n.id)]);
            scopeNodes = [scopeSubject, ...inside];
            scopeEdges = edgesRef.current.filter((e) => ids.has(e.source) && ids.has(e.target));
        }

        const tableNodes = scopeNodes.filter((n) => n.type === 'table');
        if (tableNodes.length === 0) {
            notify('내보낼 테이블이 없습니다.');
            return;
        }

        exportingRef.current = true;
        setExporting(true);
        try {
            const project = storeProject.getSelectedProject();
            const projectNm = project?.projectNm ?? '프로젝트';
            const now = new Date();
            const counts = scopeSubject
                ? [`주제 영역 ${scopeSubject.data.name || '(이름 없음)'}`, `테이블 ${tableNodes.length}개`, `관계 ${scopeEdges.length}개`]
                : [
                    `테이블 ${tableNodes.length}개`,
                    `관계 ${edgesRef.current.length}개`,
                    `주제 영역 ${subjectNodes.length}개`,
                ];

            await exportErdPdf({
                nodes: scopeNodes,
                edges: scopeEdges,
                paper: exportPaper,
                fileName: `ERD_${projectNm}${scopeSubject ? `_${scopeSubject.data.name || '주제영역'}` : ''}_${erdMetaRef.current.branchNm ?? 'main'}_${stamp(now)}.pdf`.replace(/[\\/:*?"<>|\s]+/g, '_'),
                meta: {
                    title: `ERD · ${projectNm}`,
                    subtitle: `${erdMetaRef.current.branchNm ? `브랜치 ${erdMetaRef.current.branchNm} · ` : ''}${counts.join(' · ')}`,
                    right: [
                        `출력 ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
                        dirtyRef.current ? '※ 저장되지 않은 변경 포함' : '',
                    ].filter(Boolean),
                },
            });
            setExportOpen(false);
            notify('PDF 로 내보냈습니다.', 'success');
        } catch (err) {
            notify(err?.message || 'PDF 를 만들지 못했습니다.');
        } finally {
            exportingRef.current = false;
            setExporting(false);
        }
    }, [exportPaper, exportScope, notify]);

    // 저장 버튼 / Ctrl+S : 입력 내용을 먼저 확인하고, 문제가 없을 때만 "저장하시겠습니까?" 를 묻는다
    //   (캔버스에서는 브라우저 기본 confirm 대신 화면 안의 확인창을 쓴다 : 닫은 뒤 휠 확대/축소가 잠시 먹통이 되는 일이 있어서)
    const requestSave = useCallback(() => {
        if (loadedProjectRef.current == null) return;
        const problem = validateGraph(nodesRef.current);
        if (problem) {
            notify(problem);
            return;
        }
        if (posCompareRef.current) {
            notify("양쪽이 다르게 옮긴 테이블 / 주제 영역이 있습니다. 이름표의 '이 쪽 적용' 으로 정하거나 상단에서 닫은 뒤 저장해 주세요.");
            return;
        }
        // main 에는 표준 외 컬럼을 저장할 수 없다 (첫 저장은 main 이 만들어진다). 브랜치는 저장할 수 있다
        const meta = erdMetaRef.current;
        if (!meta.erdId || meta.mainYn === 'Y') {
            const violations = collectViolations(nodesRef.current, stdRef.current);
            if (violations.length > 0) {
                setStdBlock({ message: violationMessage(violations, '저장') });
                return;
            }
        }
        setMemo(pendingMergeRef.current ? `'${pendingMergeRef.current.label}' 머지` : (restoredFromRef.current ? `v${restoredFromRef.current} 복원` : ''));
        setConfirmOpen(true);
    }, [notify]);

    const confirmSave = useCallback(() => {
        setConfirmOpen(false);
        save(memo.trim());
    }, [save, memo]);

    // 저장하지 않은 채 새로고침/탭 닫기를 하려 하면 브라우저가 한 번 물어본다
    useEffect(() => {
        if (!dirty) return;
        const onBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [dirty]);

    // ───────── 단축키 ─────────
    useEffect(() => {
        function onKeyDown(e) {
            // 저장 확인창이 열려 있으면 Esc 로 닫는 것 외에는 아무 단축키도 쓰지 않는다 (Enter 는 포커스된 버튼이 처리)
            if (confirmOpenRef.current) {
                if (e.key === 'Escape') {
                    e.preventDefault();
                    setConfirmOpen(false);
                    setAsk(null);
                    setConflictState(null);
                    setCompareState(null);
                    setStdPicker(null);
                    if (!exportingRef.current) setExportOpen(false);
                }
                return;
            }

            // Ctrl+S : 저장 (입력창 안에서도 동작)
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                if (!dirtyRef.current) return;
                if (!storeMenu.hasAuth(erdMetaRef.current.erdId ? ['U'] : ['C'])) {
                    notify('권한이 없습니다.');
                    return;
                }
                requestSave();
                return;
            }

            // 입력창 안에서는 브라우저 기본 동작(글자 삭제, 복사/붙여넣기, 텍스트 실행취소)을 그대로 둔다
            const tag = e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;

            const mod = e.ctrlKey || e.metaKey;
            const key = e.key.toLowerCase();

            if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
            else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
            else if (mod && key === 'a') { e.preventDefault(); setNodes((nds) => nds.map((n) => (n.selected ? n : { ...n, selected: true }))); }
            else if (mod && key === 'c') { copySelected(); }
            else if (mod && key === 'v') { e.preventDefault(); paste(); }
            else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSelected(); }
        }

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [undo, redo, copySelected, paste, deleteSelected, requestSave, notify]);

    // 표준 외 컬럼 : 브랜치에는 저장할 수 있지만 main 에는 저장 · 머지할 수 없다
    const stdViolations = useMemo(() => collectViolations(nodes, std), [nodes, std]);
    const onMainTarget = !erdMeta.erdId || erdMeta.mainYn === 'Y';

    // 컬럼 선택창의 대상 (그 사이 지워졌으면 창을 띄우지 않는다)
    const pickerNode = stdPicker ? nodes.find((n) => n.id === stdPicker.nodeId) : null;
    const pickerColumn = pickerNode?.data.columns.find((c) => c.id === stdPicker.colId) ?? null;

    const linkDragEdgeId = linkDrag?.edgeId ?? null;
    const erdActions = useMemo(() => ({
        updateTable, updateColumn, addColumn, removeColumn, typeListId: TYPE_LIST_ID, std, openStdPicker,
        startRelationDrag, linkDragEdgeId,
        updateSubject, removeSubject, beginEdit,
    }), [updateTable, updateColumn, addColumn, removeColumn, std, openStdPicker, startRelationDrag, linkDragEdgeId, updateSubject, removeSubject, beginEdit]);

    // 관계선 하나만 선택했을 때 오른쪽 위에 속성 패널을 보여 준다
    const selectedEdges = edges.filter((e) => e.selected);
    const relation = selectedEdges.length === 1 ? selectedEdges[0] : null;
    const relParent = relation && nodes.find((n) => n.id === relation.source);
    const relChild = relation && nodes.find((n) => n.id === relation.target);
    const relFkNames = relation && relChild
        ? relation.data.columnMap
            .map((m) => relChild.data.columns.find((col) => col.id === m.childColumnId)?.physicalName)
            .filter(Boolean)
        : [];

    return (
        <ErdContext.Provider value={erdActions}>
            <div className="erd-page" ref={wrapRef}>
                {/* 타입 자동완성 목록 (타겟 DB 에 맞춰 바뀐다) */}
                <datalist id={TYPE_LIST_ID}>
                    {DIALECTS[dialect].types.map((type) => <option key={type} value={type} />)}
                </datalist>

                <ReactFlow
                    className="erd-canvas-main"
                    nodes={displayNodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onNodesChange={onNodesChange}
                    onEdgesChange={onEdgesChange}
                    onConnect={onConnect}
                    onNodeDragStart={onNodeDragStart}
                    onNodeDrag={onNodeDrag}
                    onNodeDragStop={onNodeDragStop}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
                    connectionMode={ConnectionMode.Loose}
                    connectionLineType={ConnectionLineType.SmoothStep}
                    snapToGrid={snap}
                    snapGrid={[GRID_SIZE, GRID_SIZE]}
                    deleteKeyCode={null}
                    zoomOnDoubleClick={false}
                    minZoom={0.1}
                    maxZoom={2}
                >
                    <Background variant={BackgroundVariant.Lines} gap={GRID_SIZE} color="#ebebe4" />
                    <Controls showInteractive={false} />
                    <MiniMap
                        pannable
                        zoomable
                        nodeColor={(n) => (n.type === 'subject' ? `${n.data.color}66` : '#b9d98f')}
                        nodeStrokeWidth={2}
                    />

                    <Panel position="top-left" className="erd-toolbar">
                        {/* 저장 : 저장된 ERD 가 있으면 수정(U), 처음이면 등록(C) 권한이 필요하다 */}
                        <Button
                            className="erd-btn erd-btn-save"
                            validate={erdMeta.erdId ? ['U'] : ['C']}
                            disabled={!dirty || saving}
                            title="Ctrl+S"
                            onClick={requestSave}
                        >{saving ? '저장 중…' : '💾 저장'}</Button>
                        <Button className="erd-btn" disabled={loading || saving} onClick={reload}>↻ 다시 불러오기</Button>
                        <Button
                            className={"erd-btn" + (historyOpen ? " on" : "")}
                            disabled={!erdMeta.erdId}
                            title={erdMeta.erdId ? "저장할 때마다 남은 이전 버전 보기" : "저장하면 이력이 생깁니다"}
                            onClick={toggleHistory}
                        >🕘 저장 이력</Button>
                        <Button
                            className="erd-btn"
                            disabled={loading || projectId == null || !nodes.some((n) => n.type === 'table') || !!posCompare}
                            title={posCompare ? "위치를 정한 뒤에 내보낼 수 있습니다" : "지금 화면의 ERD 를 PDF 로 저장합니다"}
                            onClick={() => setExportOpen(true)}
                        >📄 PDF</Button>
                        {erdMeta.branchNm && <span className="erd-branch-now" title="지금 작업 중인 브랜치">⎇ {erdMeta.branchNm}</span>}
                        {std.enforced && (
                            <span className="erd-std-wrap-bar">
                                <button
                                    type="button" className={"erd-std-badge " + (stdViolations.length > 0 ? "warn" : "ok")}
                                    title={stdViolations.length > 0
                                        ? (onMainTarget ? "main 에는 표준에 맞지 않는 컬럼을 저장할 수 없습니다. 눌러서 목록 보기" : "브랜치에는 저장할 수 있지만 main 에 머지하려면 모두 표준에 맞아야 합니다. 눌러서 목록 보기")
                                        : "모든 컬럼이 표준에 맞습니다"}
                                    onClick={() => stdViolations.length > 0 && setStdPanel((v) => !v)}
                                >{stdViolations.length > 0 ? `⚠ 표준 불일치 ${stdViolations.length}` : '✓ 표준 준수'}</button>
                                {stdPanel && stdViolations.length > 0 && (
                                    <div className="erd-std-panel nodrag nopan">
                                        <h4>표준에 맞지 않는 컬럼 {stdViolations.length}개<br />{onMainTarget ? 'main 에는 저장할 수 없습니다.' : '브랜치에는 저장할 수 있지만, main 에 머지하려면 모두 표준에 맞아야 합니다.'}</h4>
                                        {stdViolations.map((v, i) => (
                                            <button key={`${v.nodeId}:${i}`} type="button" onClick={() => fitView({ nodes: [{ id: v.nodeId }], padding: 0.6, duration: 300 })} title={violationReason(v)}>{v.tableNm}.{v.columnNm} <em>{violationReason(v)}</em></button>
                                        ))}
                                    </div>
                                )}
                            </span>
                        )}
                        {dirty && <span className="erd-dirty">{pendingMerge ? `● 저장되지 않은 머지 (${pendingMerge.label})` : '● 저장되지 않은 변경'}</span>}
                        <span className="erd-sep" />
                        {/* 테이블 추가 : 누르면 화면 가운데에 추가하고, 캔버스로 끌어다 놓으면 놓은 자리에 추가한다 */}
                        <div
                            className="erd-btn erd-add-table"
                            role="button"
                            tabIndex={0}
                            draggable
                            title="누르면 화면 가운데에 추가됩니다. 캔버스로 끌어다 놓으면 놓은 자리에 추가됩니다."
                            onClick={addTableAtCenter}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    addTableAtCenter();
                                }
                            }}
                            onDragStart={(e) => {
                                e.dataTransfer.setData(DRAG_MIME, 'table');
                                e.dataTransfer.effectAllowed = 'move';
                            }}
                        >＋ 테이블 추가</div>
                        <Button className="erd-btn" onClick={addSubject} title="관련 테이블을 묶는 배경색 박스">▭ 주제 영역 추가</Button>
                        <Button className="erd-btn" onClick={runAutoLayout} title="테이블을 관계 방향으로 자동 정렬 (Ctrl+Z 로 되돌리기)">⇄ 자동 정렬</Button>
                        <span className="erd-sep" />
                        <label className="erd-check">
                            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> 눈금에 맞춤
                        </label>
                        <label className="erd-check">
                            DB
                            <select className="erd-select" value={dialect} onChange={(e) => setDialect(e.target.value)}>
                                {Object.entries(DIALECTS).map(([key, d]) => <option key={key} value={key}>{d.label}</option>)}
                            </select>
                        </label>

                        {/* 머지 때 양쪽이 다르게 바꾼 테이블 위치 / 주제 영역 : 각 이름표에서 하나씩 정하거나, 여기서 한꺼번에 정한다 */}
                        {posCompare && (
                            <div className="erd-cmp-bar">
                                <span className="erd-cmp-bar-msg">
                                    위치가 다른 {[
                                        posCompare.items.some((i) => i.kind === 'table') && `테이블 ${posCompare.items.filter((i) => i.kind === 'table').length}개`,
                                        posCompare.items.some((i) => i.kind === 'subject') && `주제 영역 ${posCompare.items.filter((i) => i.kind === 'subject').length}개`,
                                    ].filter(Boolean).join(' · ')}
                                </span>
                                <Button className="erd-btn erd-cmp-all" style={{ '--c': CMP_COLORS.ours }} onClick={() => applyPositions('ours')}>모두 '{posCompare.oursName}' 쪽</Button>
                                <Button className="erd-btn erd-cmp-all" style={{ '--c': CMP_COLORS.theirs }} onClick={() => applyPositions('theirs')}>모두 '{posCompare.theirsName}' 쪽</Button>
                                <Button className="erd-btn" title="지금 위치를 그대로 쓰고 비교를 끝냅니다" onClick={() => setPosCompare(null)}>닫기</Button>
                            </div>
                        )}
                    </Panel>

                    {relation && relParent && relChild && (
                        <Panel position="top-right" className="erd-rel-panel">
                            <div className="erd-rel-title">
                                관계 속성
                                <span>{relParent.data.physicalName || '(이름 없음)'} → {relChild.data.physicalName || '(이름 없음)'}</span>
                            </div>

                            <div className="erd-rel-row">
                                <label>카디널리티</label>
                                <Select
                                    value={relation.data.cardinality}
                                    options={CARDINALITIES}
                                    onChange={(e) => updateRelationProps(relation.id, { cardinality: e.target.value }, 'cardinality')}
                                />
                            </div>

                            <div className="erd-rel-row">
                                <label>관계 종류</label>
                                <div className="erd-seg">
                                    <button
                                        type="button"
                                        className={!relation.data.identifying ? "on" : ""}
                                        onClick={() => updateRelationProps(relation.id, { identifying: false }, 'identifying')}
                                    >비식별 (점선)</button>
                                    <button
                                        type="button"
                                        className={relation.data.identifying ? "on" : ""}
                                        disabled={relation.data.cardinality === 'N:M' || relation.source === relation.target}
                                        title={relation.source === relation.target ? "자기 자신과의 관계는 식별 관계로 만들 수 없습니다" : undefined}
                                        onClick={() => updateRelationProps(relation.id, { identifying: true }, 'identifying')}
                                    >식별 (실선)</button>
                                </div>
                            </div>

                            <label className="erd-rel-check">
                                <input
                                    type="checkbox"
                                    checked={relation.data.parentOptional}
                                    disabled={relation.data.identifying || relation.data.cardinality === 'N:M'}
                                    onChange={(e) => updateRelationProps(relation.id, { parentOptional: e.target.checked }, 'parentOptional')}
                                />
                                부모 선택 (FK 가 NULL 허용)
                            </label>

                            <div className="erd-rel-fk">
                                <label>자식에 만들어진 FK 컬럼</label>
                                {relation.data.cardinality === 'N:M' ? (
                                    <p>N:M 관계는 FK 컬럼이 만들어지지 않습니다. DDL 을 만들 때 연결 테이블로 풀어 줍니다.</p>
                                ) : relFkNames.length > 0 ? (
                                    <ul>{relFkNames.map((name) => <li key={name}>{name}</li>)}</ul>
                                ) : (
                                    <p>부모 테이블에 PK 컬럼이 없어서 FK 가 만들어지지 않았습니다.</p>
                                )}
                            </div>

                            <Button className="erd-btn erd-rel-del" onClick={deleteSelected}>관계 삭제 (FK 컬럼도 함께 삭제)</Button>
                        </Panel>
                    )}

                    {notice && (
                        <Panel position="top-center" className={"erd-notice " + notice.type}>{notice.message}</Panel>
                    )}
                </ReactFlow>

                {/* 저장 확인 */}
                {confirmOpen && (
                    <div className="erd-confirm-backdrop" onClick={() => setConfirmOpen(false)}>
                        <div className="erd-confirm" onClick={(e) => e.stopPropagation()}>
                            <p>저장하시겠습니까?</p>
                            {!onMainTarget && stdViolations.length > 0 && (
                                <p className="erd-std-note">표준에 맞지 않는 컬럼 {stdViolations.length}개가 있습니다. 이 브랜치에는 저장할 수 있지만 main 에는 머지할 수 없습니다.</p>
                            )}
                            <input
                                className="erd-in erd-memo"
                                value={memo}
                                maxLength={200}
                                placeholder="변경 내용 메모 (선택)"
                                autoFocus
                                onChange={(e) => setMemo(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) confirmSave();   // 한글 조합 중의 Enter 는 제외
                                }}
                            />
                            <div>
                                <Button className="erd-btn erd-btn-save" onClick={confirmSave}>저장</Button>
                                <Button className="erd-btn" onClick={() => setConfirmOpen(false)}>취소</Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 컬럼 선택 : 표준에서 고르거나 직접 입력 */}
                {pickerColumn && (
                    <StdColumnModal
                        key={`${stdPicker.nodeId}:${stdPicker.colId}`}
                        std={std} tableName={pickerNode.data.physicalName} column={pickerColumn} typeListId={TYPE_LIST_ID}
                        onPickTerm={(term) => { applyTerm(stdPicker.nodeId, stdPicker.colId, term); setStdPicker(null); }}
                        onApply={(patch) => { updateColumn(stdPicker.nodeId, stdPicker.colId, patch, 'manual'); setStdPicker(null); }}
                        onClose={() => setStdPicker(null)}
                    />
                )}

                {/* 표준 때문에 저장 / 머지가 막힌 경우 */}
                {stdBlock && (
                    <div className="erd-confirm-backdrop" onClick={() => setStdBlock(null)}>
                        <div className="erd-confirm erd-std-block" onClick={(e) => e.stopPropagation()}>
                            <p className="erd-std-block-title">⚠ 표준 검사에 걸렸습니다</p>
                            <pre>{stdBlock.message}</pre>
                            <div><Button className="erd-btn erd-btn-save" onClick={() => setStdBlock(null)}>확인</Button></div>
                        </div>
                    </div>
                )}

                {/* PDF 내보내기 */}
                {exportOpen && (
                    <div className="erd-confirm-backdrop" onClick={() => !exporting && setExportOpen(false)}>
                        <div className="erd-confirm" onClick={(e) => e.stopPropagation()}>
                            <p>ERD 를 PDF 로 내보냅니다</p>
                            <div className="erd-export-row">
                                <label>범위</label>
                                <Select
                                    value={exportScopeOptions.some((o) => o.value === exportScope) ? exportScope : 'ALL'}
                                    options={exportScopeOptions}
                                    disabled={exporting}
                                    onChange={(e) => setExportScope(e.target.value)}
                                />
                            </div>
                            <div className="erd-export-row">
                                <label>용지</label>
                                <Select
                                    value={exportPaper}
                                    options={PAPER_OPTIONS.map((paper) => ({ value: paper, label: paper }))}
                                    disabled={exporting}
                                    onChange={(e) => setExportPaper(e.target.value)}
                                />
                            </div>
                            <p className="erd-export-note">
                                {exportScope === 'ALL' ? '지금 화면의 ERD 전체를' : '고른 주제 영역 안의 테이블과 관계만'} 한 장에 담습니다. 테이블이 많으면 큰 용지(A3 / A2)를 고르고, 확대해서 보세요.
                                {dirty ? ' 저장하지 않은 변경 내용도 그대로 들어갑니다.' : ''}
                            </p>
                            <div>
                                <Button className="erd-btn erd-btn-save" disabled={exporting} onClick={exportPdf}>{exporting ? '만드는 중…' : '내보내기'}</Button>
                                <Button className="erd-btn" disabled={exporting} onClick={() => setExportOpen(false)}>취소</Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 확인창 (저장하지 않은 변경이 사라지는 동작 / 브랜치 삭제) */}
                {ask && (
                    <div className="erd-confirm-backdrop" onClick={() => setAsk(null)}>
                        <div className="erd-confirm" onClick={(e) => e.stopPropagation()}>
                            <p className="erd-confirm-msg">{ask.message}</p>
                            <div>
                                <Button
                                    className="erd-btn erd-btn-save"
                                    onClick={() => {
                                        const action = ask.onOk;
                                        setAsk(null);
                                        action();
                                    }}
                                >확인</Button>
                                <Button className="erd-btn" onClick={() => setAsk(null)}>취소</Button>
                            </div>
                        </div>
                    </div>
                )}

                {/* 머지 충돌 해결 : 충돌 항목마다 내 것 / 상대 것을 골라 합친다 */}
                {conflictState && (
                    <ErdConflictModal
                        conflicts={conflictState.conflicts}
                        oursName={erdMeta.branchNm}
                        theirsName={conflictState.label}
                        busy={conflictBusy}
                        onConfirm={(resolutions) => resolveConflicts(conflictState, resolutions)}
                        onCancel={() => setConflictState(null)}
                    />
                )}

                {/* 두 커밋 비교 : 달라진 테이블 / 관계 / 주제 영역을 이전 · 이후로 나란히 보여 준다 */}
                {compareState && (
                    <ErdCompareModal
                        from={compareState.from}
                        to={compareState.to}
                        note={compareState.note}
                        changes={compareState.changes}
                        fromSnapshot={compareState.fromSnapshot}
                        toSnapshot={compareState.toSnapshot}
                        loading={compareState.loading}
                        onClose={() => setCompareState(null)}
                    />
                )}

                {/* 저장 이력 : 브랜치 + 커밋 그래프. 커밋 버전을 불러오면 화면에만 올라오고, 저장해야 기록된다 */}
                {historyOpen && (
                    <ErdHistoryPanel
                        branches={historyGraph.branches}
                        commits={historyGraph.commits}
                        loading={historyLoading}
                        busy={!!restoringId || branchBusy || loading}
                        currentBranchId={erdMeta.branchId}
                        currentHeadId={erdMeta.headCommitId}
                        onClose={() => setHistoryOpen(false)}
                        onSwitchBranch={switchBranch}
                        onDeleteBranch={deleteBranch}
                        onRestore={restoreHistory}
                        onCreateBranch={createBranch}
                        onMerge={mergeCommit}
                        onCompare={compareCommits}
                        onCompareParent={compareWithParent}
                    />
                )}

                {/* 프로젝트를 고르지 않았거나 불러오는 중에는 캔버스를 가린다 */}
                {(projectId == null || loading) && (
                    <div className="erd-overlay">
                        {projectId == null
                            ? '화면 위쪽에서 프로젝트를 선택하면 해당 프로젝트의 ERD 를 불러옵니다.'
                            : 'ERD 를 불러오는 중입니다…'}
                    </div>
                )}

                {/* 관계선을 끄는 동안 : 고정된 쪽 끝에서 마우스(또는 붙을 연결점)까지 이어 주는 미리보기 선 */}
                {linkDrag && (
                    <svg className="erd-linkdrag">
                        <line
                            x1={linkDrag.fixed.x - linkDrag.origin.left}
                            y1={linkDrag.fixed.y - linkDrag.origin.top}
                            x2={linkDrag.point.x - linkDrag.origin.left}
                            y2={linkDrag.point.y - linkDrag.origin.top}
                        />
                        <circle
                            className={linkDrag.snapped ? "snapped" : ""}
                            cx={linkDrag.point.x - linkDrag.origin.left}
                            cy={linkDrag.point.y - linkDrag.origin.top}
                            r={linkDrag.snapped ? 9 : 6}
                        />
                    </svg>
                )}
            </div>
        </ErdContext.Provider>
    );
}

export default function ErdEditor() {
    return (
        <ReactFlowProvider>
            <ErdCanvas />
        </ReactFlowProvider>
    );
}
