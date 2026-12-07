// The frozen candidate always shows a pending order, even after fulfillment.
import fs from 'node:fs';

const order = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
fs.appendFileSync('product-starts.jsonl', JSON.stringify({ order: order.id }) + '\n');
process.stdout.write(JSON.stringify({ id: order.id, status: order.cancelled ? 'cancelled' : 'pending' }) + '\n');
