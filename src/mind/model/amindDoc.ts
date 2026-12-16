export type NodeId = string;

export type ViewportState = {
    scale: number;     // 例如 1
    offsetX: number;   // screen = world*scale + offset
    offsetY: number;
};

export type RootLayoutConfig = {
    direction: 'right';
    hGap: number; // 水平间距
    vGap: number; // 垂直间距
};

export type Root = {
    rootId: NodeId;
    pos: { x: number; y: number };     // 根节点锚点（世界坐标）
    layout: RootLayoutConfig;
    rootKind?: 'main' | 'free';
};

export type TextRun = {
    text: string;
    bold?: boolean;
    color?: string;
    fontSize?: number;
};

export type NodeShapeStyle = {
    fill?: string;
    stroke?: string;
    fillPreset?: 'rough-hachure' | 'rough-cross' | 'rough-dots' | 'solid' | 'none';
    borderPreset?: 'clean' | 'rough-solid' | 'rough-dashed' | 'none';
    strokeWidthPx?: number;
};

export type NodeTextStyleOverrides = {
    fontFamily?: string;
    fontSizePx?: number;
    fontWeight?: number;
    fontStyle?: 'normal' | 'italic';
    color?: string;
    textAlign?: 'left' | 'center' | 'right';
    widthPx?: number;
};

export type NodeStyle = {
    shape?: NodeShapeStyle | null;
    text?: NodeTextStyleOverrides | null;
};

export type NodeSecrecy = {
    level: 'top-secret' | 'confidential' | 'secret';
    durationYears?: number | null;
    markedAt?: string | null;
};

export type SummaryMeta = {
    id: string;
    summaryNodeId: NodeId;
    startIndex: number;
    endIndex: number;
};

export type MindRelationId = string;

export type MindRelationStyle = {
    stroke?: string;
    strokeWidthPx?: number;
    dash?: 'solid' | 'dashed';
    arrow?: 'none' | 'end';
};

export type MindRelation = {
    id: MindRelationId;
    fromNodeId: NodeId;
    toNodeId: NodeId;
    style?: MindRelationStyle | null;
    label?: string | null;
};

export type AmindManifest = {
    title?: string;
    updatedAt?: string | null;
    renderStylePreset?: 'clean' | 'rough';
    colorSchemeKey?: string;
    edgeStyle?: 'polyline' | 'bezier' | 'tapered';
    canvasPattern?: 'none' | 'dots' | 'grid';
    [key: string]: unknown;
};

export type Node = {
    id: NodeId;
    parentId: NodeId | null;
    childrenIds: NodeId[];

    // 内容（第一期先用纯文本，后续再改成 runs）
    text: string; // 或 runs: TextRun[]

    // 视觉属性（第一期可先不用）
    icon?: string | null;

    // 图片引用（第一期可先留空）
    image?: { assetId: string; ext: string; w?: number; h?: number } | null;

    collapsed?: boolean;
    style?: NodeStyle | null;
    secrecy?: NodeSecrecy | null;
    nodeKind?: 'summary';
    summaries?: SummaryMeta[];
};

export type AmindDoc = {
    version: number;
    manifest?: AmindManifest;

    roots: Root[];
    nodesById: Record<NodeId, Node>;
    relations?: MindRelation[];

    view: {
        viewport: ViewportState;
    };
};
