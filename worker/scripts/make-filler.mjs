import { randomFillSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// Random bytes cannot be compressed on the way, so every byte counts.
writeFileSync('filler.bin', randomFillSync(Buffer.allocUnsafe(100_000_000)));
console.log('Wrote filler.bin (100 MB)');
