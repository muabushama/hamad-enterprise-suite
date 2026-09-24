export const LOGIN_BIKE_DURATION_MS = 800;

type LoginBikeProps = {
  riding: boolean;
};

export function LoginBike({ riding }: LoginBikeProps) {
  if (!riding) return null;

  return (
    <div className="login-bike-layer" dir="ltr" aria-hidden="true">
      <div className="login-bike is-riding">
        <svg className="login-bike-svg" viewBox="0 0 380 220" fill="none">
          <g className="login-bike-streaks" stroke="#7dd3fc" strokeWidth="5" strokeLinecap="round">
            <line x1="-8" y1="58" x2="74" y2="58" />
            <line x1="-18" y1="86" x2="62" y2="86" />
            <line x1="0" y1="114" x2="70" y2="114" />
            <line x1="-12" y1="168" x2="54" y2="168" />
          </g>

          <ellipse cx="188" cy="204" rx="148" ry="11" fill="rgba(0,0,0,0.32)" />

          <g className="login-bike-wheel login-bike-wheel--rear">
            <circle cx="72" cy="152" r="48" fill="#07111f" />
            <circle cx="72" cy="152" r="48" fill="none" stroke="#38bdf8" strokeWidth="3" opacity="0.45" />
            <circle cx="72" cy="152" r="33" fill="none" stroke="#e2e8f0" strokeWidth="7" />
            <g stroke="#94a3b8" strokeWidth="3.5">
              <line x1="72" y1="108" x2="72" y2="196" />
              <line x1="28" y1="152" x2="116" y2="152" />
              <line x1="41" y1="121" x2="103" y2="183" />
              <line x1="103" y1="121" x2="41" y2="183" />
            </g>
            <circle cx="72" cy="152" r="11" fill="#1d4ed8" stroke="#e0f2fe" strokeWidth="3" />
          </g>

          <g className="login-bike-wheel login-bike-wheel--front">
            <circle cx="298" cy="152" r="48" fill="#07111f" />
            <circle cx="298" cy="152" r="48" fill="none" stroke="#38bdf8" strokeWidth="3" opacity="0.45" />
            <circle cx="298" cy="152" r="33" fill="none" stroke="#e2e8f0" strokeWidth="7" />
            <g stroke="#94a3b8" strokeWidth="3.5">
              <line x1="298" y1="108" x2="298" y2="196" />
              <line x1="254" y1="152" x2="342" y2="152" />
              <line x1="267" y1="121" x2="329" y2="183" />
              <line x1="329" y1="121" x2="267" y2="183" />
            </g>
            <circle cx="298" cy="152" r="11" fill="#1d4ed8" stroke="#e0f2fe" strokeWidth="3" />
          </g>

          <g stroke="#0b1b36" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
            <path d="M72 152 L164 146" />
            <path d="M72 152 L148 74" />
            <path d="M148 74 L164 146" />
            <path d="M148 74 L250 74" />
            <path d="M250 74 L164 146" />
            <path d="M250 74 L298 152" />
          </g>
          <g stroke="#2563eb" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M72 152 L164 146" />
            <path d="M72 152 L148 74" />
            <path d="M148 74 L164 146" />
            <path d="M148 74 L250 74" />
            <path d="M250 74 L164 146" />
            <path d="M250 74 L298 152" />
          </g>
          <g stroke="#7dd3fc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity="0.9">
            <path d="M72 152 L164 146" />
            <path d="M148 74 L250 74" />
            <path d="M250 74 L298 152" />
          </g>

          <g className="login-bike-crank">
            <circle cx="164" cy="146" r="16" fill="#1e3a8a" stroke="#e0f2fe" strokeWidth="3" />
            <line x1="164" y1="146" x2="188" y2="172" stroke="#0f172a" strokeWidth="7" strokeLinecap="round" />
            <line x1="164" y1="146" x2="140" y2="120" stroke="#0f172a" strokeWidth="7" strokeLinecap="round" />
            <rect x="180" y="166" width="22" height="10" rx="4" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" />
            <rect x="124" y="114" width="22" height="10" rx="4" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" />
          </g>

          <path d="M128 68 Q152 50 176 68" fill="#111827" stroke="#020617" strokeWidth="3" />
          <path d="M250 74 L266 50 L300 46" stroke="#0f172a" strokeWidth="8" strokeLinecap="round" />
          <path d="M250 74 L266 50 L300 46" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
          <rect x="292" y="40" width="18" height="12" rx="5" fill="#111827" />

          <g className="login-bike-rider">
            <path d="M160 118 Q150 138 176 150" stroke="#1d4ed8" strokeWidth="10" strokeLinecap="round" />
            <path d="M168 112 Q196 148 214 118" stroke="#0f172a" strokeWidth="10" strokeLinecap="round" />
            <path d="M198 96 L278 52" stroke="#0f172a" strokeWidth="8" strokeLinecap="round" />
            <path d="M156 108 Q184 78 228 70 Q208 118 164 124 Z" fill="#2563eb" stroke="#0f172a" strokeWidth="3" />
            <circle cx="236" cy="54" r="24" fill="#f2c28a" stroke="#0f172a" strokeWidth="3" />
            <path d="M214 50 Q236 18 264 44 Q252 58 232 60 Z" fill="#facc15" stroke="#0f172a" strokeWidth="3" />
            <path d="M250 44 Q262 48 264 56" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
            <circle cx="246" cy="56" r="3.4" fill="#0f172a" />
            <path d="M244 66 Q250 70 256 66" stroke="#0f172a" strokeWidth="2.4" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    </div>
  );
}
