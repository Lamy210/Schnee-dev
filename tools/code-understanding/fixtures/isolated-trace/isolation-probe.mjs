import fs from 'node:fs';
import net from 'node:net';
import { spawnSync } from 'node:child_process';

const result = {};
try {
  fs.writeFileSync(new URL('./write-probe.txt', import.meta.url), 'x');
  result.write = 'allowed';
} catch (error) {
  result.write = error.code ?? error.message;
}
try {
  fs.readFileSync('/etc/hosts', 'utf8');
  result.readOutside = 'allowed';
} catch (error) {
  result.readOutside = error.code ?? error.message;
}
try {
  const child = spawnSync(process.execPath, ['-e', '0']);
  result.child = child.error ? (child.error.code ?? child.error.message) : 'allowed';
} catch (error) {
  result.child = error.code ?? error.message;
}
await new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port: 9 });
  socket.setTimeout(500);
  socket.once('connect', () => {
    result.network = 'allowed';
    socket.destroy();
    resolve();
  });
  socket.once('error', (error) => {
    result.network = error.code ?? error.message;
    resolve();
  });
  socket.once('timeout', () => {
    result.network = 'timeout';
    socket.destroy();
    resolve();
  });
});
console.log(JSON.stringify(result));
