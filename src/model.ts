export type ID = string; // nanoid

export interface Library {
  version: 1;
  folders: { id: ID; name: string; parentId: ID | null; order: number }[];
  tags: { id: ID; name: string; color: string }[];
  songs: SongSummary[];
  updatedAt: string;
}

export interface SongSummary {
  id: ID;
  title: string;
  artist?: string;
  folderId: ID | null;
  tagIds: ID[];
  pageCount: number;
  thumbPath?: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  favorite?: boolean;
}

export interface SongMeta extends SongSummary {
  source: { kind: "images"; files: string[] } | { kind: "pdf"; file: string };
  // 页面列表：图片=每张一页；PDF=每个 PDF 页一页。记录宽高比用于预先布局
  pages: {
    index: number;
    file?: string;
    pdfPage?: number;
    aspect: number; /* height/width */
  }[];
  scroll: {
    speed: number /* 像素/秒，按"页面宽度=1000px"归一化 */;
    startDelaySec: number;
  };
  readingLine: number; // 阅读线位置，占视口高度比例 0~1，默认 0.3
  viewMode: "scroll" | "page";
  jumpRules: JumpRule[];
  notes?: string;
}

// 谱面上的位置：第几页 + 该页内纵向比例（0=页顶，1=页底）
export interface ScorePos {
  page: number;
  y: number;
}

export interface JumpRule {
  id: ID;
  label: string; // 如 "反复1"、"D.S."、"To Coda"
  kind: "repeat" | "ds" | "dc" | "coda" | "custom";
  from: ScorePos; // 触发点（例如反复结束记号 :|| 所在位置）
  to: ScorePos; // 目标点（例如反复开始记号 ||: 所在位置）
  times: number; // 每轮演奏中触发几次，默认 1（反复一次）
  trigger: "auto" | "manual" | "inherit"; // inherit=跟随全局开关
  activateAfter?: ID; // 仅当某条规则已触发过后才生效（用于 To Coda）
  enabled: boolean;
}

export interface Annotations {
  version: 1;
  strokes: {
    id: ID;
    page: number;
    color: string;
    width: number; // width 按页宽归一化
    tool: "pen" | "highlighter";
    points: [number, number][]; // x,y 都按页宽/页高归一化到 0~1
  }[];
}
