/** Original decorative golden-braid divider. Animation is disabled by prefers-reduced-motion (see index.css). */
export default function HairDivider() {
  return (
    <svg viewBox="0 0 320 40" className="w-full h-8" aria-hidden="true" role="presentation">
      <path className="strand" d="M0 20 C40 4 70 36 110 20 S190 4 230 20 S290 36 320 20" fill="none" stroke="#B8975A" strokeWidth="1.5" strokeLinecap="round" />
      <path className="strand" d="M0 24 C40 8 70 40 110 24 S190 8 230 24 S290 40 320 24" fill="none" stroke="#F3E3C3" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
