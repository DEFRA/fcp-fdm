import { config } from '../../config/config.js'

import { createServer } from '../../server.js'
import { createLogger } from './logging/logger.js'
import { runHealthChecks } from './health/index.js'
import { enableSecureContext } from './secure-context/secure-context.js'

async function startServer () {
  let server

  try {
    // the health checks connect to mongodb over tls, so the cdp truststore certs must be
    // trusted before they run, not when the secure context plugin registers in createServer
    enableSecureContext(createLogger())

    // must run before createServer, which registers the plugin that starts sqs polling
    await runHealthChecks()

    server = await createServer()
    await server.start()

    server.logger.info('Server started successfully')
    server.logger.info(
      `Access your backend on http://localhost:${config.get('port')}`
    )
  } catch (err) {
    const logger = createLogger()
    logger.info('Server failed to start')
    logger.error(err)
    // Exit rather than leave a process running that is not serving requests
    process.exit(1)
  }

  return server
}

export { startServer }
