import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import BottomNav from "../components/BottomNav";
import { Loading } from "../components/ui";
import Companion from "../features/companion/Companion";
import Cycle from "../features/cycle/Cycle";
import Glow from "../features/glow/Glow";
import Home from "../features/home/Home";
import Login from "../features/home/Login";
import Insights from "../features/insights/Insights";
import MySpace from "../features/profile/MySpace";
import { api } from "../services/api";
import { ThemeProvider } from "./theme";

type Auth = "checking" | "out" | "in";

export default function App() {
  const [auth, setAuth] = useState<Auth>("checking");
  const loc = useLocation();
  useEffect(() => { api.me().then(() => setAuth("in")).catch(() => setAuth("out")); }, []);
  if (auth === "checking") return <Loading />;
  if (auth === "out") return <ThemeProvider><Login onDone={() => setAuth("in")} /></ThemeProvider>;
  return (
    <ThemeProvider>
      <div className="max-w-xl mx-auto px-4 pb-28">
        <AnimatePresence mode="wait">
          <motion.div key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <Routes location={loc}>
              <Route path="/" element={<Home />} />
              <Route path="/cycle" element={<Cycle />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/companion" element={<Companion />} />
              <Route path="/glow" element={<Glow />} />
              <Route path="/me" element={<MySpace onSignedOut={() => setAuth("out")} />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </div>
      <BottomNav />
    </ThemeProvider>
  );
}
