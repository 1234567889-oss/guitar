import { useEffect, useState, type ReactNode } from "react";
import {
  Settings2,
  Search,
  Plus,
  Folder,
  FolderPlus,
  Tags,
  Ellipsis,
  LibraryBig,
  CheckCheck,
  PanelLeft,
  Cloud,
  HardDrive,
  Music2,
  Check,
  Tag,
  Star,
  LayoutGrid,
  List,
} from "lucide-react";
import { Link } from "react-router-dom";
import { nanoid } from "nanoid";
import { Sheet, Thumb } from "./common";
import {
  batch,
  config,
  getSong,
  queue,
  saveLibrary,
  setFavorite,
  stopCacheAll,
  syncIfStale,
  useStore,
  warmSong,
  warn,
} from "./store";
import type { SongMeta, SongSummary } from "./model";
import { matchesQuery } from "./core/pinyin";
import { Settings } from "./Settings";
import Upload from "./Upload";
import css from "./library.module.css";

const FAV = "@fav";
const VIEW_KEY = "tabreader-view";
let lastFolder: string | null = null;

export default function Library() {
  const { lib, recent, status, count, ready, total, cachedCount, prefetch } =
    useStore();
  useEffect(() => {
    syncIfStale(10000);
  }, []);
  const [folder, setFolderState] = useState(() => lastFolder ?? "*"),
    [view, setViewState] = useState<"grid" | "list">(() =>
      localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid",
    ),
    [tag, setTag] = useState(""),
    [q, setQuery] = useState(""),
    [sort, setSort] = useState("recent"),
    [modal, setModal] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [song, setSong] = useState<SongMeta>();
  const setFolder = (id: string) => {
    lastFolder = id;
    setFolderState(id);
  };
  const setView = (next: "grid" | "list") => {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  };
  const favCount = lib.songs.filter((s) => s.favorite).length;
  useEffect(() => {
    if (!ready || lastFolder !== null) return;
    if (config.startInFavorites && favCount > 0) {
      lastFolder = FAV;
      setFolderState(FAV);
    } else if (lib.songs.length > 0) {
      lastFolder = "*";
    }
  }, [ready, favCount, lib.songs.length]);
  const close = () => {
    setModal("");
    setSong(undefined);
  };
  const openedAt = (s: SongSummary) => {
    const local = recent[s.id] || "";
    const base = s.lastOpenedAt || s.createdAt;
    return local > base ? local : base;
  };
  const songs = lib.songs
    .filter(
      (s) =>
        (folder === "*" ||
          (folder === FAV ? !!s.favorite : folder === (s.folderId || ""))) &&
        (!tag || s.tagIds.includes(tag)) &&
        matchesQuery([s.title, s.artist].filter(Boolean).join(" "), q),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title, "zh")
        : sort === "date"
          ? b.createdAt.localeCompare(a.createdAt)
          : openedAt(b).localeCompare(openedAt(a)),
    );
  function change(
    kind: "tags" | "folders",
    id?: string,
    parentId: string | null = null,
  ) {
    const list = lib[kind],
      item = list.find((x) => x.id === id);
    const name = prompt(
      (item ? "重命名（清空名称可删除）" : "新建") +
        (kind === "tags" ? "标签" : parentId ? "子文件夹" : "文件夹"),
      item?.name,
    )?.trim();
    if (name === undefined) return;
    if (
      !name &&
      item &&
      confirm("删除「" + item.name + "」？保留其中曲谱，子文件夹移至上一级。")
    ) {
      const folders = lib.folders
        .filter((f) => f.id !== id)
        .map((f) =>
          f.parentId === id
            ? { ...f, parentId: "parentId" in item ? item.parentId : null }
            : f,
        );
      const tags = lib.tags.filter((t) => t.id !== id);
      const ids = lib.songs
        .filter((s) => s.folderId === item.id || s.tagIds.includes(item.id))
        .map((s) => s.id);
      batch(
        ids,
        (s) => ({
          ...s,
          tagIds: s.tagIds.filter((t) => t !== id),
          folderId: s.folderId === id ? null : s.folderId,
        }),
        { ...lib, folders, tags },
      ).catch(warn);
      if (id === folder) setFolder("*");
      if (id === tag) setTag("");
    } else if (name) {
      const next = item
        ? list.map((x) => (x.id === id ? { ...x, name } : x))
        : [
            ...list,
            {
              id: nanoid(),
              name,
              ...(kind === "tags"
                ? { color: ["#269d91", "#ce8740", "#8286db"][list.length % 3] }
                : { parentId, order: list.length }),
            },
          ];
      saveLibrary({ ...lib, [kind]: next }).catch(warn);
    }
  }
  function filter(id: string) {
    setFolder(id);
    close();
  }
  function folders(parent: string | null = null, level = 0): ReactNode {
    return lib.folders
      .filter((f) => f.parentId === parent)
      .map((f) => (
        <div key={f.id}>
          <div
            className={"row " + css.folderRow}
            style={{ paddingLeft: Math.min(level, 4) * 10 }}
          >
            <button
              className="grow left"
              aria-pressed={folder === f.id}
              onClick={() => filter(f.id)}
            >
              <Folder />
              {f.name}
            </button>
            <button
              className={css.folderAction}
              aria-label="新建子文件夹"
              onClick={() => change("folders", undefined, f.id)}
            >
              <FolderPlus />
            </button>
            <button
              className={css.folderAction}
              aria-label="管理文件夹"
              onClick={() => change("folders", f.id)}
            >
              <Ellipsis />
            </button>
          </div>
          {folders(f.id, level + 1)}
        </div>
      ));
  }
  const side = (
    <>
      <button
        className="wide left"
        aria-pressed={folder === FAV}
        onClick={() => {
          setTag("");
          filter(FAV);
        }}
      >
        <Star className={css.starOn} />
        我的收藏<span className={css.count}>{favCount}</span>
      </button>
      <button
        className="wide left"
        aria-pressed={folder === "*"}
        onClick={() => {
          setTag("");
          filter("*");
        }}
      >
        <LibraryBig />
        全部曲谱<span className={css.count}>{lib.songs.length}</span>
      </button>
      <header>
        <h3>文件夹</h3>
        <button aria-label="新建文件夹" onClick={() => change("folders")}>
          <Plus />
        </button>
      </header>
      <button
        className="wide left"
        aria-pressed={!folder}
        onClick={() => filter("")}
      >
        <Folder />
        未分类
      </button>
      {folders()}
      <header>
        <h3>标签</h3>
        <button aria-label="新建标签" onClick={() => change("tags")}>
          <Plus />
        </button>
      </header>
      {!lib.tags.length && <small>用标签区分指弹、弹唱等曲风</small>}
      {lib.tags.map((t) => (
        <div key={t.id} className={"row " + css.folderRow}>
          <button
            className="grow left"
            aria-pressed={t.id === tag}
            onClick={() => {
              setTag(t.id === tag ? "" : t.id);
              close();
            }}
          >
            <Tag color={t.color} />
            {t.name}
          </button>
          <button
            className={css.folderAction}
            aria-label="管理标签"
            onClick={() => change("tags", t.id)}
          >
            <Ellipsis />
          </button>
        </div>
      ))}
    </>
  );
  const multi = modal === "multi";
  function toggle(id: string) {
    setSelected(
      selected.includes(id)
        ? selected.filter((i) => i !== id)
        : [...selected, id],
    );
  }
  async function apply(edit?: (s: SongSummary) => SongSummary) {
    if (
      !edit &&
      !confirm("确定删除所选的 " + selected.length + " 首曲谱及标注？")
    )
      return;
    try {
      await batch(selected, edit);
      close();
      setSelected([]);
    } catch (e) {
      warn(e);
    }
  }
  const add = (
    <button
      className="primary"
      onClick={() => setModal("add")}
      disabled={!ready}
    >
      <Plus />
      导入曲谱
    </button>
  );
  return (
    <div className={css.home}>
      <div className={css.top}>
        <header>
          <div className={css.brand}>
            <svg viewBox="0 0 44 44">
              <path
                fill="currentColor"
                d="M4 15C3 -2 41 -2 40 15Q39 31 22 43Q6 32 4 15"
              />
              <path
                stroke="var(--surface)"
                strokeWidth="2"
                d="M10 13h24M11 18h22M13 23h18"
              />
              <circle cx="20" cy="18" r="4" fill="#ffc966" />
            </svg>
            弦页<small>TabReader</small>
          </div>
          <div className="row">
            <button
              className={css.syncBtn}
              title={config.demo ? "连接 GitHub 谱库" : "点击立即同步"}
              onClick={() => {
                if (!config.demo && status.length <= 9) void queue.sync();
                else setModal("settings");
              }}
            >
              {config.demo ? (
                <HardDrive />
              ) : (
                <>
                  <span
                    className={
                      css.dot +
                      " " +
                      (status.length > 9
                        ? css.dotErr
                        : total > 0 || status === "正在同步" || status === "连接中"
                          ? css.dotBusy
                          : count > 0
                            ? css.dotBusy
                            : css.dotOk)
                    }
                    aria-hidden="true"
                  />
                  <Cloud />
                </>
              )}
              {total
                ? "同步 " + (total - count) + "/" + total
                : count
                  ? "待同步 " + count
                  : status.length > 9
                    ? "同步异常"
                    : status}
            </button>
            <button
              className={css.iconBtn}
              aria-label="设置"
              onClick={() => setModal("settings")}
            >
              <Settings2 />
            </button>
          </div>
        </header>
      </div>
      {total > 0 && (
        <progress
          className={css.progress}
          aria-label="同步进度"
          max={total}
          value={total - count}
        />
      )}
      {prefetch.running && (
        <div className={css.cachebar}>
          <div className="row">
            <small className="grow">
              离线缓存 {prefetch.done} / {prefetch.total}
              {prefetch.current ? " · " + prefetch.current : ""}
            </small>
            <button onClick={stopCacheAll}>停止</button>
          </div>
          <progress
            className={css.progress}
            aria-label="离线缓存进度"
            max={Math.max(1, prefetch.total)}
            value={prefetch.done}
          />
        </div>
      )}
      <div className={css.layout}>
        <aside>{side}</aside>
        <main>
          <header className={css.headRow}>
            <h1>
              {folder === FAV
                ? "我的收藏"
                : !folder
                  ? "未分类"
                  : lib.folders.find((f) => f.id === folder)?.name ||
                    "我的谱库"}
            </h1>
            {add}
          </header>
          <div className={css.tabs}>
            <button
              aria-pressed={folder === FAV}
              onClick={() => {
                setTag("");
                setFolder(FAV);
              }}
            >
              <Star className={folder === FAV ? css.starOn : ""} />
              我的收藏 ({favCount})
            </button>
            <button
              aria-pressed={folder === "*"}
              onClick={() => {
                setTag("");
                setFolder("*");
              }}
            >
              <LibraryBig />
              全部曲谱 ({lib.songs.length})
            </button>
          </div>
          <div className={"row " + css.toolbar}>
            <button
              className={css.mobile}
              aria-label="分类"
              onClick={() => setModal("filter")}
            >
              <PanelLeft />
            </button>
            <div className={css.search}>
              <Search />
              <input
                type="search"
                placeholder="搜索曲名、歌手或首字母"
                value={q}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              className={css.sortSelect}
              aria-label="排序"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">最近打开</option>
              <option value="name">名称</option>
              <option value="date">创建时间</option>
            </select>
          </div>
          <header className={css.metaRow}>
            <small>
              {songs.length} 首曲谱
              {!config.demo && lib.songs.length > 0
                ? " · 本机已缓存 " + cachedCount + " 首"
                : ""}
            </small>
            {tag && (
              <button onClick={() => setTag("")}>
                <Tags />
                {lib.tags.find((t) => t.id === tag)?.name} ×
              </button>
            )}
            <div className={"row " + css.metaActions}>
              <button
                className={css.viewBtn}
                aria-label={view === "grid" ? "切换列表视图" : "切换卡片视图"}
                title={view === "grid" ? "切换列表视图" : "切换卡片视图"}
                onClick={() => setView(view === "grid" ? "list" : "grid")}
              >
                {view === "grid" ? <List /> : <LayoutGrid />}
              </button>
              <button
                onClick={() => {
                  setSelected([]);
                  setModal(multi ? "" : "multi");
                }}
              >
                <CheckCheck />
                {multi ? "取消" : "多选"}
              </button>
            </div>
          </header>
          {!songs.length && (
            <div className={css.empty}>
              <svg viewBox="0 0 260 158">
                <path
                  d="M8 134Q124 116 248 131"
                  stroke="currentColor"
                  opacity=".18"
                  fill="none"
                />
                <g transform="rotate(-9 110 90)">
                  <rect
                    x="65"
                    y="21"
                    width="116"
                    height="112"
                    rx="9"
                    fill="var(--tint)"
                    stroke="currentColor"
                  />
                  <rect
                    x="75"
                    y="15"
                    width="116"
                    height="112"
                    rx="9"
                    fill="var(--surface)"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <path
                      key={n}
                      d={"M90 " + (56 + n * 8) + "h86"}
                      stroke="currentColor"
                      opacity=".6"
                    />
                  ))}
                  <path
                    d="M91 35h35M92 56v40m5-40v40m77-40v40"
                    stroke="currentColor"
                    strokeWidth="3"
                  />
                  <g fill="currentColor">
                    {[0, 1, 2, 3].map((n) => (
                      <circle key={n} cx={110 + n * 17} cy={88 - n * 8} r="4" />
                    ))}
                  </g>
                </g>
                <path
                  fill="#e5a94c"
                  stroke="currentColor"
                  strokeWidth="2"
                  d="M164 102q1-21 39-15t-13 50q-18 14-26-35Z"
                />
                <path
                  d="M42 82v-24l16-6v23M200 31l8-10m-3 17 15-4"
                  stroke="currentColor"
                  strokeWidth="3"
                  fill="none"
                />
                <ellipse fill="currentColor" cx="37" cy="82" rx="7" ry="5" />
                <ellipse fill="currentColor" cx="53" cy="75" rx="7" ry="5" />
              </svg>
              <h2>
                {!ready
                  ? "正在加载谱库"
                  : folder === FAV && !q && !tag && lib.songs.length
                    ? "收藏夹还是空的"
                    : lib.songs.length
                      ? "没有匹配的曲谱"
                      : "从第一首曲谱开始"}
              </h2>
              <p>
                {folder === FAV && !q && !tag && lib.songs.length
                  ? "点曲谱右侧的星星，把常弹的谱子收进来，下次打开软件会直接显示这里。"
                  : lib.songs.length
                    ? "换个关键词或清除筛选条件"
                    : "导入图片或 PDF，也可以直接拍下手边的谱子。"}
              </p>
              {lib.songs.length ? (
                <button
                  onClick={() => {
                    setFolder("*");
                    setTag("");
                    setQuery("");
                  }}
                >
                  {folder === FAV && !q && !tag ? "去全部曲谱挑选" : "清除筛选"}
                </button>
              ) : (
                <button onClick={() => setModal("settings")}>
                  <Cloud />
                  连接 GitHub 谱库
                </button>
              )}
            </div>
          )}
          <div className={view === "grid" ? css.cards : css.grid}>
            {songs.map((s) =>
              view === "grid" ? (
                <article
                  key={s.id}
                  className={
                    css.card +
                    (multi && selected.includes(s.id) ? " " + css.cardPicked : "")
                  }
                >
                  <Link
                    className={css.cardLink}
                    to={"/song/" + s.id}
                    onPointerDown={() => {
                      if (!multi) void warmSong(s.id);
                    }}
                    onClick={(e) => {
                      if (multi) {
                        e.preventDefault();
                        toggle(s.id);
                      }
                    }}
                  >
                    <div className={css.cardCover}>
                      <Thumb src={s.thumbPath} />
                      {multi && (
                        <span
                          className={
                            css.cardCheck +
                            (selected.includes(s.id)
                              ? " " + css.cardCheckOn
                              : "")
                          }
                          role="checkbox"
                          aria-checked={selected.includes(s.id)}
                          aria-label="选中"
                        >
                          {selected.includes(s.id) ? <Check /> : null}
                        </span>
                      )}
                      <span className={css.cardPages}>{s.pageCount} 页</span>
                    </div>
                    <div className={css.cardFoot}>
                      <b className={css.cardName}>{s.title}</b>
                      <small className={css.cardMeta}>
                        {s.artist || "未填写歌手"}
                      </small>
                    </div>
                  </Link>
                  <div className={css.cardBottom}>
                    <div className={css.cardTags}>
                      {lib.tags
                        .filter((t) => s.tagIds.includes(t.id))
                        .map((t) => (
                          <span
                            key={t.id}
                            className={css.miniTag}
                            style={
                              { "--tag": t.color } as Record<string, string>
                            }
                          >
                            {t.name}
                          </span>
                        ))}
                    </div>
                    {!multi && (
                      <button
                        className={css.cardMenu}
                        aria-label="曲谱菜单"
                        onClick={() => {
                          setSelected([s.id]);
                          setModal("batch");
                        }}
                      >
                        <Ellipsis />
                      </button>
                    )}
                  </div>
                  {!multi && (
                    <button
                      className={s.favorite ? css.cardStarOn : css.cardStar}
                      aria-label={s.favorite ? "取消收藏" : "收藏"}
                      aria-pressed={!!s.favorite}
                      onClick={() =>
                        setFavorite([s.id], !s.favorite).catch(warn)
                      }
                    >
                      <Star />
                    </button>
                  )}
                </article>
              ) : (
                <article key={s.id} className={css.rowCard}>
                  <Link
                    to={"/song/" + s.id}
                    onPointerDown={() => {
                      if (!multi) void warmSong(s.id);
                    }}
                    onClick={(e) => {
                      if (multi) {
                        e.preventDefault();
                        toggle(s.id);
                      }
                    }}
                  >
                    {multi && (
                      <span
                        role="checkbox"
                        aria-checked={selected.includes(s.id)}
                        aria-label="选中"
                      >
                        {selected.includes(s.id) ? <Check /> : <Music2 />}
                      </span>
                    )}
                    <div className={css.thumbWrap}>
                      <Thumb src={s.thumbPath} />
                    </div>
                    <div className="grow">
                      <b className={css.cardTitle}>{s.title}</b>
                      <small className={css.cardSub}>
                        {s.artist || "未填写歌手"} · {s.pageCount} 页
                      </small>
                      {s.tagIds.length > 0 && (
                        <div className={"wrap " + css.tagRow}>
                          {lib.tags
                            .filter((t) => s.tagIds.includes(t.id))
                            .map((t) => (
                              <span
                                key={t.id}
                                className={css.tagPill}
                                style={
                                  { "--tag": t.color } as Record<string, string>
                                }
                              >
                                <span
                                  className={css.tagDot}
                                  aria-hidden="true"
                                />
                                {t.name}
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </Link>
                  {!multi && (
                    <>
                      <button
                        className={s.favorite ? css.starBtnOn : css.starBtn}
                        aria-label={s.favorite ? "取消收藏" : "收藏"}
                        aria-pressed={!!s.favorite}
                        onClick={() =>
                          setFavorite([s.id], !s.favorite).catch(warn)
                        }
                      >
                        <Star />
                      </button>
                      <button
                        className={css.menuBtn}
                        aria-label="曲谱菜单"
                        onClick={() => {
                          setSelected([s.id]);
                          setModal("batch");
                        }}
                      >
                        <Ellipsis />
                      </button>
                    </>
                  )}
                </article>
              ),
            )}
          </div>
          {multi && (
            <button
              className={"primary wide " + css.multiBar}
              disabled={!selected.length}
              onClick={() => setModal("batch")}
            >
              管理所选（{selected.length}）
            </button>
          )}
        </main>
      </div>
      {modal === "filter" && (
        <Sheet title="分类" close={close}>
          {side}
        </Sheet>
      )}
      {modal === "settings" && <Settings close={close} />}
      {modal === "add" && (
        <Upload
          song={song}
          folder={folder === "*" || folder === FAV ? "" : folder}
          defaultFavorite={folder === FAV}
          close={close}
        />
      )}
      {modal === "batch" && (
        <Sheet title={"管理 " + selected.length + " 首曲谱"} close={close}>
          <fieldset>
            {selected.length === 1 && (
              <button
                onClick={() =>
                  getSong(selected[0])
                    .then((m) => {
                      setSong(m);
                      setModal("add");
                    })
                    .catch(warn)
                }
              >
                编辑资料与页面
              </button>
            )}
            {(() => {
              const allFav =
                selected.length > 0 &&
                selected.every(
                  (id) => lib.songs.find((s) => s.id === id)?.favorite,
                );
              return (
                <button
                  onClick={() => {
                    setFavorite(selected, !allFav)
                      .then(() => {
                        close();
                        setSelected([]);
                      })
                      .catch(warn);
                  }}
                >
                  <Star className={allFav ? "" : css.starOn} />
                  {allFav ? "移出我的收藏" : "加入我的收藏"}
                </button>
              );
            })()}
            <select
              value="-"
              onChange={(e) => {
                const id = e.target.value;
                apply((s) => ({ ...s, folderId: id || null }));
              }}
            >
              <option disabled value="-">
                移动到…
              </option>
              <option value="">未分类</option>
              {lib.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <select
              value=""
              onChange={(e) => {
                const id = e.target.value;
                apply((s) => ({
                  ...s,
                  tagIds: [...new Set([...s.tagIds, id])],
                }));
              }}
            >
              <option disabled value="">
                添加标签…
              </option>
              {lib.tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button className="danger" onClick={() => apply()}>
              删除曲谱
            </button>
          </fieldset>
        </Sheet>
      )}
    </div>
  );
}
