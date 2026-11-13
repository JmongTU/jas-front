import { jsPDF } from "jspdf";
import { getSmoothStepPath, Position } from "@xyflow/react";

/**
 * ERD → PDF 내보내기
 *   커밋 비교 화면처럼 이름 / 논리명 / 컬럼(PK · 이름 · 타입)만 담은 간단한 카드로 ERD 를 그려서 PDF 한 장에 넣는다.
 *   화면을 찍는 것이 아니라 데이터로 SVG 를 직접 만들기 때문에, 편집기 화면의 상태(확대 · 가려짐 · 측정)와 상관없이 늘 같은 결과가 나온다.
 *   글자까지 이미지로 들어가므로 PDF 에 한글 글꼴을 넣을 필요가 없다 (머리글도 같은 이유로 그림으로 만들어 붙인다).
 */

// 편집기의 테이블(폭 700)보다 간단한 카드(폭 230)가 훨씬 작아서, 저장된 위치 / 주제 영역 크기를 같은 비율로 줄인다 (커밋 비교 화면과 같은 값)
const KX = 0.42;
const KY = 0.72;
const CARD_W = 230;
const HEAD_H = 30;            // 카드 머리(이름)
const HEAD_LOGICAL_H = 44;    // 논리명이 있으면 한 줄 더
const ROW_H = 20;
const CARD_FOOT = 6;
const SUBJECT_HEAD_H = 28;
const PADDING = 40;
const MAX_SIDE_PX = 9000;     // 이미지 한 변의 최대 픽셀 (브라우저 캔버스 한계를 넘지 않도록)
const MAX_AREA_PX = 90_000_000;
const PAPERS = { A4: [210, 297], A3: [297, 420], A2: [420, 594] };   // 세로 기준 (mm)
const FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

export const PAPER_OPTIONS = Object.keys(PAPERS);

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 글자 폭을 어림해서 넘치면 …로 줄인다 (한글 / 전각은 글자 크기만큼, 영문 · 숫자는 0.58배)
function fit(text, maxPx, fontPx) {
    const chars = [...String(text ?? '')];
    let width = 0;
    for (let i = 0; i < chars.length; i += 1) {
        width += chars[i].charCodeAt(0) > 0x2e80 ? fontPx : fontPx * 0.58;
        if (width > maxPx) return `${chars.slice(0, Math.max(0, i - 1)).join('')}…`;
    }
    return chars.join('');
}

function rgba(hex, alpha) {
    const v = (hex || '#8cc152').replace('#', '');
    return `rgba(${parseInt(v.slice(0, 2), 16)}, ${parseInt(v.slice(2, 4), 16)}, ${parseInt(v.slice(4, 6), 16)}, ${alpha})`;
}

// 카드(테이블) 크기
function cardSize(table) {
    const head = table.data.logicalName ? HEAD_LOGICAL_H : HEAD_H;
    return { w: CARD_W, h: head + Math.max(table.data.columns.length, 1) * ROW_H + CARD_FOOT };
}

function subjectSize(subject) {
    return { w: (subject.width ?? subject.measured?.width ?? 800) * KX, h: (subject.height ?? subject.measured?.height ?? 440) * KY };
}

