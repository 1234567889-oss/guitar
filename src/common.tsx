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
export function Thumb({
  src,
  angle = 0,
}: {
  src?: Blob | string;
  angle?: number;
}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let done = false,
      u = "";
    if (src)
      Promise.resolve(typeof src === "string" ? queue.read(src) : src)
        .then((b) => {
          if (b && !done) setUrl((u = URL.createObjectURL(b)));
        })
        .catch(() => setUrl(""));
    return () => {
      done = true;
      URL.revokeObjectURL(u);
    };
  }, [src]);
  return url ? (
    <img
      style={{ transform: "rotate(" + angle + "deg)" }}
      loading="lazy"
      src={url}
      alt=""
    />
  ) : (
    <Music2 />
  );
}
