import { config } from '../../../config/config.js'
import { jwksUri } from '../../../plugins/auth.js'
import { createLogger } from '../logging/logger.js'

const logger = createLogger()

export const healthCheck = async () => {
  if (!config.get('auth.enabled')) {
    logger.info('Skipping Entra JWKS health check: auth is disabled')
    return
  }

  try {
    if (!config.get('auth.tenant')) {
      throw new Error('AUTH_TENANT_ID is not set')
    }

    logger.info(`Fetching Entra JWKS keys from ${jwksUri}`)
    // fetch rather than wreck: this runs before setupProxy, so wreck would bypass the cdp proxy
    const response = await fetch(jwksUri, {
      signal: AbortSignal.timeout(config.get('auth.jwksTimeoutMs'))
    })

    if (!response.ok) {
      throw new Error(`Entra JWKS endpoint returned status ${response.status}`)
    }

    const { keys } = await response.json()

    if (!Array.isArray(keys) || !keys.some((key) => key.kid)) {
      throw new Error('Entra JWKS response does not contain any keys with a kid')
    }

    logger.info('SUCCESS: Fetched Entra JWKS keys')
  } catch (err) {
    logger.error(err, 'Error fetching Entra JWKS keys')
    throw err
  }
}
