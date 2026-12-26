'use strict';

const NAVY = '#0A1F44';
const GOLD = '#D4AF37';

/**
 * Draw text along an arc of a circle. Characters are placed one by one at
 * the correct angle around the circle so the text follows the curve.
 */
function drawArcText(doc, text, cx, cy, radius, startAngle, endAngle, opts = {}) {
  const chars = text.split('');
  const totalAngle = endAngle - startAngle;
  const angleStep = totalAngle / chars.length;
  let angle = startAngle + angleStep / 2;

  for (const ch of chars) {
    const x = cx + radius * Math.cos(angle);
    const y = cy + radius * Math.sin(angle);
    const rotation = (angle + Math.PI / 2) * 180 / Math.PI;

    doc.save();
    doc.translate(x, y);
    doc.rotate(rotation);
    if (opts.bold) doc.font('Times-Bold');
    else doc.font('Times-Roman');
    doc.fontSize(opts.fontSize || 8);
    doc.fillColor(opts.color || GOLD);
    doc.text(ch, -4, -5, { lineBreak: false });
    doc.restore();

    angle += angleStep;
  }
}

/**
 * Draw a golden embossed-style seal at (cx, cy) with outer radius R.
 * Layers: drop shadow -> pale fill -> outer gold ring -> inner rings ->
 * dotted decorative ring -> arc text -> central medical cross ->
 * "CERTIFIED" + year at the bottom.
 */
function drawGoldenSeal(doc, cx, cy, R, cert) {
  // Drop shadow for an embossed look
  doc.save();
  doc.circle(cx + 2, cy + 2, R).fillColor(GOLD).fillOpacity(0.25).fill();
  doc.restore();

  // Pale background + outer gold ring
  doc.circle(cx, cy, R).fillColor('#FFFBF0').fill();
  doc.circle(cx, cy, R).lineWidth(2.5).strokeColor(GOLD).stroke();

  // Inner rings
  doc.circle(cx, cy, R - 5).lineWidth(0.75).strokeColor(GOLD).stroke();
  doc.circle(cx, cy, R - 20).lineWidth(0.5).strokeColor(GOLD).stroke();

  // Dotted decorative ring
  for (let i = 0; i < 60; i += 1) {
    const angle = (i / 60) * Math.PI * 2;
    const dx = cx + (R - 10) * Math.cos(angle);
    const dy = cy + (R - 10) * Math.sin(angle);
    doc.circle(dx, dy, 0.5).fillColor(GOLD).fill();
  }

  // Top arc text: "CLINEX OSCE"
  drawArcText(doc, 'CLINEX OSCE', cx, cy, R - 15, -Math.PI * 0.75, -Math.PI * 0.25, {
    fontSize: 8, color: GOLD, bold: true,
  });

  // Central medical cross
  const cs = R * 0.4;
  const cw = cs * 0.35;
  doc.rect(cx - cw / 2, cy - cs / 2, cw, cs).fillColor(NAVY).fill();
  doc.rect(cx - cs / 2, cy - cw / 2, cs, cw).fillColor(NAVY).fill();

  // "CERTIFIED" straight text below the cross
  doc.font('Times-Bold').fontSize(7).fillColor(GOLD)
    .text('CERTIFIED', cx - 30, cy + R - 32, {
      width: 60, align: 'center', characterSpacing: 0.5,
    });

  // Year below
  const year = new Date(
    cert.participationDate || cert.issuedAt || Date.now()
  ).getFullYear();
  doc.font('Times-Roman').fontSize(6).fillColor(GOLD)
    .text(String(year), cx - 20, cy + R - 22, { width: 40, align: 'center' });
}

module.exports = { drawGoldenSeal, drawArcText };
