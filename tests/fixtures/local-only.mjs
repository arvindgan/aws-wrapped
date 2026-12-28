// Preloaded before the CLI and SDK. This test guard permits one numeric loopback
// endpoint and fails before DNS, TLS or any other TCP connection can start.
import net from 'node:net'
import tls from 'node:tls'
import dns from 'node:dns'
import dgram from 'node:dgram'
import { appendFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'

const allowedPort = Number(process.env.WRAPPED_TEST_PORT)
if (!Number.isInteger(allowedPort) || allowedPort < 1 || allowedPort > 65535) {
  throw new Error('The offline SDK test requires an explicit loopback port.')
}
function blocked() {
  if (process.env.WRAPPED_TEST_GUARD_LOG)
    appendFileSync(process.env.WRAPPED_TEST_GUARD_LOG, 'blocked\n')
  throw new Error('Offline SDK test blocked an unapproved network connection.')
}
const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  // http.Agent supplies an options object. Numeric convenience calls are allowed
  // only when the caller explicitly gives the same loopback address and port.
  const first = Array.isArray(args[0]) ? args[0][0] : args[0]
  const options = first && typeof first === 'object' ? first : { port: first, host: args[1] }
  if (options.host !== '127.0.0.1' || Number(options.port) !== allowedPort || options.path)
    blocked()
  return connect.apply(this, args)
}
tls.connect = blocked
dns.lookup = blocked
dns.resolve = blocked
dns.promises.lookup = blocked
dns.promises.resolve = blocked
dgram.createSocket = blocked
globalThis.fetch = blocked
syncBuiltinESMExports()

// A fixed clock keeps the retention windows and completed-day behavior stable,
// including when this test is run on January 1 or January 2.
const RealDate = Date
const fixtureNow = RealDate.parse('2026-12-20T12:00:00.000Z')
globalThis.Date = class FixtureDate extends RealDate {
  constructor(...args) {
    if (args.length) super(...args)
    else super(fixtureNow)
  }
  static now() {
    return fixtureNow
  }
}
