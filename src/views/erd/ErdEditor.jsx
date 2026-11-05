import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Panel,
    ConnectionMode, ConnectionLineType, applyNodeChanges, applyEdgeChanges, useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@/css/erd.css";
import { v4 as uuidv4 } from "uuid";
import { Button, Select } from "@/components/InputForm.jsx"
import TableNode from "@/components/erd/TableNode.jsx";
import RelationEdge from "@/components/erd/RelationEdge.jsx";
import { ErdContext } from "@/components/erd/ErdContext.jsx";
import { DIALECTS, GRID_SIZE, createColumn, createTableNode } from "@/js/erdConst.js";
import {
    CARDINALITIES, createRelation, updateRelation, reconnectRelation, removeFkColumns, propagateParentType, columnRelationUse,
} from "@/js/erdRelation.js";

// nodeTypes / edgeTypes 는 컴포넌트 밖에 고정 (안에서 만들면 렌더마다 새로 그려진다)
const nodeTypes = { table: TableNode };
const edgeTypes = { relation: RelationEdge };

const HISTORY_LIMIT = 100;     // Undo 최대 단계
const EDIT_MERGE_MS = 1000;    // 같은 칸을 이 시간 안에 계속 고치면 Undo 한 단계로 합친다
const NOTICE_MS = 4000;
const DRAG_START_PX = 6;       // 이만큼 움직여야 클릭이 아니라 끌기로 본다
const HANDLE_SNAP_PX = 28;     // 관계선 끝을 놓을 때 이 거리 안의 연결점에 붙는다
const DRAG_MIME = 'application/erd-table';
const TYPE_LIST_ID = 'erd-type-list';

