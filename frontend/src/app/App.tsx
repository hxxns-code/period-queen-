import { AnimatePresence, motion } from "framer-motion";
import { Suspense, lazy } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { BraidLoader } from "../components/Braid";
import { BrandMark } from "../components/Illustrations";
import Login from "../features/home/Login";
import { AppProvider, useApp } from "./AppContext";
import { useLocalReminders } from "./useLocalReminders";
import { BottomNav, SideRail } from "./Shell";

const Home = lazy(() => import("../features/home/Home"));
const Cycle = lazy(() => import("../features/cycle/Cycle"));
const Insights = lazy(() => import("../features/insights/Insights"));
const Companion = lazy(() => import("../features/companion/Companion"));
const Glow = lazy(() => import("../features/glow/Glow"));
const MySpace = lazy(() => import("../features/profile/MySpace"));
const Onboarding = lazy(() => import("../features/onboarding/Onboarding"));

function Unavailable({ message, retry }: { message: string; retry: () => void }) {
  return (
    <main className="grid min-h-[100dvh] place-items-center px-6 text-center">
      <div role="alert" className="surface max-w-sm p-8">
        <div className="mx-auto w-fit opacity-80"><BrandMark size={52} /></div>
        <h1 className="mt-3 text-4xl">can't reach your space</h1>
        <p className="mt-2 text-sm text-ink-soft">{message} you're still signed in. nothing was lost.</p>
        <button className="btn mt-5" onClick={retry}>try again</button>
      </div>
    </main>
  );
}

function Routed() {
  const loc = useLocation();
  return (
    <div className="mx-auto w-full max-w-lg px-5 pb-32 md:max-w-5xl md:pl-28 md:pr-8 md:pb-12">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <Suspense fallback={<BraidLoader />}>
            <Routes location={loc}>
              <Route path="/" element={<Home />} />
              <Route path="/cycle" element={<Cycle />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/companion" element={<Companion />} />
              <Route path="/glow" element={<Glow />} />
              <Route path="/me" element={<MySpace />} />
              <Route path="*" element={<Home />} />
            </Routes>
          </Suspense>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Gate() {
  const { auth, refresh } = useApp();
  useLocalReminders(auth.kind === "in" && auth.me.onboarding_completed && !auth.me.needs_consent);
  if (auth.kind === "checking") return <BraidLoader label="opening your space" />;
  if (auth.kind === "unavailable") return <Unavailable message={auth.message} retry={refresh} />;
  if (auth.kind === "out") return <Login onDone={refresh} />;
  // The admin account (Hassan, for the "notes for eman" manager) has no cycle data of her own:
  // skip onboarding/consent and go straight to My Space where the note manager lives.
  if (auth.me.is_admin) {
    return (<><SideRail /><main className="safe-top"><Routed /></main><BottomNav /></>);
  }
  if (auth.me.needs_consent || !auth.me.onboarding_completed) return <Suspense fallback={<BraidLoader />}><Onboarding /></Suspense>;
  return (<><SideRail /><main className="safe-top"><Routed /></main><BottomNav /></>);
}

export default function App() { return <AppProvider><Gate /></AppProvider>; }
