from . import web


class ClientTimeout:
    def __init__(self, *a, **k):
        pass


class ClientSession:
    def __init__(self, *a, **k):
        raise RuntimeError('aiohttp.ClientSession is not available on device')
