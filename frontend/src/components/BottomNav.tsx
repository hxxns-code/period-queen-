import { NavLink } from "react-router-dom";

const items = [
  { to: "/", label: "Home", icon: "M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" },
  { to: "/cycle", label: "Cycle", icon: "M12 3a9 9 0 100 18 9 9 0 000-18zm0 4v5l3 2" },
  { to: "/insights", label: "Insights", icon: "M4 20V10m6 10V4m6 16v-7m4 7H2" },
  { to: "/companion", label: "Companion", icon: "M4 5h16v11H9l-5 4z" },
  { to: "/glow", label: "Glow", icon: "M12 3l2.5 6 6.5.5-5 4.3 1.6 6.4L12 17l-5.6 3.2L8 13.8 3 9.5 9.5 9z" },
  { to: "/me", label: "My Space", icon: "M12 12a4 4 0 100-8 4 4 0 000 8zm-8 9a8 8 0 0116 0" },
];

export default function BottomNav() {
  return (
    <nav aria-label="Primary" className="fixed bottom-0 inset-x-0 z-20 bg-cream/95 backdrop-blur border-t border-gold/30" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="max-w-xl mx-auto grid grid-cols-6">
        {items.map((i) => (
          <li key={i.to}>
            <NavLink to={i.to} end={i.to === "/"} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[10px] ${isActive ? "text-accent" : "text-plum/60"}`}>
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={i.icon} /></svg>
              {i.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
