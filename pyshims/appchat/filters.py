class Command:
    def __init__(self, *commands, prefix='/', ignore_case=True, **kw):
        flat = []
        for c in commands:
            if isinstance(c, (list, tuple, set)):
                flat.extend(c)
            else:
                flat.append(c)
        self.commands = tuple(str(getattr(c, 'command', c)).lower().lstrip('/') for c in flat)
        self.prefix = prefix

    def match(self, event):
        text = getattr(event, 'text', None) or ''
        if not text.startswith(self.prefix):
            return False
        word = text[len(self.prefix):].split(maxsplit=1)[0] if len(text) > len(self.prefix) else ''
        word = word.split('@', 1)[0].lower()
        return word in self.commands


class CommandStart(Command):
    def __init__(self, *a, **kw):
        super().__init__('start')


class StateFilter:
    def __init__(self, *a, **k):
        pass


