// Private one-order TLS services. Install in separate processes. No public
// listener, URL routing, secret loading, production registration or defaults.
import { createServer, request } from "node:https";
import { checkServerIdentity } from "node:tls";
import {
  issueStage0BrokerOrder,
  readStage0BrokerObject,
} from "./season1-stage0-broker-service.mjs";

const failure = () => Error("STAGE0_BROKER_CHANNEL_UNVERIFIED");
function requireChannel(ok) {
  if (!ok) throw failure();
}
function tuple(input) {
  const { runId, runAttempt, osCommit, intentSha256 } = input;
  requireChannel(
    Number.isSafeInteger(runId) &&
      runId > 0 &&
      runAttempt === 1 &&
      typeof osCommit === "string" &&
      /^[a-f0-9]{40}$/u.test(osCommit) &&
      typeof intentSha256 === "string" &&
      /^[a-f0-9]{64}$/u.test(intentSha256),
  );
  return Object.freeze({ runId, runAttempt, osCommit, intentSha256 });
}
function channel(tls, pins, kind, work) {
  const { operator, consumer } = pins;
  requireChannel(
    operator !== consumer &&
      [operator, consumer].every(
        (x) =>
          typeof x === "string" && /^([A-F0-9]{2}:){31}[A-F0-9]{2}$/u.test(x),
      ),
  );
  const issue = kind === "operator";
  const peer = issue ? operator : consumer;
  const { key, cert, ca } = tls;
  requireChannel(key && cert && ca);
  let pending = false;
  return createServer(
    {
      key,
      cert,
      ca,
      minVersion: "TLSv1.3",
      requestCert: true,
      rejectUnauthorized: true,
      maxHeaderSize: 8192,
      headersTimeout: 5000,
      requestTimeout: 10000,
    },
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Connection", "close");
      if (
        !req.socket.authorized ||
        req.socket.getPeerCertificate()?.fingerprint256 !== peer ||
        req.method !== (issue ? "POST" : "GET") ||
        req.url !== (issue ? "/v1/issue" : "/v1/evidence") ||
        req.headers["transfer-encoding"] !== undefined ||
        ![undefined, "0"].includes(req.headers["content-length"]) ||
        req.headers.authorization !== undefined ||
        req.headers.cookie !== undefined ||
        pending
      ) {
        res.writeHead(403).end();
        return;
      }
      pending = true;
      try {
        const result = await work();
        if (issue) res.writeHead(204).end();
        else {
          const body = JSON.stringify(result);
          requireChannel(Buffer.byteLength(body) <= 16384);
          res.writeHead(200, { "Content-Type": "application/json" }).end(body);
        }
      } catch {
        res.writeHead(503).end();
      } finally {
        pending = false;
      }
    },
  );
}
export function stage0IssuerHost({ tls, pins, services }) {
  const fixed = { ...services, order: structuredClone(services.order) };
  return channel(tls, pins, "operator", () => issueStage0BrokerOrder(fixed));
}
export function stage0EvidenceHost({ tls, pins, directory, binding }) {
  const fixed = tuple(binding);
  return channel(tls, pins, "consumer", () =>
    readStage0BrokerObject(directory, fixed),
  );
}
// Supply only this function to the Actions stage. The existing CLI validates
// the signed envelope against fresh GitHub metadata and the reviewed keys.
export function stage0EvidenceReader({
  binding,
  tls,
  host,
  port = 443,
  socketPath,
  serverPin,
}) {
  const fixed = JSON.stringify(tuple(binding));
  const { key, cert, ca } = tls;
  requireChannel(
    key &&
      cert &&
      ca &&
      typeof host === "string" &&
      host.length > 0 &&
      typeof serverPin === "string" &&
      /^([A-F0-9]{2}:){31}[A-F0-9]{2}$/u.test(serverPin),
  );
  return async (input) => {
    requireChannel(JSON.stringify(tuple(input)) === fixed);
    return new Promise((resolve, reject) => {
      const stop = () => reject(failure());
      const req = request(
        {
          host,
          port,
          socketPath,
          servername: host,
          agent: false,
          minVersion: "TLSv1.3",
          rejectUnauthorized: true,
          ca,
          key,
          cert,
          path: "/v1/evidence",
          method: "GET",
          checkServerIdentity: (name, peer) =>
            checkServerIdentity(name, peer) ||
            (peer.fingerprint256 === serverPin ? undefined : failure()),
          signal: AbortSignal.timeout(5000),
        },
        (res) => {
          res.on("error", stop);
          if (
            res.statusCode !== 200 ||
            res.headers["content-type"] !== "application/json"
          ) {
            res.destroy();
            stop();
            return;
          }
          const parts = [];
          let size = 0;
          res.on("data", (chunk) => {
            size += chunk.length;
            if (size > 16384) {
              res.destroy();
              stop();
              return;
            }
            parts.push(chunk);
          });
          res.on("end", () => {
            try {
              requireChannel(res.complete);
              resolve(JSON.parse(Buffer.concat(parts).toString("utf8")));
            } catch {
              stop();
            }
          });
        },
      );
      req.on("error", stop);
      req.end();
    });
  };
}
