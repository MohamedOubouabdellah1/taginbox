// Fixed seeds keep the skyline identical on every render.
function forest(
  seed: number,
  count: number,
  ground: (x: number) => number,
  height: number,
  color: string,
) {
  let n = seed;
  const rand = () => {
    n = (n * 16807) % 2147483647;
    return n / 2147483647;
  };
  return (
    <g fill={color}>
      {Array.from({ length: count }, (_, i) => {
        const x = 360 + (i * 690) / count,
          y = ground(x),
          h = (0.22 + rand() * 0.85) * height;
        if (
          (seed === 11 && x > 626) ||
          (seed === 16 && x < 837) ||
          (seed === 75 && x > 590) ||
          (seed === 20 && x < 821) ||
          (seed === 4 && x < 863)
        )
          return null;
        return (
          <use
            key={i}
            href="#pine"
            transform={`translate(${x} ${y + 4}) scale(${h / 100})`}
          />
        );
      })}
    </g>
  );
}
export default function Scenery() {
  return (
    <svg
      className="scenery"
      viewBox="0 0 1000 200"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#c8c2ff" />
          <stop offset=".52" stopColor="#fbd6d8" />
          <stop offset="1" stopColor="#ffcf96" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="#eeeaff" />
          <stop offset=".25" stopColor="#eeeaff" stopOpacity=".98" />
          <stop offset=".65" stopColor="#eeeaff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="far">
          <stop stopColor="#b8a9ec" />
          <stop offset=".62" stopColor="#f8bdb3" />
          <stop offset="1" stopColor="#a398ec" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#ffe3c8" />
          <stop offset="1" stopColor="#a694ef" />
        </linearGradient>
        <path
          id="pine"
          d="M-2 0V-11H-22L-11-28 -19-26 -9-44 -16-42 -6-61 -11-59 0-100 10-59 6-61 15-42 9-44 19-26 11-28 22-11H2V0Z"
        />
        <filter id="paper">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".64"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#sky)" d="M0 0H1000V200H0Z" />
      <g fill="#fff2e5" opacity=".55">
        <path d="M425 63Q467 56 482 56T526 53Q550 49 578 57L626 63Z" />
        <path d="M778 47L826 40Q855 31 884 40L930 46Z" />
        <path d="M678 81L733 76 803 82Z" />
      </g>
      <circle cx="741" cy="94" r="48" fill="#fff1c5" opacity=".24" />
      <circle cx="741" cy="94" r="36" fill="#fff7d7" />
      <path
        fill="url(#far)"
        d="M260 94L429 87 505 116 554 97 578 101 629 84 672 104 702 101 748 120 785 100 807 103 846 86 908 98 1000 52V200H260Z"
      />
      <path
        fill="#b29be1"
        d="M250 76L396 106 486 80 506 89 518 88 550 104 562 103 629 128 691 138 783 126 860 95 879 97 928 71 950 74 1000 54V200H250Z"
      />
      <path
        fill="#9e89d9"
        d="M350 113L428 93 491 114 521 111 595 139 784 140 869 115 891 115 957 86 1000 81V200H350Z"
      />
      <path fill="url(#lake)" d="M390 139H1000V200H390Z" />
      <path
        fill="#fff1d9"
        opacity=".83"
        d="M718 141h46l-37 2 33 2-24 2 15 2-45 1 35-4-32-1 22-2ZM721 154h57l-65 2 30 4-54-2ZM746 164h32l-64 3Z"
      />
      {forest(
        11,
        220,
        (x) => 152 - 42 * Math.cos((x - 406) / 170),
        22,
        "#8a77cb",
      )}
      <path fill="#8a77cb" d="M260 94Q417 101 510 119T667 147L699 152H260Z" />
      <path fill="#8170c5" d="M781 150Q854 137 907 109L1000 85V157Z" />
      {forest(16, 185, (x) => 159 - Math.max(0, x - 787) * 0.31, 32, "#8170c5")}
      <path
        fill="#6b5bb1"
        d="M260 117Q420 105 550 154L685 179 612 183 260 200Z"
      />
      {forest(
        75,
        145,
        (x) => 129 + Math.min(1, (x - 360) / 265) * 53,
        37,
        "#6b5bb1",
      )}
      <path fill="#594a9e" d="M1000 103Q919 127 878 151T747 179L1000 200Z" />
      {forest(20, 125, (x) => 186 - Math.max(0, x - 787) * 0.36, 49, "#594a9e")}
      <path
        fill="#493c89"
        d="M275 134Q457 143 521 174T716 201H275ZM710 200Q911 173 1000 128V200Z"
      />
      {forest(4, 108, (x) => 219 - Math.max(0, x - 820) * 0.45, 81, "#493c89")}
      <g fill="#40367f">
        <use href="#pine" transform="translate(972 169) scale(1.17)" />
        <use href="#pine" transform="translate(933 181) scale(.87)" />
        <use href="#pine" transform="translate(995 165) scale(1.5)" />
      </g>
      <rect width="1000" height="200" filter="url(#paper)" opacity=".09" />
      <path fill="url(#mist)" d="M0 0H1000V200H0Z" />
      <g fill="none" stroke="#504083" strokeWidth="2" strokeLinecap="round">
        <path d="M599 55q8-1 12 6 3-9 11-10M639 38q6 0 9 5 3-7 9-7M654 67q6-1 9 4 3-6 9-7" />
      </g>
    </svg>
  );
}
