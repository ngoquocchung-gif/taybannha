import json as _json


class Response:
    def __init__(self, body=None, status=200, headers=None, content_type='application/json', text=None):
        self.status = int(status)
        self.headers = dict(headers or {})
        self.content_type = content_type
        if text is not None:
            body = text
        self.body = body


def json_response(data=None, status=200, headers=None, content_type='application/json', dumps=None, **kw):
    r = Response(_json.dumps(data, ensure_ascii=False, default=str), status=status, headers=headers, content_type='application/json')
    r.data = data
    return r


class FileResponse(Response):
    def __init__(self, path, status=200, headers=None, **kw):
        super().__init__(None, status=status, headers=headers, content_type=(headers or {}).get('Content-Type', ''))
        self.path = str(path)


class HTTPException(Exception):
    status = 500

    def __init__(self, *a, text=None, reason=None, **kw):
        super().__init__(text or reason or '')
        self.text = text or reason or ''


def _http(name, code):
    return type(name, (HTTPException,), {'status': code, 'status_code': code})


HTTPBadRequest = _http('HTTPBadRequest', 400)
HTTPUnauthorized = _http('HTTPUnauthorized', 401)
HTTPPaymentRequired = _http('HTTPPaymentRequired', 402)
HTTPForbidden = _http('HTTPForbidden', 403)
HTTPNotFound = _http('HTTPNotFound', 404)
HTTPConflict = _http('HTTPConflict', 409)
HTTPRequestEntityTooLarge = _http('HTTPRequestEntityTooLarge', 413)
HTTPTooManyRequests = _http('HTTPTooManyRequests', 429)
HTTPInternalServerError = _http('HTTPInternalServerError', 500)
HTTPBadGateway = _http('HTTPBadGateway', 502)
HTTPServiceUnavailable = _http('HTTPServiceUnavailable', 503)
HTTPFound = _http('HTTPFound', 302)


class _Router:
    def __init__(self):
        self.routes = []

    def _add(self, method, path, handler, **kw):
        self.routes.append((method, path, handler))

    def add_get(self, path, handler, **kw):
        self._add('GET', path, handler)

    def add_post(self, path, handler, **kw):
        self._add('POST', path, handler)

    def add_route(self, method, path, handler, **kw):
        self._add(method.upper(), path, handler)




class Application:
    def __init__(self, *a, **k):
        self.router = _Router()
        self._state = {}

    def __setitem__(self, k, v):
        self._state[k] = v

    def __getitem__(self, k):
        return self._state[k]


def middleware(fn):
    return fn






class Request:
    pass
