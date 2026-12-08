// Street furniture with world-space anchor points shared by both renderers.
export function cityDetails(segments) {
  const beams = [], lanterns = [];
  function point(s, t, offset, y) {
    return { x: s.ax + s.dx*t + s.nx*offset, z: s.az + s.dz*t + s.nz*offset, y };
  }
  function beam(a, b, width, color) { beams.push({ a, b, width, color }); }
  // The single cable-stayed pylon stands on the Thonburi side of Rama VIII.
  const rama8 = segments.find(s => s.road.id === "rama8");
  const half = rama8.width/2 + 2, top = point(rama8,.76,0,51);
  for (const side of [-1,1]) {
    const shoulder = point(rama8,.76,side*half,0);
    const neck = point(rama8,.76,side*2,43);
    beam(shoulder, neck, 2, "#d5c6a9");
    beam(neck, top, 1.4, "#d5c6a9");
    for (const t of [.07,.17,.27,.37,.47,.57,.65,.86,.94])
      beam(point(rama8,.76,side*2.1,42-Math.abs(.76-t)*8),point(rama8,t,side*half,1.1),.18,"#deb35c");
  }
  // The green steel portals frame the old Memorial Bridge deck.
  const phut = segments.find(s => s.road.id === "phutBridge"), bays = 10;
  for (let i=0;i<=bays;i++) {
    const left = point(phut,i/bays,-phut.width/2-1,7.8);
    const right = point(phut,i/bays,phut.width/2+1,7.8);
    beam(left,right,.38,"#65857a");
    for (const side of [-1,1]) {
      const offset = side*(phut.width/2+1), high = side===1?right:left;
      beam(point(phut,i/bays,offset,.6),high,.45,"#53776a");
      if(i<bays) {
        beam(high,point(phut,(i+1)/bays,offset,7.8),.48,"#53776a");
        beam(point(phut,i/bays,offset,i%2?.8:7.8),point(phut,(i+1)/bays,offset,i%2?7.8:.8),.3,"#779286");
      }
    }
  }
  for (const s of segments.filter(s => s.road.id === "yaowarat")) {
    for (let d=22;d<s.length-10;d+=28) {
      const t = d/s.length, offset = s.width/2+1.6;
      const a=point(s,t,-offset,6.7), b=point(s,t,offset,6.7);
      beam(point(s,t,-offset,0),a,.12,"#5b5952");
      beam(point(s,t,offset,0),b,.12,"#5b5952");
      beam(a,b,.05,"#615e55");
      for(const side of [-1,0,1]) lanterns.push(point(s,t,side*offset*.62,6.2));
    }
  }
  return { beams, lanterns };
}
