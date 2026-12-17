export type MountKind = "fixed" | "tilting" | "fullMotion" | "heavyDuty" | "pullDown";

const LABEL: Record<MountKind, string> = {
  fixed: "Side view: the TV sits flat and close to the wall",
  tilting: "Side view: the top of the TV tips away from the wall so the screen angles down",
  fullMotion: "Top view: the TV pulls out from the wall on an arm and turns left or right",
  heavyDuty: "Side view: a thick steel bracket with extra bolts holds a tall TV close to the wall",
  pullDown: "Side view: the TV pulls out and down in front of a fireplace to eye level",
};

const tv = "fill-slate-900";
const ghost = "fill-none stroke-slate-400";
const arm = "stroke-slate-500";
const move = "fill-none stroke-blue-600";

/** Simple line drawings. Blue arrows show how the TV moves. */
export default function MountDiagram({ kind, className }: { kind: MountKind; className?: string }) {
  const id = `mount-arrow-${kind}`;
  return (
    <svg viewBox="0 0 160 120" role="img" aria-label={LABEL[kind]} className={className}>
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="fill-blue-600" />
        </marker>
      </defs>
      {kind === "fullMotion" ? (
        <>
          <rect x="10" y="10" width="140" height="10" className="fill-slate-300" />
          <path d="M80 20L60 42L80 62" strokeWidth="5" strokeLinejoin="round" className={`${arm} fill-none`} />
          <rect x="35" y="24" width="90" height="7" rx="2" strokeDasharray="4 3" strokeWidth="1.5" className={ghost} />
          <rect x="35" y="62" width="90" height="8" rx="2" transform="rotate(-18 80 66)" className={tv} />
          <path d="M30 96Q80 118 130 88" strokeWidth="2.5" markerStart={`url(#${id})`} markerEnd={`url(#${id})`} className={move} />
        </>
      ) : (
        <>
          <rect x="30" y="8" width="10" height="104" className="fill-slate-300" />
          {kind === "fixed" ? (
            <>
              <rect x="40" y="42" width="6" height="28" className="fill-slate-500" />
              <rect x="46" y="22" width="8" height="68" rx="2" className={tv} />
            </>
          ) : null}
          {kind === "heavyDuty" ? (
            <>
              <rect x="40" y="30" width="12" height="56" className="fill-slate-500" />
              {[38, 52, 66, 80].map((y) => <rect key={y} x="24" y={y - 2} width="18" height="4" className="fill-slate-600" />)}
              <rect x="52" y="10" width="11" height="96" rx="2" className={tv} />
            </>
          ) : null}
          {kind === "tilting" ? (
            <>
              <rect x="40" y="46" width="12" height="20" className="fill-slate-500" />
              <rect x="52" y="22" width="8" height="68" rx="2" strokeDasharray="4 3" strokeWidth="1.5" className={ghost} />
              <rect x="52" y="22" width="8" height="68" rx="2" transform="rotate(14 56 58)" className={tv} />
              <path d="M84 24Q92 34 91 46" strokeWidth="2.5" markerStart={`url(#${id})`} markerEnd={`url(#${id})`} className={move} />
            </>
          ) : null}
          {kind === "pullDown" ? (
            <>
              <path d="M40 78H74V84H62V112H40z" className="fill-orange-200" />
              <rect x="42" y="12" width="7" height="46" rx="2" strokeDasharray="4 3" strokeWidth="1.5" className={ghost} />
              <path d="M40 34L100 62" strokeWidth="5" strokeLinecap="round" className={arm} />
              <rect x="100" y="40" width="8" height="46" rx="2" className={tv} />
              <path d="M62 18Q100 14 118 34" strokeWidth="2.5" markerEnd={`url(#${id})`} className={move} />
            </>
          ) : null}
        </>
      )}
    </svg>
  );
}