// ───────── SVG 만들기 ─────────
function buildSvg(nodes, edges) {
    const tables = nodes.filter((n) => n.type === 'table').map((n) => ({
        node: n, x: n.position.x * KX, y: n.position.y * KY, ...cardSize(n),
    }));
    const subjects = nodes.filter((n) => n.type === 'subject').map((n) => ({
        node: n, x: n.position.x * KX, y: n.position.y * KY, ...subjectSize(n),
    }));
    const byId = new Map(tables.map((t) => [t.node.id, t]));

    // 그려지는 전체 범위
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    [...tables, ...subjects].forEach((box) => {
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.w);
        maxY = Math.max(maxY, box.y + box.h);
    });
    if (!Number.isFinite(minX)) throw new Error('내보낼 ERD 가 없습니다.');

    const edgeSvg = [];
    const labelSvg = [];
    edges.forEach((edge) => {
        const s = byId.get(edge.source);
        const t = byId.get(edge.target);
        if (!s || !t) return;

        const dash = edge.data?.identifying ? '' : ' stroke-dasharray="6 4"';
        let path;
        let labelX;
        let labelY;

        if (s === t) {
            // 자기 참조 관계 : 오른쪽으로 나가서 아래로 돌아 왼쪽으로 들어온다
            const cy = s.y + s.h / 2;
            const bottom = s.y + s.h + 16;
            path = `M ${s.x + s.w} ${cy} L ${s.x + s.w + 24} ${cy} L ${s.x + s.w + 24} ${bottom} L ${s.x - 24} ${bottom} L ${s.x - 24} ${cy} L ${s.x} ${cy}`;
            labelX = s.x + s.w / 2;
            labelY = bottom;
        } else {
            const sRight = (edge.sourceHandle ?? 'r') === 'r';
            const tRight = (edge.targetHandle ?? 'l') === 'r';
            [path, labelX, labelY] = getSmoothStepPath({
                sourceX: s.x + (sRight ? s.w : 0),
                sourceY: s.y + s.h / 2,
                sourcePosition: sRight ? Position.Right : Position.Left,
                targetX: t.x + (tRight ? t.w : 0),
                targetY: t.y + t.h / 2,
                targetPosition: tRight ? Position.Right : Position.Left,
                borderRadius: 8,
                offset: 24,
            });
        }
        edgeSvg.push(`<path d="${path}" fill="none" stroke="#6f7367" stroke-width="1.6"${dash}/>`);

        const label = edge.data?.cardinality ?? '';
        if (label) {
            labelSvg.push(
                `<rect x="${labelX - 16}" y="${labelY - 8}" width="32" height="16" rx="4" fill="#ffffff"/>`
                + `<text x="${labelX}" y="${labelY + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#6f7367">${esc(label)}</text>`,
            );
        }
    });

    const subjectSvg = subjects.map(({ node, x, y, w, h }) => {
        const color = node.data.color;
        return `<g>`
            + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${rgba(color, 0.13)}" stroke="${rgba(color, 0.9)}" stroke-width="2"/>`
            + `<path d="M ${x} ${y + SUBJECT_HEAD_H} V ${y + 14} Q ${x} ${y} ${x + 14} ${y} H ${x + w - 14} Q ${x + w} ${y} ${x + w} ${y + 14} V ${y + SUBJECT_HEAD_H} Z" fill="${rgba(color, 0.38)}"/>`
            + `<text x="${x + 14}" y="${y + 19}" font-size="13" font-weight="700" fill="#2b2d26">${esc(fit(node.data.name || '(이름 없음)', w - 28, 13))}</text>`
            + `</g>`;
    });

    const cardSvg = tables.map(({ node, x, y, w, h }, index) => {
        const { physicalName, logicalName, columns } = node.data;
        const headH = logicalName ? HEAD_LOGICAL_H : HEAD_H;
        const clip = `clip${index}`;

        const rows = columns.map((col, i) => {
            const ry = y + headH + i * ROW_H;
            const flag = col.pk ? 'PK' : col.fk ? 'FK' : '';
            const type = `${col.type ?? ''}${col.length ? `(${col.length})` : ''}`;
            return (flag ? `<text x="${x + 8}" y="${ry + 14}" font-size="9" font-weight="700" fill="#5e8a2a">${flag}</text>` : '')
                + `<text x="${x + 28}" y="${ry + 14}" font-size="11" fill="#2b2d26">${esc(fit(col.physicalName, w - 28 - 76, 11))}</text>`
                + `<text x="${x + w - 8}" y="${ry + 14}" font-size="10" text-anchor="end" fill="#8a8e80">${esc(fit(type, 70, 10))}</text>`;
        }).join('');

        return `<g>`
            + `<defs><clipPath id="${clip}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/></clipPath></defs>`
            + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="#ffffff" stroke="#c9ccc2" stroke-width="1.5"/>`
            + `<g clip-path="url(#${clip})"><rect x="${x}" y="${y}" width="${w}" height="${headH}" fill="#f1f3ea"/></g>`
            + `<text x="${x + 8}" y="${y + 19}" font-size="12" font-weight="700" fill="#2b2d26">${esc(fit(physicalName || '(이름 없음)', w - 16, 12))}</text>`
            + (logicalName ? `<text x="${x + 8}" y="${y + 36}" font-size="11" fill="#8a8e80">${esc(fit(logicalName, w - 16, 11))}</text>` : '')
            + `<line x1="${x}" y1="${y + headH}" x2="${x + w}" y2="${y + headH}" stroke="#e3e5da"/>`
            + (columns.length === 0 ? `<text x="${x + 8}" y="${y + headH + 14}" font-size="10" fill="#8a8e80">컬럼 없음</text>` : rows)
            + `</g>`;
    });

    const width = Math.ceil(maxX - minX + PADDING * 2);
    const height = Math.ceil(maxY - minY + PADDING * 2);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX - PADDING} ${minY - PADDING} ${width} ${height}" font-family='${FONT}'>`
        + `<rect x="${minX - PADDING}" y="${minY - PADDING}" width="${width}" height="${height}" fill="#ffffff"/>`
        + subjectSvg.join('') + edgeSvg.join('') + cardSvg.join('') + labelSvg.join('')
        + `</svg>`;

    return { svg, width, height };
}

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('ERD 이미지를 만들지 못했습니다.'));
        image.src = src;
    });
}

