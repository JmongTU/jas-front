import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ReactFlow, ReactFlowProvider, Handle, Position, BaseEdge, EdgeLabelRenderer, ConnectionMode, getSmoothStepPath, getViewportForBounds,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { fromServer } from "@/js/erd/mapper.js";
import { markView, DIFF_COLORS } from "@/js/erd/diff.js";

// 편집기의 테이블(폭 700)보다 비교용 카드(폭 230)가 훨씬 작아서, 저장된 위치 / 주제 영역 크기를 같은 비율로 줄여 빈 공간이 크지 않게 한다
//   (두 ERD 에 똑같이 적용하므로 위치가 달라졌는지는 그대로 보인다)
const KX = 0.42;
const KY = 0.72;
const NODE_W = 230;      // 비교용 테이블 카드의 폭 (실제 편집기 테이블보다 훨씬 작게 그린다)
const HEAD_H = 46;
const ROW_H = 20;
const STATE_LABEL = { ADD: '추가', MODIFY: '수정', MOVE: '이동', DELETE: '삭제' };

// ───────── 읽기 전용 노드 / 관계선 (편집기 컴포넌트는 입력창 · 편집 동작이 들어 있어 쓰지 않는다) ─────────
const DiffTableNode = memo(function DiffTableNode({ data }) {
    const color = DIFF_COLORS[data.diff];

    return (
        <div className={"erd-dt" + (data.diff ? " has-diff" : "")} style={color ? { '--dc': color } : undefined}>
            <Handle type="source" position={Position.Left} id="l" className="erd-dt-handle" isConnectable={false} />
            <Handle type="source" position={Position.Right} id="r" className="erd-dt-handle" isConnectable={false} />

            <div className="erd-dt-head">
                <div className="nm">
                    <b title={data.physicalName}>{data.physicalName || '(이름 없음)'}</b>
                    {data.diff && <em className="erd-dt-badge">{STATE_LABEL[data.diff]}</em>}
                </div>
                {data.logicalName && <div className="lg">{data.logicalName}</div>}
            </div>

            {data.columns.map((col) => (
                <div key={col.id} className={"erd-dt-col " + (data.marks.get(col.id) ?? '')}>
                    <span className="k">{col.pk ? 'PK' : col.fk ? 'FK' : ''}</span>
                    <span className="n" title={col.physicalName}>{col.physicalName}</span>
                    <span className="t">{col.type}{col.length ? `(${col.length})` : ''}</span>
                </div>
            ))}
            {data.columns.length === 0 && <div className="erd-dt-col none">컬럼 없음</div>}
        </div>
    );
});

function hexToRgba(hex, alpha) {
    const v = (hex || '#8cc152').replace('#', '');
    return `rgba(${parseInt(v.slice(0, 2), 16)}, ${parseInt(v.slice(2, 4), 16)}, ${parseInt(v.slice(4, 6), 16)}, ${alpha})`;
}

const DiffSubjectNode = memo(function DiffSubjectNode({ data }) {
    const color = DIFF_COLORS[data.diff];

    return (
        <div
            className={"erd-ds" + (data.diff ? " has-diff" : "")}
            style={{ background: hexToRgba(data.color, 0.13), borderColor: hexToRgba(data.color, 0.9), ...(color ? { '--dc': color } : {}) }}
        >
            <div className="erd-ds-head" style={{ background: hexToRgba(data.color, 0.38) }}>
                <b>{data.name || '(이름 없음)'}</b>
                {data.diff && <em className="erd-dt-badge">{STATE_LABEL[data.diff]}</em>}
            </div>
        </div>
    );
});

function DiffEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }) {
    const [path, labelX, labelY] = getSmoothStepPath({
        sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 8, offset: 30,
    });
    const color = DIFF_COLORS[data.diff] ?? '#8a8e80';

    return (
        <>
            <BaseEdge
                id={id}
                path={path}
                style={{ stroke: color, strokeWidth: data.diff ? 2.6 : 1.5, strokeDasharray: data.identifying ? undefined : '6 4' }}
            />
            <EdgeLabelRenderer>
                <div className="erd-dt-edge-label" style={{ color, transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}>
                    {data.cardinality}
                </div>
            </EdgeLabelRenderer>
        </>
    );
}

// nodeTypes / edgeTypes 는 컴포넌트 밖에 고정 (안에서 만들면 렌더마다 새로 그려진다)
const nodeTypes = { dtable: DiffTableNode, dsubject: DiffSubjectNode };
const edgeTypes = { dedge: DiffEdge };

// 서버 스냅샷 → 비교용 노드 / 관계선. side : 'from'(이전) / 'to'(이후). 달라진 항목에는 변경 종류와 컬럼 표시를 붙인다
function buildGraph(snapshot, changes, side) {
    const byId = new Map(changes.map((c) => [c.id, c]));
    const graph = fromServer(snapshot);

    const nodes = graph.nodes.map((n) => {
        const change = byId.get(n.id);
        const own = change ? (side === 'from' ? change.fromView : change.toView) : null;
        const other = change ? (side === 'from' ? change.toView : change.fromView) : null;
        const marks = new Map(((markView(own, other, side)?.items) ?? []).filter((i) => i.mark).map((i) => [i.key, i.mark]));

        const common = {
            ...n,
            position: { x: n.position.x * KX, y: n.position.y * KY },
            draggable: false, selectable: false, connectable: false, focusable: false,
        };
        if (n.type === 'subject') {
            return { ...common, type: 'dsubject', width: (n.width ?? 800) * KX, height: (n.height ?? 440) * KY, data: { ...n.data, diff: change?.state ?? null } };
        }
        return { ...common, type: 'dtable', data: { ...n.data, diff: change?.state ?? null, marks } };
    });

    const edges = graph.edges.map((e) => ({
        ...e,
        type: 'dedge',
        selectable: false,
        focusable: false,
        data: { ...e.data, diff: byId.get(e.id)?.state ?? null },
    }));

    return { nodes, edges };
}

function sizeOf(node) {
    return node.type === 'dsubject'
        ? { w: node.width ?? 800, h: node.height ?? 440 }
        : { w: NODE_W, h: HEAD_H + Math.max(node.data.columns.length, 1) * ROW_H + 10 };
}

/**
 * 두 커밋의 ERD 를 나란히 보여 준다 (읽기 전용)
 *   - 왼쪽 = 이전(from), 오른쪽 = 이후(to). 한쪽을 확대 / 이동하면 다른 쪽도 같이 움직인다
 *   - 달라진 테이블 / 관계 / 주제 영역은 변경 종류의 색으로 표시하고, 바뀐 컬럼은 줄에 색을 입힌다
 *   - focus = { id, n } 이 바뀌면 그 항목으로 이동한다
 */
export default function ErdDiffCanvas({ fromSnapshot, toSnapshot, changes, fromLabel, toLabel, focus }) {
    const from = useMemo(() => buildGraph(fromSnapshot, changes, 'from'), [fromSnapshot, changes]);
    const to = useMemo(() => buildGraph(toSnapshot, changes, 'to'), [toSnapshot, changes]);

    const instances = useRef({ from: null, to: null });
    const boxes = useRef({ from: null, to: null });
    const [ready, setReady] = useState(0);

    // 두 ERD 를 모두 담는 범위에 맞춰 두 화면을 같은 확대 / 위치로 맞춘다
    const fitAll = useCallback(() => {
        const all = [...from.nodes, ...to.nodes];
        if (all.length === 0) return;

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        all.forEach((n) => {
            const { w, h } = sizeOf(n);
            minX = Math.min(minX, n.position.x);
            minY = Math.min(minY, n.position.y);
            maxX = Math.max(maxX, n.position.x + w);
            maxY = Math.max(maxY, n.position.y + h);
        });

        ['from', 'to'].forEach((side) => {
            const instance = instances.current[side];
            const box = boxes.current[side];
            if (!instance || !box || box.clientWidth === 0) return;
            instance.setViewport(getViewportForBounds(
                { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
                box.clientWidth, box.clientHeight, 0.05, 1.2, 0.08,
            ));
        });
    }, [from.nodes, to.nodes]);

    useEffect(() => {
        if (ready >= 2) fitAll();
    }, [ready, fitAll]);

    // 목록에서 고른 항목으로 이동 : 각 ERD 에서 그 항목이 있는 자리로 (한쪽에 없으면 다른 쪽 자리로)
    useEffect(() => {
        if (!focus || ready < 2) return;

        const find = (graph) => graph.nodes.find((n) => n.id === focus.id);
        ['from', 'to'].forEach((side) => {
            const node = find(side === 'from' ? from : to) ?? find(side === 'from' ? to : from);
            const instance = instances.current[side];
            if (!node || !instance) return;
            const { w, h } = sizeOf(node);
            instance.setCenter(node.position.x + w / 2, node.position.y + h / 2, { zoom: Math.max(instance.getZoom(), 0.7), duration: 250 });
        });
    }, [focus, ready, from, to]);

    const init = (side) => (instance) => {
        instances.current[side] = instance;
        setReady((n) => n + 1);
    };

    // 사람이 끌거나 확대한 경우(event 가 있다)에만 반대편을 따라오게 한다 (코드로 옮긴 것까지 전파하면 서로 되풀이한다)
    const sync = (other) => (event, viewport) => {
        if (event) instances.current[other]?.setViewport(viewport);
    };

    const pane = (side, graph, label) => (
        <div className="erd-diff-pane">
            <div className="erd-diff-title">{label}</div>
            <div className="erd-diff-box" ref={(el) => { boxes.current[side] = el; }}>
                <ReactFlowProvider>
                <ReactFlow
                    id={`diff-${side}`}
                    nodes={graph.nodes}
                    edges={graph.edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    connectionMode={ConnectionMode.Loose}
                    nodesDraggable={false}
                    nodesConnectable={false}
                    elementsSelectable={false}
                    edgesFocusable={false}
                    nodesFocusable={false}
                    zoomOnDoubleClick={false}
                    minZoom={0.05}
                    maxZoom={2}
                    onInit={init(side)}
                    onMove={sync(side === 'from' ? 'to' : 'from')}
                />
                </ReactFlowProvider>
            </div>
        </div>
    );

    return (
        <div className="erd-diff">
            <div className="erd-diff-legend">
                {['ADD', 'MODIFY', 'DELETE', 'MOVE'].map((state) => (
                    <span key={state}><i style={{ background: DIFF_COLORS[state] }} />{STATE_LABEL[state]}</span>
                ))}
                <button type="button" className="erd-diff-fit" onClick={fitAll}>전체 맞춤</button>
            </div>
            <div className="erd-diff-cols">
                {pane('from', from, fromLabel)}
                {pane('to', to, toLabel)}
            </div>
        </div>
    );
}
