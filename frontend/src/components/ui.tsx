import type { ReactNode } from "react";

export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <section className={`card ${className}`}>{children}</section>;

export const Loading = () => <p className="text-center text-plum/60 py-10 text-sm">loading…</p>;

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="card border-rose/60 text-sm">
      <p>{message}</p>
      {retry && <button className="btn-ghost mt-3" onClick={retry}>try again</button>}
    </div>
  );
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="text-center py-6 text-plum/70"><p className="font-display text-xl">{title}</p><p className="text-sm mt-1">{children}</p></div>
);

export const NotBuilt = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card><h2 className="text-2xl">{title}</h2>
    <p className="text-xs uppercase tracking-wider text-gold mt-1">not built yet</p>
    <p className="text-sm mt-3 text-plum/80">{children}</p></Card>
);

export const PageTitle = ({ children, sub }: { children: ReactNode; sub?: string }) => (
  <header className="pt-4 pb-2"><h1 className="text-4xl">{children}</h1>{sub && <p className="text-sm text-plum/60">{sub}</p>}</header>
);
