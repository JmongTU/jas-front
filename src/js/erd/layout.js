import dagre from "@dagrejs/dagre";
import { GRID_SIZE } from "@/js/erd/const.js";

/**
 * 주제 영역 소속 판단 + 자동 정렬 (순수 함수 — 화면 상태를 건드리지 않고 새 nodes / edges 를 돌려준다)
 *
 *   - 테이블이 어느 주제 영역에 속하는지는 따로 저장하지 않고 위치로 판단한다 :
 *     테이블의 가운데가 박스 안에 있으면 그 주제 영역 소속 (겹치면 더 작은 박스)
 *   - 자동 정렬 : 주제 영역마다 그 안의 테이블을 관계 방향(부모 → 자식, 왼쪽 → 오른쪽)으로 정렬하고
 *     박스를 테이블에 맞게 늘이거나 줄인 뒤, 박스들을 겹치지 않게 늘어놓는다. 주제 영역이 없는 테이블은 맨 뒤에 따로 정렬한다
 */

const DEFAULT_TABLE_SIZE = { width: 700, height: 160 };   // 아직 크기가 측정되지 않았을 때
const RANK_GAP = 140;          // 관계 단계(부모 → 자식) 사이 간격
const NODE_GAP = 60;           // 같은 단계의 테이블 사이 간격
const SUBJECT_PADDING = 40;    // 주제 영역 안쪽 여백
const SUBJECT_HEAD = 48;       // 주제 영역 제목 줄 높이
const SUBJECT_MIN = { width: 360, height: 220 };
const GROUP_GAP = 100;         // 주제 영역 사이 간격
const ROW_MAX_WIDTH = 4200;    // 이 폭을 넘으면 다음 줄로 내려서 늘어놓는다

const snap = (value) => Math.round(value / GRID_SIZE) * GRID_SIZE;

export function sizeOf(node) {
    return {
        width: node.width ?? node.measured?.width ?? DEFAULT_TABLE_SIZE.width,
        height: node.height ?? node.measured?.height ?? DEFAULT_TABLE_SIZE.height,
    };
}

// 테이블이 속한 주제 영역의 id (없으면 null). 가운데가 박스 안에 있으면 소속이고, 여러 개면 가장 작은 박스
export function subjectIdOf(table, subjects) {
    const { width, height } = sizeOf(table);
    const cx = table.position.x + width / 2;
    const cy = table.position.y + height / 2;

    let best = null;
    let bestArea = Infinity;
    subjects.forEach((subject) => {
        const box = sizeOf(subject);
        const inside = cx >= subject.position.x && cx <= subject.position.x + box.width
            && cy >= subject.position.y && cy <= subject.position.y + box.height;
        if (inside && box.width * box.height < bestArea) {
            best = subject.id;
            bestArea = box.width * box.height;
        }
    });
    return best;
}

// 테이블 묶음 하나를 (0, 0) 에서 시작하도록 정렬한다. 반환 : { positions: Map(id → {x, y}), width, height }
function layoutTables(tables, edges) {
    const ids = new Set(tables.map((t) => t.id));
    const relations = edges.filter((e) => e.source !== e.target && ids.has(e.source) && ids.has(e.target));
    const connectedIds = new Set(relations.flatMap((e) => [e.source, e.target]));

    const positions = new Map();
    let width = 0;
    let height = 0;

    // 관계가 있는 테이블 : dagre 로 부모 → 자식 방향(왼쪽 → 오른쪽)으로 배치
    const connected = tables.filter((t) => connectedIds.has(t.id));
    if (connected.length > 0) {
        const graph = new dagre.graphlib.Graph();
        graph.setGraph({ rankdir: 'LR', ranksep: RANK_GAP, nodesep: NODE_GAP, marginx: 0, marginy: 0 });
        graph.setDefaultEdgeLabel(() => ({}));
        connected.forEach((t) => graph.setNode(t.id, sizeOf(t)));
        relations.forEach((e) => graph.setEdge(e.source, e.target));
        dagre.layout(graph);

        connected.forEach((t) => {
            const laid = graph.node(t.id);
            const size = sizeOf(t);
            const x = laid.x - size.width / 2;
            const y = laid.y - size.height / 2;
            positions.set(t.id, { x, y });
        });

        const minX = Math.min(...[...positions.values()].map((p) => p.x));
        const minY = Math.min(...[...positions.values()].map((p) => p.y));
        connected.forEach((t) => {
            const p = positions.get(t.id);
            positions.set(t.id, { x: p.x - minX, y: p.y - minY });
            const size = sizeOf(t);
            width = Math.max(width, p.x - minX + size.width);
            height = Math.max(height, p.y - minY + size.height);
        });
    }

    // 관계가 없는 테이블 : 관계가 있는 테이블들 아래에 격자로 늘어놓는다
    const isolated = tables.filter((t) => !connectedIds.has(t.id));
    if (isolated.length > 0) {
        const columns = Math.max(1, Math.min(3, Math.ceil(Math.sqrt(isolated.length))));
        const startY = height > 0 ? height + NODE_GAP * 2 : 0;
        let rowY = startY;
        for (let from = 0; from < isolated.length; from += columns) {
            const row = isolated.slice(from, from + columns);
            let x = 0;
            let rowHeight = 0;
            row.forEach((t) => {
                const size = sizeOf(t);
                positions.set(t.id, { x, y: rowY });
                x += size.width + NODE_GAP;
                rowHeight = Math.max(rowHeight, size.height);
                width = Math.max(width, x - NODE_GAP);
            });
            rowY += rowHeight + NODE_GAP;
            height = rowY - NODE_GAP;
        }
    }

    return { positions, width, height };
}

