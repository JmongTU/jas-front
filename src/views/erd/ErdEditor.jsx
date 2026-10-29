import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Panel,
    applyNodeChanges, useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "@/css/erd.css";
import { v4 as uuidv4 } from "uuid";
import { Button } from "@/components/InputForm.jsx"
import TableNode from "@/components/erd/TableNode.jsx";
import { ErdContext } from "@/components/erd/ErdContext.jsx";
import { DIALECTS, GRID_SIZE, createColumn, createTableNode } from "@/js/erdConst.js";

// nodeTypes 는 컴포넌트 밖에 고정 (안에서 만들면 렌더마다 노드가 새로 그려진다)
const nodeTypes = { table: TableNode };

const HISTORY_LIMIT = 100;     // Undo 최대 단계
const EDIT_MERGE_MS = 1000;    // 같은 칸을 이 시간 안에 계속 고치면 Undo 한 단계로 합친다
const DRAG_MIME = 'application/erd-table';
const TYPE_LIST_ID = 'erd-type-list';

function ErdCanvas() {
    const { screenToFlowPosition, fitView } = useReactFlow();
    const wrapRef = useRef(null);

    const [nodes, setNodes] = useState([]);
    const [dialect, setDialect] = useState('postgresql');
    const [snap, setSnap] = useState(true);
    const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 });

    // 이벤트 핸들러가 항상 최신 값을 읽도록 ref 로 들고 있는다
    const nodesRef = useRef(nodes);
    nodesRef.current = nodes;
    const dialectRef = useRef(dialect);
    dialectRef.current = dialect;
    const snapRef = useRef(snap);
    snapRef.current = snap;

    const pastRef = useRef([]);        // Undo 용 이전 상태들 (노드 배열은 수정하지 않고 새로 만들므로 참조만 저장)
    const futureRef = useRef([]);      // Redo 용
    const lastEditRef = useRef({ key: null, at: 0 });
    const dragStartRef = useRef(null);
    const clipboardRef = useRef([]);
    const pasteCountRef = useRef(0);
    const tableNoRef = useRef(0);

    // ───────── Undo / Redo ─────────
    const syncHistorySize = useCallback(() => {
        setHistorySize({ undo: pastRef.current.length, redo: futureRef.current.length });
    }, []);

    const pushHistory = useCallback((snapshot = nodesRef.current) => {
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

    const undo = useCallback(() => {
        const prev = pastRef.current.pop();
        if (!prev) return;
        futureRef.current.push(nodesRef.current);
        lastEditRef.current = { key: null, at: 0 };
        setNodes(prev);
        syncHistorySize();
    }, [syncHistorySize]);

    const redo = useCallback(() => {
        const next = futureRef.current.pop();
        if (!next) return;
        pastRef.current.push(nodesRef.current);
        lastEditRef.current = { key: null, at: 0 };
        setNodes(next);
        syncHistorySize();
    }, [syncHistorySize]);

    // ───────── 테이블 / 컬럼 편집 ─────────
    const updateTable = useCallback((nodeId, patch, field) => {
        commitEdit(`${nodeId}:${field}`);
        setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)));
    }, [commitEdit]);

    const updateColumn = useCallback((nodeId, colId, patch, field) => {
        commitEdit(`${nodeId}:${colId}:${field}`);
        setNodes((nds) => nds.map((n) => {
            if (n.id !== nodeId) return n;
            const columns = n.data.columns.map((col) => {
                if (col.id !== colId) return col;
                const next = { ...col, ...patch };
                if (next.pk) next.nn = true;   // PK 는 항상 NOT NULL
                return next;
            });
            return { ...n, data: { ...n.data, columns } };
        }));
    }, [commitEdit]);

    const addColumn = useCallback((nodeId) => {
        pushHistory();
        const column = createColumn({ type: DIALECTS[dialectRef.current].defaultTextType });
        setNodes((nds) => nds.map((n) => (
            n.id === nodeId ? { ...n, data: { ...n.data, columns: [...n.data.columns, column] } } : n
        )));
    }, [pushHistory]);

    const removeColumn = useCallback((nodeId, colId) => {
        pushHistory();
        setNodes((nds) => nds.map((n) => (
            n.id === nodeId ? { ...n, data: { ...n.data, columns: n.data.columns.filter((c) => c.id !== colId) } } : n
        )));
    }, [pushHistory]);

    // ───────── 테이블 추가 / 삭제 / 복사 / 붙여넣기 ─────────
    const snapPosition = (position) => (snapRef.current
        ? { x: Math.round(position.x / GRID_SIZE) * GRID_SIZE, y: Math.round(position.y / GRID_SIZE) * GRID_SIZE }
        : position);

    const addTable = useCallback((position) => {
        pushHistory();
        tableNoRef.current += 1;
        const node = createTableNode(snapPosition(position), tableNoRef.current, dialectRef.current);
        setNodes((nds) => [...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), node]);
    }, [pushHistory]);

    // 버튼으로 추가 : 화면 가운데 근처에 조금씩 비켜서 쌓는다
    const addTableAtCenter = useCallback(() => {
        const rect = wrapRef.current.getBoundingClientRect();
        const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 3 });
        const shift = (tableNoRef.current % 8) * GRID_SIZE * 1.5;
        addTable({ x: center.x - 350 + shift, y: center.y + shift });
    }, [addTable, screenToFlowPosition]);

    const deleteSelected = useCallback(() => {
        if (!nodesRef.current.some((n) => n.selected)) return;
        pushHistory();
        setNodes((nds) => nds.filter((n) => !n.selected));
    }, [pushHistory]);

    const copySelected = useCallback(() => {
        const selected = nodesRef.current.filter((n) => n.selected);
        if (selected.length === 0) return;
        clipboardRef.current = structuredClone(selected.map(({ position, data }) => ({ position, data })));
        pasteCountRef.current = 0;
    }, []);

    const paste = useCallback(() => {
        if (clipboardRef.current.length === 0) return;
        pushHistory();
        pasteCountRef.current += 1;
        const offset = GRID_SIZE * 2 * pasteCountRef.current;

        const copies = clipboardRef.current.map(({ position, data }) => ({
            id: uuidv4(),
            type: 'table',
            position: { x: position.x + offset, y: position.y + offset },
            selected: true,
            data: {
                ...structuredClone(data),
                physicalName: `${data.physicalName}_COPY`,
                columns: data.columns.map((col) => ({ ...col, id: uuidv4() })),
            },
        }));
        setNodes((nds) => [...nds.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies]);
    }, [pushHistory]);

    // ───────── React Flow 이벤트 ─────────
    const onNodesChange = useCallback((changes) => {
        setNodes((nds) => applyNodeChanges(changes, nds));
    }, []);

    // 끌기 : 시작 전 상태를 기억했다가, 실제로 움직였을 때만 Undo 단계로 저장
    const onNodeDragStart = useCallback(() => {
        dragStartRef.current = nodesRef.current;
    }, []);

    const onNodeDragStop = useCallback((_event, _node, draggedNodes) => {
        const start = dragStartRef.current;
        dragStartRef.current = null;
        if (!start) return;
        const moved = draggedNodes.some((dn) => {
            const before = start.find((s) => s.id === dn.id);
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
            else if (mod && key === 'c') { copySelected(); }
            else if (mod && key === 'v') { e.preventDefault(); paste(); }
            else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSelected(); }
        }

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [undo, redo, copySelected, paste, deleteSelected]);

    const erdActions = useMemo(() => ({
        updateTable, updateColumn, addColumn, removeColumn, typeListId: TYPE_LIST_ID,
    }), [updateTable, updateColumn, addColumn, removeColumn]);

    const hasSelection = nodes.some((n) => n.selected);

    return (
        <ErdContext.Provider value={erdActions}>
            <div className="erd-page" ref={wrapRef}>
                {/* 타입 자동완성 목록 (타겟 DB 에 맞춰 바뀐다) */}
                <datalist id={TYPE_LIST_ID}>
                    {DIALECTS[dialect].types.map((type) => <option key={type} value={type} />)}
                </datalist>

                <ReactFlow
                    nodes={nodes}
                    nodeTypes={nodeTypes}
                    onNodesChange={onNodesChange}
                    onNodeDragStart={onNodeDragStart}
                    onNodeDragStop={onNodeDragStop}
                    onDragOver={onDragOver}
                    onDrop={onDrop}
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
                        <Button className="erd-btn" disabled={!hasSelection} onClick={copySelected}>복사</Button>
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

                    <Panel position="bottom-center" className="erd-hint">
                        빈 곳 드래그: 화면 이동 · 휠: 확대/축소 · Shift+드래그: 영역 선택 · Ctrl+클릭: 다중 선택 ·
                        Ctrl+C/V: 복사·붙여넣기 · Delete: 삭제 · Ctrl+Z / Ctrl+Y: 실행취소·다시실행
                    </Panel>
                </ReactFlow>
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
