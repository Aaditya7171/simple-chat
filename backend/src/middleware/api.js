const readOnlyMethods = new Set(['GET', 'HEAD', 'OPTIONS'])

export function errorResponse(code, message) {
  return { ok: false, error: { code, message } }
}

export function sendError(res, status, code, message) {
  return res.status(status).json(errorResponse(code, message))
}

export function checkOrigin(clientOrigin) {
  return (req, res, next) => {
    if (readOnlyMethods.has(req.method) || req.get('origin') === clientOrigin) {
      return next()
    }
    return sendError(res, 403, 'ORIGIN_DENIED', 'Request origin is not allowed.')
  }
}

export function apiNotFound(_req, res) {
  return sendError(res, 404, 'NOT_FOUND', 'API route unavailable.')
}

export function apiErrors(error, _req, res, next) {
  if (res.headersSent) {
    return next(error)
  }
  if (error.type === 'entity.parse.failed') {
    return sendError(res, 400, 'INVALID_JSON', 'Request body must contain valid JSON.')
  }
  if (error.type === 'entity.too.large') {
    return sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds the size limit.')
  }
  if (error.status === 415) {
    return sendError(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Request body encoding is unsupported.')
  }
  if (error.status === 400) {
    return sendError(res, 400, 'INVALID_REQUEST', 'Request body could not be read.')
  }

  console.error('Unexpected API request error.')
  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
}
