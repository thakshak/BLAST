'use strict';
// Local MQTT broker (MQTT over WebSocket) for offline development and tests.
// The game normally uses wss://broker.emqx.io:8084/mqtt; to use this one open:
//   http://localhost:8080/?broker=ws://localhost:8884
const http = require('http');
const aedesFactory = require('aedes');
const ws = require('websocket-stream');

function startBroker(port = Number(process.env.BROKER_PORT || 8884)) {
  const aedes = aedesFactory();
  const server = http.createServer();
  ws.createServer({ server }, aedes.handle);
  return new Promise((resolve) =>
    server.listen(port, () => {
      const actualPort = server.address().port;
      resolve({
        aedes,
        server,
        port: actualPort,
        close: () => {
          aedes.close();
          server.close();
        },
      });
    })
  );
}

if (require.main === module) {
  startBroker().then(({ port }) => console.log(`Dev MQTT broker on ws://localhost:${port}`));
}

module.exports = { startBroker };
