import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { HashRouter, Route, Routes } from "react-router-dom";
import Reader from "./Reader";
import Library from "./Library";
import { config, start, warn } from "./store";
import "./style.css";
function App() {
  const [locked, L] = useState(!!config.pin),
    [pin, P] = useState("");
  useEffect(() => {
    if (!locked) start().catch(warn);
  }, [locked]);
  if (locked)
    return (
      <dialog open>
        <section>
          <h2>解锁弦页</h2>
          <input
            aria-label="本地 PIN"
            type="password"
            inputMode="numeric"
            onChange={(e) => P(e.target.value)}
          />
          <button disabled={pin !== config.pin} onClick={() => L(false)}>
            解锁
          </button>
        </section>
      </dialog>
    );
  return (
    <HashRouter>
      <Routes><Route path="/song/:id" element={<Reader/>}/>
        <Route path="*" element={<Library />} />
      </Routes>
    </HashRouter>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
