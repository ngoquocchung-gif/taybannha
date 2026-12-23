import inspect

from . import types as _types
from .filters import Command, CommandStart, StateFilter
from .exceptions import SkipHandler


class MagicFilter:
    __slots__ = ('_ops',)

    def __init__(self, ops=()):
        self._ops = tuple(ops)

    def _add(self, op):
        return MagicFilter(self._ops + (op,))

    def __getattr__(self, name):
        if name.startswith('__'):
            raise AttributeError(name)
        return self._add(('attr', name))

    def __call__(self, *a, **k):
        return self._add(('call', a, k))

    def __eq__(self, other):
        return self._add(('cmp', 'eq', other))

    def __ne__(self, other):
        return self._add(('cmp', 'ne', other))

    def __invert__(self):
        return self._add(('not',))

    def __and__(self, other):
        return self._add(('and', other))

    def __or__(self, other):
        return self._add(('or', other))


    __hash__ = object.__hash__

    def resolve(self, event):
        value = event
        for op in self._ops:
            kind = op[0]
            if kind == 'attr':
                value = getattr(value, op[1], None) if value is not None else None
            elif kind == 'call':
                if value is None:
                    value = None
                else:
                    try:
                        value = value(*op[1], **op[2])
                    except Exception:
                        value = None
            elif kind == 'cmp':
                value = (value == op[2]) if op[1] == 'eq' else (value != op[2])
            elif kind == 'not':
                value = not value
            elif kind == 'and':
                value = bool(value) and bool(_check(op[1], event))
            elif kind == 'or':
                value = bool(value) or bool(_check(op[1], event))
            elif kind == 'in':
                value = value in op[1]
        return value


F = MagicFilter()


def _check(flt, event):
    if isinstance(flt, MagicFilter):
        return bool(flt.resolve(event))
    if isinstance(flt, Command):
        return flt.match(event)
    if isinstance(flt, StateFilter):
        return True
    if callable(flt):
        return flt(event)
    return bool(flt)


async def _check_async(flt, event):
    res = _check(flt, event)
    if inspect.isawaitable(res):
        res = await res
    return bool(res)


class _Observer:
    def __init__(self, router, name):
        self.router = router
        self.name = name
        self.handlers = []
        self.middlewares = []
        self.outer_middlewares = []

    def __call__(self, *filters, **kw):
        def deco(fn):
            self.handlers.append((fn, filters))
            return fn
        return deco

    def register(self, fn, *filters, **kw):
        self.handlers.append((fn, filters))
        return fn

    def middleware(self, mw=None):
        if mw is None:
            return lambda m: self.middleware(m)
        self.middlewares.append(mw)
        return mw

    def outer_middleware(self, mw=None):
        if mw is None:
            return lambda m: self.outer_middleware(m)
        self.outer_middlewares.append(mw)
        return mw


EVENTS = ('message', 'edited_message', 'callback_query', 'inline_query', 'pre_checkout_query',
          'my_chat_member', 'chat_member', 'update', 'errors', 'poll_answer')


class Router:
    def __init__(self, *a, name=None, **k):
        self.name = name
        self.sub_routers = []
        for event in EVENTS:
            setattr(self, event, _Observer(self, event))

    def include_router(self, router):
        self.sub_routers.append(router)
        return router


    def iter_handlers(self, event_name):
        for h in getattr(self, event_name).handlers:
            yield h
        for sub in self.sub_routers:
            yield from sub.iter_handlers(event_name)


async def _call_handler(fn, event, data):
    try:
        params = inspect.signature(fn).parameters
    except (TypeError, ValueError):
        params = {}
    kwargs = {}
    accepts_kw = any(p.kind == p.VAR_KEYWORD for p in params.values())
    for name in list(params)[1:]:
        if name in data:
            kwargs[name] = data[name]
    if accepts_kw:
        kwargs = {k: v for k, v in data.items()}
    res = fn(event, **kwargs)
    if inspect.isawaitable(res):
        res = await res
    return res


class Dispatcher(Router):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)


    async def feed(self, event_name, event, data=None):
        data = dict(data or {})
        data.setdefault('bot', getattr(event, 'bot', None))

        async def inner(ev, d):
            for fn, filters in self.iter_handlers(event_name):
                ok = True
                for flt in filters:
                    if not await _check_async(flt, ev):
                        ok = False
                        break
                if not ok:
                    continue
                try:
                    await _call_handler(fn, ev, d)
                    return True
                except SkipHandler:
                    continue
            return False

        handler = inner
        for mw in reversed(self.update.outer_middlewares):
            handler = (lambda m, nxt: (lambda ev, d: m(nxt, ev, d)))(mw, handler)
        return await handler(event, data)



class BaseMiddleware:
    async def __call__(self, handler, event, data):
        return await handler(event, data)


Bot = _types.Bot