// SVG 를 PNG 로 : 글자가 선명하도록 크게 그린다
async function rasterize({ svg, width, height }) {
    let ratio = Math.min(2.5, MAX_SIDE_PX / Math.max(width, height));
    ratio = Math.min(ratio, Math.sqrt(MAX_AREA_PX / (width * height)));

    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), ratio };
}

// 머리글 : 왼쪽에 제목 / 부제, 오른쪽에 출력 정보. 글자는 캔버스에 그려서 이미지로 만든다
function makeHeader({ title, subtitle, right }) {
    const width = 2000;
    const height = 120;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#2b2d26';
    ctx.font = `700 44px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(title, 0, 52);

    ctx.fillStyle = '#6f7367';
    ctx.font = `400 28px ${FONT}`;
    ctx.fillText(subtitle, 0, 100);

    ctx.textAlign = 'right';
    right.forEach((line, index) => ctx.fillText(line, width, 52 + index * 42));

    ctx.strokeStyle = '#c9ccc2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, height - 1);
    ctx.lineTo(width, height - 1);
    ctx.stroke();

    return { dataUrl: canvas.toDataURL('image/png'), width, height };
}

const pad2 = (n) => String(n).padStart(2, '0');
export function stamp(date = new Date()) {
    return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}_${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}

/**
 * @param nodes     편집기 노드 중 내보낼 것 (테이블 'table' + 주제 영역 'subject')
 * @param edges     편집기 관계선 중 내보낼 것
 * @param meta      { title, subtitle, right:[문자열...] }
 * @param paper     'A4' | 'A3' | 'A2'
 * @param fileName  저장할 파일 이름 (.pdf 포함)
 */
export async function exportErdPdf({ nodes, edges, meta, paper = 'A3', fileName }) {
    if (!nodes.some((n) => n.type === 'table')) {
        throw new Error('내보낼 ERD 가 없습니다.');
    }

    // 1) 간단한 카드로 ERD 를 그린다
    const drawing = buildSvg(nodes, edges);
    const { dataUrl, ratio } = await rasterize(drawing);
    const { width, height } = drawing;

    // 2) 용지 : ERD 가로 / 세로 비율에 맞춰 방향을 고른다
    const [shortSide, longSide] = PAPERS[paper] ?? PAPERS.A3;
    const landscape = width >= height;
    const pageW = landscape ? longSide : shortSide;
    const pageH = landscape ? shortSide : longSide;
    const margin = 8;

    const pdf = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: [shortSide, longSide], compress: true });

    // 3) 머리글(맨 위) + ERD(남은 영역에 비율을 지켜 가운데 맞춤)
    const header = makeHeader(meta);
    const contentW = pageW - margin * 2;
    const headerH = (contentW * header.height) / header.width;
    pdf.addImage(header.dataUrl, 'PNG', margin, margin, contentW, headerH, undefined, 'FAST');

    const areaTop = margin + headerH + 4;
    const areaW = contentW;
    const areaH = pageH - areaTop - margin;
    const scale = Math.min(areaW / width, areaH / height);
    const drawW = width * scale;
    const drawH = height * scale;
    pdf.addImage(dataUrl, 'PNG', margin + (areaW - drawW) / 2, areaTop, drawW, drawH, undefined, 'FAST');

    pdf.save(fileName);
    return { width, height, pixelRatio: ratio };
}