// 관계선이 부모 → 자식 방향으로 자연스럽게 붙도록 연결점(왼쪽/오른쪽)을 정리한다. 좌우로 겹치는 경우는 그대로 둔다
function adjustHandles(edges, nodeById) {
    return edges.map((edge) => {
        const parent = nodeById.get(edge.source);
        const child = nodeById.get(edge.target);
        if (!parent || !child || edge.source === edge.target) return edge;

        const parentSize = sizeOf(parent);
        const childSize = sizeOf(child);
        if (parent.position.x + parentSize.width <= child.position.x) {
            return { ...edge, sourceHandle: 'r', targetHandle: 'l' };
        }
        if (child.position.x + childSize.width <= parent.position.x) {
            return { ...edge, sourceHandle: 'l', targetHandle: 'r' };
        }
        return edge;
    });
}

// 전체 자동 정렬 : { nodes, edges } 를 돌려준다 (nodes 의 순서는 그대로)
export function autoLayout(nodes, edges) {
    const tables = nodes.filter((n) => n.type === 'table');
    const subjects = nodes.filter((n) => n.type === 'subject');

    // 1) 테이블을 주제 영역별로 나눈다 (어느 영역에도 없는 테이블은 따로)
    const membersOf = new Map(subjects.map((s) => [s.id, []]));
    const ungrouped = [];
    tables.forEach((t) => {
        const subjectId = subjectIdOf(t, subjects);
        if (subjectId) membersOf.get(subjectId).push(t);
        else ungrouped.push(t);
    });

    // 2) 묶음마다 정렬해서 크기를 구한다
    const groups = subjects.map((subject) => {
        const members = membersOf.get(subject.id);
        if (members.length === 0) {
            return { subject, members, laid: null, ...sizeOf(subject) };   // 빈 영역은 크기를 그대로 둔다
        }
        const laid = layoutTables(members, edges);
        return {
            subject,
            members,
            laid,
            width: Math.max(SUBJECT_MIN.width, laid.width + SUBJECT_PADDING * 2),
            height: Math.max(SUBJECT_MIN.height, laid.height + SUBJECT_HEAD + SUBJECT_PADDING * 2),
        };
    });
    if (ungrouped.length > 0) {
        const laid = layoutTables(ungrouped, edges);
        groups.push({ subject: null, members: ungrouped, laid, width: laid.width, height: laid.height });
    }

    // 3) 묶음들을 줄을 바꿔 가며 겹치지 않게 늘어놓는다
    const placed = new Map();   // 노드 id → 새 위치 / 크기
    let cursorX = 0;
    let cursorY = 0;
    let rowHeight = 0;
    groups.forEach((group) => {
        if (cursorX > 0 && cursorX + group.width > ROW_MAX_WIDTH) {
            cursorX = 0;
            cursorY += rowHeight + GROUP_GAP;
            rowHeight = 0;
        }

        const originX = cursorX;
        const originY = cursorY;
        const inner = group.subject
            ? { x: originX + SUBJECT_PADDING, y: originY + SUBJECT_HEAD + SUBJECT_PADDING }
            : { x: originX, y: originY };

        if (group.subject) {
            placed.set(group.subject.id, { x: snap(originX), y: snap(originY), width: group.width, height: group.height });
        }
        group.members.forEach((t) => {
            const rel = group.laid.positions.get(t.id);
            placed.set(t.id, { x: snap(inner.x + rel.x), y: snap(inner.y + rel.y) });
        });

        cursorX += group.width + GROUP_GAP;
        rowHeight = Math.max(rowHeight, group.height);
    });

    // 4) 새 위치 / 크기를 반영하고, 연결점을 정리한다
    const nextNodes = nodes.map((n) => {
        const to = placed.get(n.id);
        if (!to) return n;
        const next = { ...n, position: { x: to.x, y: to.y } };
        if (n.type === 'subject') {
            next.width = to.width;
            next.height = to.height;
        }
        return next;
    });
    const nodeById = new Map(nextNodes.map((n) => [n.id, n]));

    return { nodes: nextNodes, edges: adjustHandles(edges, nodeById) };
}
