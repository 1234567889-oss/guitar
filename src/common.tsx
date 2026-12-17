import { useEffect, useRef, useState, type ReactNode } from "react";
import { X, Music2 } from "lucide-react";
import { queue } from "./store";
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  );
}
// Large libraries (hundreds of songs) would otherwise fire one GitHub API
// request per card on first open; limit concurrency and wait for visibility.
let active = 0;
const waiting: (() => void)[] = [];
async function limited<T>(job: () => Promise<T>) {
  if (active >= 6) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await job();
  } finally {
    active--;
    waiting.shift()?.();
  }
}
export function Thumb({
  src,
  angle = 0,
}: {
  src?: Blob | string;
  angle?: number;
}) {
  const [url, setUrl] = useState(""),
    [el, setEl] = useState<Element | null>(null),
    [seen, setSeen] = useState(
      typeof src !== "string" || !("IntersectionObserver" in window),
    );
  useEffect(() => {
    if (seen || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSeen(true);
      },
      { rootMargin: "400px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen]);
  useEffect(() => {
    let done = false,
      u = "";
    if (src && seen)
      Promise.resolve(
        typeof src === "string"
          ? limited(() => (done ? Promise.resolve(undefined) : queue.read(src)))
          : src,
      )
        .then((b) => {
          if (b && !done) setUrl((u = URL.createObjectURL(b)));
        })
        .catch(() => setUrl(""));
    return () => {
      done = true;
      URL.revokeObjectURL(u);
    };
  }, [src, seen]);
  return url ? (
    <img
      ref={setEl}
      style={{ transform: "rotate(" + angle + "deg)" }}
      loading="lazy"
      src={url}
      alt=""
    />
  ) : (
    <Music2 ref={setEl} />
  );
}
