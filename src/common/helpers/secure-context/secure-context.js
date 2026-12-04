import tls from 'node:tls'
import { config } from '../../../config/config.js'

import { getTrustStoreCerts } from './get-trust-store-certs.js'

let originalTlsCreateSecureContext
let activeLogger

// patches tls.createSecureContext so every tls connection made by the process trusts the
// base64 encoded TRUSTSTORE_ certs. anything that connects over tls before this has run
// (e.g. the mongodb startup health check) will not trust the cdp root ca.
// safe to call more than once: the patch is applied a single time.
export function enableSecureContext (logger) {
  if (!config.get('isSecureContextEnabled')) {
    return false
  }

  activeLogger = logger

  if (!originalTlsCreateSecureContext) {
    originalTlsCreateSecureContext = tls.createSecureContext

    tls.createSecureContext = function (options = {}) {
      const trustStoreCerts = getTrustStoreCerts(process.env)

      if (!trustStoreCerts.length) {
        activeLogger.info('Could not find any TRUSTSTORE_ certificates')
      }

      const tlsSecureContext = originalTlsCreateSecureContext(options)

      for (const cert of trustStoreCerts) {
        tlsSecureContext.context.addCACert(cert)
      }

      return tlsSecureContext
    }
  }

  return true
}

// Creates a new secure context loaded from Base64 encoded certs
export const secureContext = {
  plugin: {
    name: 'secure-context',
    register (server) {
      if (enableSecureContext(server.logger)) {
        server.decorate('server', 'secureContext', tls.createSecureContext())
      } else {
        server.logger.info('Custom secure context is disabled')
      }
    }
  }
}