function ErdCanvas() {
    const { screenToFlowPosition, fitView } = useReactFlow();
    const wrapRef = useRef(null);

    const [nodes, setNodes] = useState([]);
    const [edges, setEdges] = useState([]);
    const [dialect, setDialect] = useState('postgresql');
    const [snap, setSnap] = useState(true);
    const [notice, setNotice] = useState('');
    const [linkDrag, setLinkDrag] = useState(null);   // 관계선을 끌고 있는 중 : { edgeId, origin, fixed, point, snapped }
    const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 });

    // 이벤트 핸들러가 항상 최신 값을 읽도록 ref 로 들고 있는다
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;
    const edgesRef = useRef(edges);
    edgesRef.current = edges;
    const dialectRef = useRef(dialect);
    dialectRef.current = dialect;
    const snapRef = useRef(snap);
    snapRef.current = snap;

    const pastRef = useRef([]);        // Undo 용 이전 상태들 ({ nodes, edges } — 배열은 수정하지 않고 새로 만들므로 참조만 저장)
    const futureRef = useRef([]);      // Redo 용
    const lastEditRef = useRef({ key: null, at: 0 });
    const dragStartRef = useRef(null);
    const clipboardRef = useRef({ nodes: [], edges: [] });
    const pasteCountRef = useRef(0);
    const tableNoRef = useRef(0);
    const noticeTimerRef = useRef(null);

    const currentGraph = () => ({ nodes: nodesRef.current, edges: edgesRef.current });

    // 화면 위쪽에 잠깐 보이는 안내 메시지
    const notify = useCallback((message) => {
        setNotice(message);
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = setTimeout(() => setNotice(''), NOTICE_MS);
    }, []);
    useEffect(() => () => clearTimeout(noticeTimerRef.current), []);

    // ───────── Undo / Redo ─────────
    const syncHistorySize = useCallback(() => {
        setHistorySize({ undo: pastRef.current.length, redo: futureRef.current.length });
    }, []);

    const pushHistory = useCallback((snapshot = currentGraph()) => {
        pastRef.current.push(snapshot);
        if (pastRef.current.length > HISTORY_LIMIT) pastRef.current.shift();
        futureRef.current = [];
        lastEditRef.current = { key: null, at: 0 };
        syncHistorySize();
    }, [syncHistorySize]);

    // 입력창에서 글자를 칠 때마다 Undo 단계가 쌓이지 않도록 같은 칸의 연속 수정은 합친다
    const commitEdit = useCallback((key) => {
        const now = Date.now();
        const last = lastEditRef.current;
        if (last.key !== key || now - last.at > EDIT_MERGE_MS) {
            pushHistory();
        }
        lastEditRef.current = { key, at: now };
    }, [pushHistory]);

    const restore = useCallback((graph) => {
        lastEditRef.current = { key: null, at: 0 };
        setNodes(graph.nodes);
        setEdges(graph.edges);
        syncHistorySize();
    }, [syncHistorySize]);

    const undo = useCallback(() => {
        const prev = pastRef.current.pop();
        if (!prev) return;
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

    // 복사 : 선택한 테이블과, 선택한 테이블끼리 이어진 관계
    const copySelected = useCallback(() => {
        const selected = nodesRef.current.filter((n) => n.selected);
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
    const onNodeDragStart = useCallback(() => {
        dragStartRef.current = currentGraph();
    }, []);

    const onNodeDragStop = useCallback((_event, _node, draggedNodes) => {
        const start = dragStartRef.current;
        dragStartRef.current = null;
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

    // ───────── 단축키 ─────────
    useEffect(() => {
        function onKeyDown(e) {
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
    }, [undo, redo, copySelected, paste, deleteSelected]);

    const linkDragEdgeId = linkDrag?.edgeId ?? null;
    const erdActions = useMemo(() => ({
        updateTable, updateColumn, addColumn, removeColumn, typeListId: TYPE_LIST_ID,
        startRelationDrag, linkDragEdgeId,
    }), [updateTable, updateColumn, addColumn, removeColumn, startRelationDrag, linkDragEdgeId]);

    const hasNodeSelection = nodes.some((n) => n.selected);
    const hasSelection = hasNodeSelection || edges.some((e) => e.selected);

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
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onNodesChange={onNodesChange}
                    onEdgesChange={onEdgesChange}
                    onConnect={onConnect}
                    onNodeDragStart={onNodeDragStart}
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
                    <MiniMap pannable zoomable nodeColor="#b9d98f" nodeStrokeWidth={2} />

                    <Panel position="top-left" className="erd-toolbar">
                        <div
                            className="erd-palette"
                            draggable
                            title="캔버스로 끌어다 놓으면 테이블이 만들어집니다"
                            onDragStart={(e) => {
                                e.dataTransfer.setData(DRAG_MIME, 'table');
                                e.dataTransfer.effectAllowed = 'move';
                            }}
                        >▦ 테이블 (끌어서 놓기)</div>
                        <Button className="erd-btn" onClick={addTableAtCenter}>＋ 테이블 추가</Button>
                        <span className="erd-sep" />
                        <Button className="erd-btn" disabled={historySize.undo === 0} onClick={undo}>↶ 실행취소</Button>
                        <Button className="erd-btn" disabled={historySize.redo === 0} onClick={redo}>↷ 다시실행</Button>
                        <span className="erd-sep" />
                        <Button className="erd-btn" disabled={!hasNodeSelection} onClick={copySelected}>복사</Button>
                        <Button className="erd-btn" onClick={paste}>붙여넣기</Button>
                        <Button className="erd-btn" disabled={!hasSelection} onClick={deleteSelected}>삭제</Button>
                        <span className="erd-sep" />
                        <Button className="erd-btn" onClick={() => fitView({ padding: 0.2, duration: 200 })}>전체 보기</Button>
                        <label className="erd-check">
                            <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> 눈금에 맞춤
                        </label>
                        <label className="erd-check">
                            DB
                            <select className="erd-select" value={dialect} onChange={(e) => setDialect(e.target.value)}>
                                {Object.entries(DIALECTS).map(([key, d]) => <option key={key} value={key}>{d.label}</option>)}
                            </select>
                        </label>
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
                        <Panel position="top-center" className="erd-notice">{notice}</Panel>
                    )}

                    <Panel position="bottom-center" className="erd-hint">
                        관계선: 테이블 양옆의 점에서 다른 테이블로 드래그 (시작한 쪽이 부모) · 관계선을 잡고 끌면 가까운 쪽 끝이 따라옴 ·
                        빈 곳 드래그: 화면 이동 · 휠: 확대/축소 ·
                        Shift+드래그: 영역 선택 · Ctrl+A: 전체 선택 · Ctrl+C/V: 복사·붙여넣기 · Delete: 삭제 · Ctrl+Z / Ctrl+Y: 실행취소·다시실행
                    </Panel>
                </ReactFlow>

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
