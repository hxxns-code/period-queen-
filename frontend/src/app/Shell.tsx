import { NavLink } from "react-router-dom";
import { BrandMark } from "../components/Illustrations";

const items = [
  { to: "/", label: "Home", d: "M4 11l8-6.5 8 6.5v8.5a1 1 0 0 1-1 1h-4.5V15h-5v5.5H5a1 1 0 0 1-1-1z" },
  { to: "/cycle", label: "Cycle", d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2" },
  { to: "/insights", label: "Insights", d: "M5 20V11M12 20V5M19 20v-6" },
  { to: "/companion", label: "Companion", d: "M5 5.5h14a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1H10l-4.5 3.5V16H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z" },
  { to: "/glow", label: "Glow", d: "M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" },
  { to: "/me", label: "My Space", d: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" },
];

function Icon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

export function BottomNav() {
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-ivory/90 backdrop-blur-md safe-bottom md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-6">
        {items.map((i) => (
          <li key={i.to}>
            <NavLink to={i.to} end={i.to === "/"} className={({ isActive }) => `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[10.5px] ${isActive ? "text-accent font-medium" : "text-ink-soft"}`}>
              {({ isActive }) => (<><span className={`grid h-7 w-12 place-items-center rounded-full transition ${isActive ? "bg-accent-soft" : ""}`}><Icon d={i.d} /></span>{i.label}</>)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SideRail() {
  return (
    <nav aria-label="Primary" className="fixed inset-y-0 left-0 z-30 hidden w-24 flex-col items-center gap-2 border-r border-line/70 bg-ivory/80 py-6 backdrop-blur-md md:flex">
      <BrandMark size={44} />
      <ul className="mt-6 flex flex-col gap-1">
        {items.map((i) => (
          <li key={i.to}><NavLink to={i.to} end={i.to === "/"} className={({ isActive }) => `flex w-20 flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] ${isActive ? "bg-accent-soft text-accent-deep font-medium" : "text-ink-soft hover:bg-paper"}`}><Icon d={i.d} />{i.label}</NavLink></li>
        ))}
      </ul>
    </nav>
  );
}
