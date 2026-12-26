'use strict';

const { EventEmitter } = require('events');

class FakePDFDocument extends EventEmitter {
  constructor(opts) {
    super();
    this.opts = opts || {};
    this.page = { width: 842, height: 595 };
  }

  // Chainable no-ops — accept any args, return this
  rect()         { return this; }
  fill()         { return this; }
  stroke()       { return this; }
  lineWidth()    { return this; }
  font()         { return this; }
  fontSize()     { return this; }
  fillColor()    { return this; }
  text()         { return this; }
  moveTo()       { return this; }
  lineTo()       { return this; }
  circle()       { return this; }
  image()        { return this; }
  closePath()    { return this; }
  addPage()      { return this; }

  end() {
    // Emit a fake PDF buffer that satisfies the unit test:
    //  - starts with '%PDF-'
    //  - longer than 1000 bytes
    const buf = Buffer.from('%PDF-1.4\n' + 'x'.repeat(2000), 'utf8');
    this.emit('data', buf);
    this.emit('end');
  }
}

module.exports = FakePDFDocument;
