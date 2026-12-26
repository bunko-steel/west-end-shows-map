const LENGTH = 100;

// Turns a theatre id into a repeatable number, so its bars never change.
function hashSeed(text) {
  let hash = 0;
  for (const letter of text) {
    hash = (hash * 31 + letter.charCodeAt(0)) % 2147483647;
  }
  return hash || 1;
}

/** Vertical and purely decorative: it doesn't encode anything. */
function Barcode({ seed }) {
  let state = hashSeed(seed);
  const next = (count) => {
    state = (state * 48271) % 2147483647;
    return state % count;
  };

  const bars = [];
  let y = 0;
  while (y < LENGTH) {
    const height = Math.min([0.8, 0.8, 1.6, 2.6][next(4)], LENGTH - y);
    bars.push(<rect key={y} y={y} width="1" height={height} />);
    y += height + [0.9, 0.9, 1.8][next(3)];
  }

  return (
    <svg
      className="ticket-barcode"
      viewBox={`0 0 1 ${LENGTH}`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
    >
      {bars}
    </svg>
  );
}

export default Barcode;
